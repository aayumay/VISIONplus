import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  forgotPasswordHandler,
  loginHandler,
  logoutAllHandler,
  logoutHandler,
  meHandler,
  registerDisabledHandler,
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
  resetPasswordRateLimiter,
  verifyOtpRateLimiter,
} from './auth.rateLimit.js';
import { requireShopRegistrationEnabled } from './auth.service.js';
import { shopLogoUploadMiddleware } from './auth.upload.js';

export const authRouter = Router();

authRouter.get('/setup-status', asyncHandler(setupStatusHandler));
authRouter.post(
  '/register-shop',
  registerRateLimiter,
  requireShopRegistrationEnabled,
  shopLogoUploadMiddleware,
  asyncHandler(registerShopHandler)
);
authRouter.post('/register', asyncHandler(registerDisabledHandler));
authRouter.post('/login', loginRateLimiter, asyncHandler(loginHandler));
authRouter.post('/logout', asyncHandler(logoutHandler));
authRouter.post('/logout-all', requireAuth, asyncHandler(logoutAllHandler));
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
authRouter.post(
  '/reset-password',
  resetPasswordRateLimiter,
  asyncHandler(resetPasswordHandler)
);
