import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../middleware/errorHandler.js';

interface WindowCounter {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  code?: string;
  message?: string;
}) {
  const hits = new Map<string, WindowCounter>();

  // Periodically prune expired buckets so memory never grows unbounded
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (entry.resetAt <= now) {
        hits.delete(key);
      }
    }
  }, options.windowMs);
  cleanup.unref?.();

  return (req: Request, res: Response, next: NextFunction): void => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const existing = hits.get(key);

    if (!existing || existing.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    existing.count += 1;
    if (existing.count > options.maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      next(
        new AppError(
          429,
          options.code ?? 'RATE_LIMITED',
          options.message ?? 'Too many requests. Please try again shortly.',
        ),
      );
      return;
    }

    next();
  };
}
