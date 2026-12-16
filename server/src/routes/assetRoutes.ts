import { Router } from 'express';
import {
  getActiveBrandAsset,
  listAssets,
  uploadBrandAsset,
} from '../controllers/assetController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const assetRouter = Router();

assetRouter.get('/assets', requireAuth, requireRole('admin'), listAssets);
assetRouter.post('/assets/:assetType', requireAuth, requireRole('admin'), uploadBrandAsset);
assetRouter.get('/assets/active/:assetType', requireAuth, getActiveBrandAsset);
