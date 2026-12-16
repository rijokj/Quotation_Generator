import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import pino from 'pino';
import { pinoHttp } from 'pino-http';
import { env } from './env.js';

export const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : 'info',
  base: { service: 'phoenix-quotation-server' },
  redact: {
    paths: ['req.headers.authorization', 'req.body.password', 'req.body.passwordHash'],
    censor: '[REDACTED]',
  },
});

export const httpLogger = pinoHttp({
  logger,
  genReqId(req: Request, res: Response) {
    const existing = req.headers['x-request-id'];
    const id = typeof existing === 'string' && existing.trim() ? existing.trim() : crypto.randomUUID();
    res.setHeader('x-request-id', id);
    return id;
  },
  autoLogging: {
    // Keep /api/health keep-alive pings quiet in production logs
    ignore: (req: Request) => req.url === '/api/health',
  },
});
