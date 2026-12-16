import { Router } from 'express';
import {
  createClient,
  deleteClient,
  getClientById,
  listClients,
  updateClient,
} from '../controllers/clientController.js';
import { requireAuth } from '../middleware/auth.js';

export const clientRouter = Router();

clientRouter.get('/clients', requireAuth, listClients);
clientRouter.get('/clients/:id', requireAuth, getClientById);
clientRouter.post('/clients', requireAuth, createClient);
clientRouter.put('/clients/:id', requireAuth, updateClient);
clientRouter.delete('/clients/:id', requireAuth, deleteClient);
