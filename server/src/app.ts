import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { httpLogger } from './config/logger.js';
import { AppError, errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { sanitizeNoSqlInput } from './middleware/sanitizeInput.js';
import { assetRouter } from './routes/assetRoutes.js';
import { auditLogRouter } from './routes/auditLogRoutes.js';
import { authRouter } from './routes/authRoutes.js';
import { clientRouter } from './routes/clientRoutes.js';
import { earlyConfigRouter } from './routes/earlyConfigRoutes.js';
import { healthRouter } from './routes/healthRoutes.js';
import { importRouter } from './routes/importRoutes.js';
import { pdfRouter } from './routes/pdfRoutes.js';
import { propertyRouter } from './routes/propertyRoutes.js';
import { quotationRouter } from './routes/quotationRoutes.js';
import { userRouter } from './routes/userRoutes.js';

export function createApp() {
  const app = express();

  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new AppError(403, 'CORS_ORIGIN_DENIED', `Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
      exposedHeaders: ['Content-Disposition', 'X-Request-Id'],
    }),
  );
  app.use(httpLogger);
  app.use(express.json({ limit: '7mb' }));
  app.use(sanitizeNoSqlInput);

  app.use('/api', healthRouter);
  app.use('/api', authRouter);
  app.use('/api', assetRouter);
  app.use('/api', auditLogRouter);
  app.use('/api', userRouter);
  app.use('/api', clientRouter);
  app.use('/api', propertyRouter);
  app.use('/api', quotationRouter);
  app.use('/api', importRouter);
  app.use('/api', pdfRouter);
  app.use('/api', earlyConfigRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
