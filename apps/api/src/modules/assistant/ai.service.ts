import { eq } from 'drizzle-orm';
import type { AssistantChatEvent, assistantChatSchema } from '@kaned/shared';
import type { z } from 'zod';
import { db } from '../../db/index.js';
import { users } from '../../db/schema.js';
import { env } from '../../env.js';
import { AiError, streamTurn, type ChatMessage } from './ai.client.js';
import { systemPrompt } from './ai.prompt.js';
import { TOOLS, emptyFound, runTool, stepOf } from './ai.tools.js';

type Input = z.output<typeof assistantChatSchema>;

/** Rounds of tool use before the model must answer with what it has. */
const MAX_ROUNDS = 4;

/* Questions per person per day (Vietnam time), in memory: a restart forgives, which is fine. */
const used = new Map<string, number>();
const dayKey = (userId: string) => `${userId}:${new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10)}`;
export function questionsLeft(userId: string) {
  return Math.max(0, env.AI_DAILY_LIMIT - (used.get(dayKey(userId)) ?? 0));
}
function spend(userId: string) {
  const k = dayKey(userId);
  if (used.size > 5000) for (const key of used.keys()) if (!key.endsWith(k.slice(-10))) used.delete(key);
  used.set(k, (used.get(k) ?? 0) + 1);
}
export function resetAiUsage() {
  used.clear();
}

const PROVIDER_ERRORS: Record<number, string> = {
  401: 'Khoá AI trên máy chủ không hợp lệ.',
  403: 'Khoá AI trên máy chủ không có quyền dùng mô hình này.',
  404: 'Không tìm thấy mô hình AI đã cấu hình.',
  429: 'Kai đang quá tải, bạn thử lại sau ít phút nhé.',
};

/**
 * Answers one question with the cloud model, writing events as they happen. Tools let the
 * model look up a subject, the library or the person's own grades before it answers.
 */
export async function chat(userId: string, input: Input, emit: (e: AssistantChatEvent) => void, signal: AbortSignal) {
  if (!env.aiEnabled) return emit({ t: 'error', code: 'AI_OFF', message: 'Máy chủ chưa bật AI cho Kai.' });
  if (questionsLeft(userId) <= 0) return emit({ t: 'error', code: 'AI_LIMIT', message: `Bạn đã hỏi đủ ${env.AI_DAILY_LIMIT} câu hôm nay. Mai hỏi tiếp nhé!` });

  const u = await db.query.users.findFirst({ where: eq(users.id, userId), with: { university: true, major: true } });
  if (!u) return emit({ t: 'error', code: 'NOT_FOUND', message: 'Không tìm thấy tài khoản.' });

  const messages: ChatMessage[] = [
    {
      role: 'system',
      content: systemPrompt(
        { name: u.name, role: u.role, school: u.university ? `${u.university.nameVi ?? u.university.name} (${u.university.code})` : null, major: u.major?.name ?? null, studentCode: u.studentCode },
        input.path,
      ),
    },
    ...input.messages.slice(-12).map((m) => ({ role: m.role, content: m.content }) as ChatMessage),
  ];
  const found = emptyFound();
  spend(userId);

  try {
    for (let round = 0; ; round++) {
      const last = round >= MAX_ROUNDS;
      const turn = await streamTurn(messages, last ? [] : TOOLS, (text) => emit({ t: 'delta', text }), signal);
      if (!turn.toolCalls.length || last) break;
      messages.push({ role: 'assistant', content: turn.text || null, tool_calls: turn.toolCalls });
      for (const call of turn.toolCalls) {
        let args: Record<string, unknown> = {};
        try {
          args = call.function.arguments ? JSON.parse(call.function.arguments) : {};
        } catch {
          /* bad JSON from the model: run with no arguments, the tool says what is missing */
        }
        emit({ t: 'step', step: stepOf(call.function.name, args) });
        const content = await runTool(call.function.name, args, userId, found);
        messages.push({ role: 'tool', tool_call_id: call.id, content });
      }
    }
  } catch (e) {
    if (signal.aborted) return;
    const status = e instanceof AiError ? e.status : 0;
    console.warn('[kai] model call failed', status, (e as Error).message);
    return emit({ t: 'error', code: 'AI_FAILED', message: PROVIDER_ERRORS[status] ?? 'Kai chưa kết nối được tới mô hình AI. Thử lại sau nhé.' });
  }

  if (found.docs.size || found.decks.size || found.subjects.size) {
    emit({ t: 'cards', docs: [...found.docs.values()].slice(0, 4), decks: [...found.decks.values()].slice(0, 2), subjects: [...found.subjects.values()].slice(0, 3) });
  }
  emit({ t: 'done', model: env.AI_MODEL, left: questionsLeft(userId) });
}
