import { Router } from 'express';
import { getCurrentUser, login, logout } from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

export const authRouter = Router();

const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 25,
  message: 'Too many login attempts. Please wait a few minutes before retrying.',
});

authRouter.post('/auth/login', loginRateLimiter, login);
authRouter.get('/auth/me', requireAuth, getCurrentUser);
authRouter.post('/auth/logout', requireAuth, logout);
