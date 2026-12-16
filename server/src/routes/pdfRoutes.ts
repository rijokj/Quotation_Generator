import { Router } from 'express';
import {
  downloadQuotationPdfHandler,
  generateQuotationPdfHandler,
} from '../controllers/pdfController.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

export const pdfRouter = Router();

const pdfGenerateRateLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  maxRequests: 30,
  message: 'Too many PDF generation requests. Please wait shortly.',
});

pdfRouter.post('/quotations/:id/pdf', requireAuth, pdfGenerateRateLimiter, generateQuotationPdfHandler);
pdfRouter.get('/quotations/:id/pdf', requireAuth, downloadQuotationPdfHandler);
