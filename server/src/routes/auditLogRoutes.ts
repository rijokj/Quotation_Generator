import { Router } from 'express';
import { listAuditLogs } from '../controllers/auditLogController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const auditLogRouter = Router();

auditLogRouter.get('/audit-logs', requireAuth, requireRole('admin'), listAuditLogs);
