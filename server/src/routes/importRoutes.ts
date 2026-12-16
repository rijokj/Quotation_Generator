import { Router } from 'express';
import multer from 'multer';
import {
  commitImportSession,
  createImportSession,
  getImportSession,
  updateImportSession,
  uploadImportChunk,
} from '../controllers/importController.js';
import { requireAuth } from '../middleware/auth.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: 25,
    fileSize: 15 * 1024 * 1024, // 15 MB per file
  },
});

export const importRouter = Router();

importRouter.post('/imports/sessions', requireAuth, createImportSession);
importRouter.get('/imports/sessions/:id', requireAuth, getImportSession);
importRouter.post(
  '/imports/sessions/:id/upload',
  requireAuth,
  upload.array('files', 25),
  uploadImportChunk,
);
importRouter.patch('/imports/sessions/:id', requireAuth, updateImportSession);
importRouter.post('/imports/sessions/:id/commit', requireAuth, commitImportSession);
