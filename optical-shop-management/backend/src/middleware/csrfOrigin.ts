import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { ForbiddenError } from '../utils/errors.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

interface CsrfRuntimeOverride {
  isProduction: boolean;
  allowedOrigins: string[];
}

let csrfOverrideForTesting: CsrfRuntimeOverride | null = null;

export function setCsrfConfigForTesting(
  override: CsrfRuntimeOverride | null
): void {
  csrfOverrideForTesting = override;
}

function normalizeOrigin(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

export function requireAllowedOriginInProduction(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const isProd = csrfOverrideForTesting?.isProduction ?? env.isProduction;
  if (!isProd || !STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const rawAllowed = csrfOverrideForTesting?.allowedOrigins ?? env.corsOrigins;
  const allowedOrigins = new Set(
    rawAllowed
      .map((entry) => normalizeOrigin(entry))
      .filter((origin): origin is string => origin !== null)
  );

  const originHeader = req.get('origin');
  const refererHeader = req.get('referer');
  const candidateOrigin = originHeader
    ? normalizeOrigin(originHeader)
    : refererHeader
      ? normalizeOrigin(refererHeader)
      : null;

  if (!candidateOrigin || !allowedOrigins.has(candidateOrigin)) {
    next(new ForbiddenError('Cross-origin state-changing request rejected'));
    return;
  }

  next();
}
