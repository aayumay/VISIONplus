import crypto from 'node:crypto';
import { Role } from '@prisma/client';
import type { CookieOptions, Response } from 'express';
import { env } from '../../config/env.js';

export const SESSION_COOKIE_NAME = 'optical_session';
export const OWNER_SESSION_TTL_DAYS = 365;
export const STAFF_SESSION_TTL_DAYS = 14;
export const SESSION_TTL_DAYS = OWNER_SESSION_TTL_DAYS;
export const SESSION_TTL_MS = OWNER_SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;
export const STAFF_SESSION_TTL_MS =
  STAFF_SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;

export function getSessionTtlDays(role: Role): number {
  return role === Role.OWNER ? OWNER_SESSION_TTL_DAYS : STAFF_SESSION_TTL_DAYS;
}

export function getSessionTtlMs(role: Role): number {
  return getSessionTtlDays(role) * 24 * 60 * 60 * 1000;
}

export function getSessionRefreshThresholdMs(role: Role): number {
  return (getSessionTtlDays(role) - 1) * 24 * 60 * 60 * 1000;
}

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

export function setSessionCookie(
  res: Response,
  rawToken: string,
  role: Role = Role.STAFF
): void {
  res.cookie(
    SESSION_COOKIE_NAME,
    rawToken,
    getSessionCookieOptions(getSessionTtlMs(role))
  );
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions());
}
