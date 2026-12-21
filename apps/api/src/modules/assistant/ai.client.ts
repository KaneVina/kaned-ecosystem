import { env } from '../../env.js';

/**
 * A small client for OpenAI-compatible chat APIs (Gemini, OpenAI, Groq, OpenRouter…), streaming.
 * Kai needs only text, tool calls and the end of a turn, so no SDK.
 */

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
  /** Provider extras that must be sent back untouched (Gemini's thought signature). */
  [extra: string]: unknown;
}
export type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

export interface ToolSpec {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export interface TurnResult {
  text: string;
  toolCalls: ToolCall[];
  finish: string | null;
}

export class AiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

interface Delta {
  content?: string | null;
  tool_calls?: Array<{ index?: number; id?: string; type?: string; function?: { name?: string; arguments?: string }; [k: string]: unknown }>;
}

/** One model turn. Text arrives through onText as it streams; tool calls come back whole. */
export async function streamTurn(
  messages: ChatMessage[],
  tools: ToolSpec[],
  onText: (delta: string) => void,
  signal?: AbortSignal,
): Promise<TurnResult> {
  const body: Record<string, unknown> = {
    model: env.AI_MODEL,
    messages,
    stream: true,
    temperature: 0.4,
    ...(tools.length ? { tools, tool_choice: 'auto' } : {}),
    ...(env.AI_REASONING ? { reasoning_effort: env.AI_REASONING } : {}),
  };
  const res = await fetch(`${env.aiBaseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.AI_API_KEY}` },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => '');
    throw new AiError(res.status, detail.slice(0, 300) || res.statusText);
  }

  const calls = new Map<number, ToolCall>();
  let text = '';
  let finish: string | null = null;
  const decoder = new TextDecoder();
  let buf = '';

  const handle = (line: string) => {
    const l = line.trim();
    if (!l.startsWith('data:')) return;
    const data = l.slice(5).trim();
    if (!data || data === '[DONE]') return;
    let chunk: { choices?: Array<{ delta?: Delta; finish_reason?: string | null }> };
    try {
      chunk = JSON.parse(data);
    } catch {
      return;
    }
    const choice = chunk.choices?.[0];
    if (!choice) return;
    const d = choice.delta ?? {};
    if (d.content) {
      text += d.content;
      onText(d.content);
    }
    for (const [n, tc] of (d.tool_calls ?? []).entries()) {
      const i = tc.index ?? n;
      const { index: _i, id, type: _t, function: fn, ...extra } = tc;
      const cur = calls.get(i) ?? { id: id ?? `call_${i}`, type: 'function' as const, function: { name: '', arguments: '' } };
      if (id) cur.id = id;
      if (fn?.name) cur.function.name += fn.name;
      if (fn?.arguments) cur.function.arguments += fn.arguments;
      Object.assign(cur, extra);
      calls.set(i, cur);
    }
    if (choice.finish_reason) finish = choice.finish_reason;
  };

  for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
    buf += decoder.decode(part, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) {
      handle(buf.slice(0, nl));
      buf = buf.slice(nl + 1);
    }
  }
  if (buf) handle(buf);
  return { text, toolCalls: [...calls.values()].filter((c) => c.function.name), finish };
}
