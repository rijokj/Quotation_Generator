import { Router } from 'express';
import {
  createSender,
  getSettings,
  listSenders,
  listTemplates,
  updateSender,
  updateSettings,
  updateTemplate,
} from '../controllers/earlyConfigController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const earlyConfigRouter = Router();

earlyConfigRouter.get('/settings', requireAuth, getSettings);
earlyConfigRouter.put('/settings', requireAuth, requireRole('admin'), updateSettings);

earlyConfigRouter.get('/senders', requireAuth, listSenders);
earlyConfigRouter.post('/senders', requireAuth, requireRole('admin'), createSender);
earlyConfigRouter.put('/senders/:id', requireAuth, requireRole('admin'), updateSender);

earlyConfigRouter.get('/templates', requireAuth, listTemplates);
earlyConfigRouter.put('/templates/:id', requireAuth, requireRole('admin'), updateTemplate);
