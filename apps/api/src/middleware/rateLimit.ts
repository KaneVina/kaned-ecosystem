import rateLimit from 'express-rate-limit';

export const apiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 300,
  // Exam traffic (heartbeats, autosave) is limited per person inside the VEC router instead,
  // so a whole lab behind one campus address can sit the same exam.
  skip: (req) => req.originalUrl.startsWith('/api/vec/attempts/') || /^\/api\/meet\/s\/[^/]+\/poll/.test(req.originalUrl),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau giây lát.' } },
});

/** Sign-in and registration get a tighter budget. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: { code: 'RATE_LIMITED', message: 'Bạn đã thử quá nhiều lần. Vui lòng đợi vài phút.' },
  },
});

/**
 * Provider redirects. Looser than authLimiter: a whole class behind one campus
 * address may sign in with Google at once, and the state cookie already stops
 * forged callbacks. Still capped, since each callback calls the provider.
 */
export const oauthLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: { code: 'RATE_LIMITED', message: 'Đăng nhập sai quá nhiều lần. Vui lòng đợi vài phút.' },
  },
});
