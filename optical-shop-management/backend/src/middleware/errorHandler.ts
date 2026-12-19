import { Prisma } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

interface ErrorResponseBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

function formatZodError(error: ZodError): {
  formErrors: string[];
  fieldErrors: Record<string, string[] | undefined>;
  issues: Array<{ path: string; message: string }>;
} {
  const flattened = error.flatten();
  return {
    formErrors: flattened.formErrors,
    fieldErrors: flattened.fieldErrors,
    issues: error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    })),
  };
}

export function notFoundHandler(req: Request, res: Response): void {
  const body: ErrorResponseBody = {
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.originalUrl} not found`,
    },
  };
  res.status(404).json(body);
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    const body: ErrorResponseBody = {
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    };
    res.status(err.statusCode).json(body);
    return;
  }

  if (err instanceof ZodError) {
    const body: ErrorResponseBody = {
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: formatZodError(err),
      },
    };
    res.status(400).json(body);
    return;
  }

  if (err instanceof SyntaxError && 'body' in err) {
    const body: ErrorResponseBody = {
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body',
      },
    };
    res.status(400).json(body);
    return;
  }

  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Uploaded file exceeds the size limit'
        : env.isProduction
          ? 'File upload failed'
          : err.message;
    const body: ErrorResponseBody = {
      error: {
        code: 'UPLOAD_ERROR',
        message,
      },
    };
    res.status(400).json(body);
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      const body: ErrorResponseBody = {
        error: {
          code: 'UNIQUE_CONSTRAINT_VIOLATION',
          message: 'A record with this unique value already exists',
          ...(!env.isProduction ? { details: err.meta } : {}),
        },
      };
      res.status(409).json(body);
      return;
    }

    if (err.code === 'P2025') {
      const body: ErrorResponseBody = {
        error: {
          code: 'NOT_FOUND',
          message: 'Requested record was not found',
        },
      };
      res.status(404).json(body);
      return;
    }

    if (err.code === 'P2003') {
      const body: ErrorResponseBody = {
        error: {
          code: 'FOREIGN_KEY_VIOLATION',
          message: 'Referenced record does not exist or cannot be removed',
        },
      };
      res.status(400).json(body);
      return;
    }
  }

  console.error('Unhandled error:', err);

  const body: ErrorResponseBody = {
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: env.isProduction
        ? 'An unexpected error occurred'
        : err instanceof Error
          ? err.message
          : 'An unexpected error occurred',
    },
  };
  res.status(500).json(body);
}
