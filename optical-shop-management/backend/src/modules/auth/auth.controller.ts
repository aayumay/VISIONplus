import type { Request, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../../utils/errors.js';
import {
  clearSessionCookie,
  SESSION_COOKIE_NAME,
  setSessionCookie,
} from './auth.cookies.js';
import {
  forgotPasswordSchema,
  loginSchema,
  logoutAllSchema,
  registerShopSchema,
  resetPasswordSchema,
  verifyOtpSchema,
} from './auth.schema.js';
import {
  getCurrentUser,
  getSetupStatus,
  loginUser,
  logoutAllSessions,
  logoutSession,
  registerShop,
  requestPasswordResetOtp,
  resetPasswordWithToken,
  verifyPasswordResetOtp,
} from './auth.service.js';

export async function setupStatusHandler(
  _req: Request,
  res: Response
): Promise<void> {
  const status = await getSetupStatus();
  res.status(200).json(status);
}

export async function registerShopHandler(
  req: Request,
  res: Response
): Promise<void> {
  const input = registerShopSchema.parse(req.body);
  const result = await registerShop(input, {
    logoFile: req.file,
    userAgent: req.get('user-agent'),
    ipAddress: req.ip,
  });

  setSessionCookie(res, result.rawToken, result.user.role);
  res.status(201).json({
    user: result.user,
    shopSettings: result.shopSettings,
  });
}

export async function registerDisabledHandler(): Promise<void> {
  throw new ForbiddenError(
    'Public staff self-registration is disabled. Ask your shop owner to add your account.'
  );
}

export async function loginHandler(req: Request, res: Response): Promise<void> {
  const input = loginSchema.parse(req.body);
  const { user, rawToken } = await loginUser(input, {
    userAgent: req.get('user-agent'),
    ipAddress: req.ip,
  });

  setSessionCookie(res, rawToken, user.role);
  res.status(200).json({ user });
}

export async function logoutHandler(req: Request, res: Response): Promise<void> {
  const rawToken: unknown = req.signedCookies?.[SESSION_COOKIE_NAME];
  await logoutSession(rawToken);
  clearSessionCookie(res);
  res.status(200).json({ message: 'Logged out successfully' });
}

export async function logoutAllHandler(
  req: Request,
  res: Response
): Promise<void> {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required');
  }
  const input = logoutAllSchema.parse(req.body ?? {});
  const result = await logoutAllSessions({
    actorId: req.user.id,
    actorRole: req.user.role,
    shopId: req.user.shopId,
    scope: input.scope,
    ipAddress: req.ip,
  });
  clearSessionCookie(res);
  res.status(200).json({
    message:
      input.scope === 'shop'
        ? 'All shop user sessions have been signed out.'
        : 'All your active sessions have been signed out.',
    revokedCount: result.revokedCount,
  });
}

export async function meHandler(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required');
  }
  const user = await getCurrentUser(req.user.id);
  res.status(200).json({ user });
}

export async function forgotPasswordHandler(
  req: Request,
  res: Response
): Promise<void> {
  const input = forgotPasswordSchema.parse(req.body);
  const result = await requestPasswordResetOtp(input.email);
  res.status(200).json(result);
}

export async function verifyOtpHandler(
  req: Request,
  res: Response
): Promise<void> {
  const input = verifyOtpSchema.parse(req.body);
  const result = await verifyPasswordResetOtp(input.email, input.otp);
  res.status(200).json(result);
}

export async function resetPasswordHandler(
  req: Request,
  res: Response
): Promise<void> {
  const input = resetPasswordSchema.parse(req.body);
  await resetPasswordWithToken(input.resetToken, input.newPassword, req.ip);
  clearSessionCookie(res);
  res.status(200).json({
    message: 'Password updated successfully. Please sign in with your new password.',
  });
}
