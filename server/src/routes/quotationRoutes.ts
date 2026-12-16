import { Router } from 'express';
import {
  createQuotation,
  createQuotationRevision,
  duplicateQuotation,
  getQuotationById,
  getQuotationSummary,
  listQuotations,
  updateQuotation,
  updateQuotationStatus,
} from '../controllers/quotationController.js';
import { requireAuth } from '../middleware/auth.js';

export const quotationRouter = Router();

quotationRouter.get('/quotations', requireAuth, listQuotations);
quotationRouter.get('/quotations/summary', requireAuth, getQuotationSummary);
quotationRouter.post('/quotations', requireAuth, createQuotation);
quotationRouter.get('/quotations/:id', requireAuth, getQuotationById);
quotationRouter.put('/quotations/:id', requireAuth, updateQuotation);
quotationRouter.patch('/quotations/:id/status', requireAuth, updateQuotationStatus);
quotationRouter.post('/quotations/:id/duplicate', requireAuth, duplicateQuotation);
quotationRouter.post('/quotations/:id/revisions', requireAuth, createQuotationRevision);
