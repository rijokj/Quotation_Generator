import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { logger } from '../config/logger.js';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'Requested endpoint was not found',
    },
  });
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const correlationId = req.id ? String(req.id) : undefined;

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
        correlationId,
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Input validation failed',
        details: err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
        correlationId,
      },
    });
    return;
  }

  if (err && typeof err === 'object') {
    const anyErr = err as { name?: string; code?: number; keyValue?: Record<string, unknown> };
    if (anyErr.name === 'VersionError') {
      res.status(409).json({
        error: {
          code: 'VERSION_CONFLICT',
          message: 'Record was modified by another user. Reload and try again.',
          correlationId,
        },
      });
      return;
    }
    if (anyErr.code === 11000) {
      res.status(409).json({
        error: {
          code: 'DUPLICATE_KEY',
          message: 'A record with this unique identifier already exists.',
          details: anyErr.keyValue,
          correlationId,
        },
      });
      return;
    }
  }

  logger.error({ err, correlationId }, 'Unhandled server error');
  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred',
      correlationId,
    },
  });
}
