import crypto from 'node:crypto';
import type { CookieOptions, Response } from 'express';
import { env } from '../../config/env.js';

export const SESSION_COOKIE_NAME = 'optical_session';
export const SESSION_TTL_DAYS = 365;
export const SESSION_TTL_MS = SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;
export const SESSION_REFRESH_THRESHOLD_MS =
  (SESSION_TTL_DAYS - 1) * 24 * 60 * 60 * 1000;

function getSessionCookieOptions(maxAgeMs?: number): CookieOptions {
  return {
    httpOnly: true,
    signed: true,
    sameSite: 'lax',
    secure: env.IS_PROD,
    path: '/',
    ...(maxAgeMs !== undefined ? { maxAge: maxAgeMs } : {}),
  };
}

export function generateRawSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function setSessionCookie(res: Response, rawToken: string): void {
  res.cookie(
    SESSION_COOKIE_NAME,
    rawToken,
    getSessionCookieOptions(SESSION_TTL_MS)
  );
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions());
}
