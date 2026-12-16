import { Router } from 'express';
import {
  createProperty,
  deleteProperty,
  getPropertyById,
  listProperties,
  updateProperty,
} from '../controllers/propertyController.js';
import { requireAuth } from '../middleware/auth.js';

export const propertyRouter = Router();

propertyRouter.get('/properties', requireAuth, listProperties);
propertyRouter.get('/properties/:id', requireAuth, getPropertyById);
propertyRouter.post('/properties', requireAuth, createProperty);
propertyRouter.put('/properties/:id', requireAuth, updateProperty);
propertyRouter.delete('/properties/:id', requireAuth, deleteProperty);
