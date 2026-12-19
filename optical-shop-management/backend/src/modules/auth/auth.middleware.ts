import type { Role } from '@prisma/client';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { prisma } from '../../config/prisma.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { ForbiddenError, UnauthorizedError } from '../../utils/errors.js';
import {
  clearSessionCookie,
  getSessionRefreshThresholdMs,
  getSessionTtlMs,
  hashSessionToken,
  SESSION_COOKIE_NAME,
  setSessionCookie,
} from './auth.cookies.js';

export const requireAuth: RequestHandler = asyncHandler(
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const rawToken: unknown = req.signedCookies?.[SESSION_COOKIE_NAME];

    if (typeof rawToken !== 'string' || rawToken.length < 16) {
      if (rawToken !== undefined) {
        clearSessionCookie(res);
      }
      throw new UnauthorizedError('Authentication required');
    }

    const tokenHash = hashSessionToken(rawToken);
    const now = new Date();

    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            shopId: true,
            name: true,
            email: true,
            phone: true,
            role: true,
            isActive: true,
            lastLoginAt: true,
            createdAt: true,
          },
        },
      },
    });

    if (
      !session ||
      session.revokedAt !== null ||
      session.expiresAt <= now ||
      !session.user ||
      !session.user.isActive
    ) {
      clearSessionCookie(res);
      throw new UnauthorizedError('Session is invalid, expired, or revoked');
    }

    const maxTtlMs = getSessionTtlMs(session.user.role);
    const refreshThresholdMs = getSessionRefreshThresholdMs(session.user.role);
    const remainingMs = session.expiresAt.getTime() - now.getTime();
    if (remainingMs < refreshThresholdMs || remainingMs > maxTtlMs) {
      const newExpiresAt = new Date(now.getTime() + maxTtlMs);
      await prisma.session.update({
        where: { id: session.id },
        data: { expiresAt: newExpiresAt },
      });
      setSessionCookie(res, rawToken, session.user.role);
    }

    req.user = session.user;
    req.sessionId = session.id;
    next();
  }
);

export function requireRole(...allowedRoles: Role[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(new ForbiddenError('Insufficient permissions for this operation'));
      return;
    }

    next();
  };
}
