import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  forgotPasswordHandler,
  loginHandler,
  logoutHandler,
  meHandler,
  registerHandler,
  registerShopHandler,
  resetPasswordHandler,
  setupStatusHandler,
  verifyOtpHandler,
} from './auth.controller.js';
import { requireAuth } from './auth.middleware.js';
import {
  forgotPasswordRateLimiter,
  loginRateLimiter,
  registerRateLimiter,
  verifyOtpRateLimiter,
} from './auth.rateLimit.js';
import { shopLogoUploadMiddleware } from './auth.upload.js';

export const authRouter = Router();

authRouter.get('/setup-status', asyncHandler(setupStatusHandler));
authRouter.post(
  '/register-shop',
  shopLogoUploadMiddleware,
  asyncHandler(registerShopHandler)
);
authRouter.post(
  '/register',
  registerRateLimiter,
  asyncHandler(registerHandler)
);
authRouter.post('/login', loginRateLimiter, asyncHandler(loginHandler));
authRouter.post('/logout', asyncHandler(logoutHandler));
authRouter.get('/me', requireAuth, asyncHandler(meHandler));
authRouter.post(
  '/forgot-password',
  forgotPasswordRateLimiter,
  asyncHandler(forgotPasswordHandler)
);
authRouter.post(
  '/verify-otp',
  verifyOtpRateLimiter,
  asyncHandler(verifyOtpHandler)
);
authRouter.post('/reset-password', asyncHandler(resetPasswordHandler));
