import rateLimit, { MemoryStore } from 'express-rate-limit';

const loginStore = new MemoryStore();
const registerStore = new MemoryStore();
const forgotPasswordStore = new MemoryStore();
const verifyOtpStore = new MemoryStore();
const resetPasswordStore = new MemoryStore();
const globalApiStore = new MemoryStore();

const rateLimitStores = [
  loginStore,
  registerStore,
  forgotPasswordStore,
  verifyOtpStore,
  resetPasswordStore,
  globalApiStore,
];

export async function clearRateLimitersForTesting(): Promise<void> {
  await Promise.all(rateLimitStores.map((store) => store.resetAll()));
}

export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  store: loginStore,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message:
          'Too many login attempts from this IP. Please try again after 15 minutes.',
      },
    });
  },
});

export const registerRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  store: registerStore,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message:
          'Too many registration attempts from this IP. Please try again after 15 minutes.',
      },
    });
  },
});

export const forgotPasswordRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  store: forgotPasswordStore,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message:
          'Too many password reset requests from this IP. Please try again later.',
      },
    });
  },
});

export const verifyOtpRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  store: verifyOtpStore,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message:
          'Too many verification attempts. Please wait and try again.',
      },
    });
  },
});

export const resetPasswordRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  store: resetPasswordStore,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message:
          'Too many password reset attempts from this IP. Please try again later.',
      },
    });
  },
});

export const globalApiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 200,
  store: globalApiStore,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: (req) => req.path === '/ping' || req.path === '/health',
  handler: (_req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests from this IP. Please slow down and try again.',
      },
    });
  },
});
