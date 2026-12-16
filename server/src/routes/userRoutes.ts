import { Router } from 'express';
import {
  createUser,
  listUsers,
  resetUserPassword,
  updateUserRole,
  updateUserStatus,
} from '../controllers/userAdminController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const userRouter = Router();

userRouter.get('/users', requireAuth, requireRole('admin'), listUsers);
userRouter.post('/users', requireAuth, requireRole('admin'), createUser);
userRouter.patch('/users/:id/status', requireAuth, requireRole('admin'), updateUserStatus);
userRouter.patch('/users/:id/role', requireAuth, requireRole('admin'), updateUserRole);
userRouter.post('/users/:id/reset-password', requireAuth, requireRole('admin'), resetUserPassword);
