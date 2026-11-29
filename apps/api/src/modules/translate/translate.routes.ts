import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { ApiError } from '../../lib/errors.js';
import { translate } from './translate.service.js';
import { phonetic } from './phonetic.js';

export const translateRouter = Router();

// Every call goes to an outside service, so each person gets a modest budget.
const limiter = rateLimit({
  windowMs: 60_000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Bạn dịch hơi nhanh, đợi một chút rồi thử lại.' } },
});

const body = z.object({
  text: z.string().trim().min(1).max(1500),
  to: z.enum(['vi', 'en']),
});

/** Translates a passage the person highlighted. The source language is detected. */
translateRouter.post('/', requireAuth, limiter, validateBody(body), async (req, res) => {
  const { text, to } = req.body as z.infer<typeof body>;
  try {
    res.set('Cache-Control', 'private, max-age=3600');
    res.json(await translate(text, to));
  } catch {
    throw new ApiError(502, 'TRANSLATE_UNAVAILABLE', 'Chưa dịch được lúc này, thử lại sau nhé.');
  }
});

const phoneticBody = z.object({
  text: z
    .string()
    .trim()
    .min(1)
    .max(130)
    .refine((t) => {
      const w = t.split(/\s+/);
      return w.length <= 3 && w.every((x) => x.length <= 40 && /^[A-Za-z][A-Za-z'-]*$/.test(x));
    }, 'Chỉ phiên âm tối đa 3 từ tiếng Anh.'),
});

/** IPA for up to three English words. */
translateRouter.post('/phonetic', requireAuth, limiter, validateBody(phoneticBody), async (req, res) => {
  const { text } = req.body as z.infer<typeof phoneticBody>;
  res.set('Cache-Control', 'private, max-age=86400');
  res.json(await phonetic(text));
});
