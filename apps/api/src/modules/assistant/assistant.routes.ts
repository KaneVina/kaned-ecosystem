import { Router } from 'express';
import { assistantChatSchema, assistantSearchSchema, type AssistantChatEvent, type AssistantConfigDto } from '@kaned/shared';
import type { z } from 'zod';
import { optionalAuth, requireAuth } from '../../middleware/auth.js';
import { env } from '../../env.js';
import { parsedQuery, validateBody, validateQuery } from '../../middleware/validate.js';
import { trackEvent } from '../../lib/track.js';
import { assistantSearch } from './assistant.service.js';
import { chat } from './ai.service.js';

export const assistantRouter = Router();

/** Kai's one server call: ranked documents, decks, subjects and lecturers for a parsed question. */
assistantRouter.get('/search', optionalAuth, validateQuery(assistantSearchSchema), async (req, res) => {
  const query = parsedQuery<z.output<typeof assistantSearchSchema>>(res);
  const result = await assistantSearch(query, req.user?.id);
  if (req.user && (query.q || query.subject)) {
    void trackEvent(req.user.id, 'search', { q: [query.subject, query.q].filter(Boolean).join(' '), results: result.docs.total, via: 'kai' }, req);
  }
  res.set('Cache-Control', 'private, max-age=30').json(result);
});

/** Whether Kai can use the cloud model; the chat falls back to its offline answers when not. */
assistantRouter.get('/config', (_req, res) => {
  const body: AssistantConfigDto = { ai: env.aiEnabled, model: env.aiEnabled ? env.AI_MODEL : null, dailyLimit: env.AI_DAILY_LIMIT };
  res.set('Cache-Control', 'public, max-age=300').json(body);
});

/** One question to the cloud model, answered as newline-delimited JSON events while it is written. */
assistantRouter.post('/chat', requireAuth, validateBody(assistantChatSchema), async (req, res) => {
  const ctrl = new AbortController();
  res.on('close', () => ctrl.abort());
  res.status(200).set({
    'Content-Type': 'application/x-ndjson; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  // For the admin's activity log: the question, what Kai looked up, how it ended.
  const steps: string[] = [];
  let chars = 0;
  let outcome = 'answered';
  const emit = (e: AssistantChatEvent) => {
    if (e.t === 'step') steps.push(e.step.label);
    else if (e.t === 'delta') chars += e.text.length;
    else if (e.t === 'error') outcome = e.code;
    if (res.writableEnded) return;
    res.write(`${JSON.stringify(e)}\n`);
    // compression() holds bytes back until flushed.
    (res as unknown as { flush?: () => void }).flush?.();
  };
  await chat(req.user!.id, req.body, emit, ctrl.signal).catch((e) => {
    console.warn('[kai] chat failed', e);
    emit({ t: 'error', code: 'AI_FAILED', message: 'Kai gặp lỗi khi trả lời. Thử lại nhé.' });
  });
  res.end();
  const question = req.body.messages[req.body.messages.length - 1]?.content ?? '';
  void trackEvent(req.user!.id, 'kai', { q: question.slice(0, 500), path: req.body.path ?? null, steps, chars, outcome: ctrl.signal.aborted && outcome === 'answered' ? 'stopped' : outcome }, req);
});
