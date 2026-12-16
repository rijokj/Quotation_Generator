import { Router } from 'express';
import { isDatabaseReady } from '../config/database.js';
import { FONTS_DIR } from '../config/env.js';
import { verifyBundledFontsExist } from '@phoenix/document-template/server';

export const healthRouter = Router();

/**
 * Lightweight keep-alive endpoint for external pingers (UptimeRobot, cron-job.org, Better Stack).
 * Intentionally performs zero database or Chromium work.
 */
healthRouter.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'phoenix-quotation-server',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

/**
 * Deep readiness probe checking MongoDB Atlas connectivity and bundled font availability.
 * External uptime pingers must NOT target this endpoint.
 */
healthRouter.get('/ready', (_req, res) => {
  const dbReady = isDatabaseReady();
  const fontStatus = verifyBundledFontsExist(FONTS_DIR);
  const ready = dbReady && fontStatus.allPresent;

  res.status(ready ? 200 : 503).json({
    status: ready ? 'ready' : 'degraded',
    checks: {
      database: dbReady ? 'up' : 'down',
      bundledFonts: fontStatus.allPresent ? 'present' : 'missing',
      missingFonts: fontStatus.missingFiles,
    },
    timestamp: new Date().toISOString(),
  });
});
