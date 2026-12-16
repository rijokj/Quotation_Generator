import type { NextFunction, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuditLogModel, UserModel } from '../models/index.js';

const loginSchema = z.object({
  email: z.string().trim().email('Valid email address is required'),
  password: z.string().min(1, 'Password is required'),
});

function getRequestMeta(req: Request) {
  return {
    correlationId: req.id ? String(req.id) : '',
    ipAddress: req.ip ?? '',
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '',
  };
}

export function signAccessToken(user: {
  id: string;
  email: string;
  role: 'admin' | 'employee';
}): string {
  const options: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  };
  return jwt.sign({ sub: user.id, email: user.email, role: user.role }, env.JWT_SECRET, options);
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { email, password } = loginSchema.parse(req.body);
    const normalizedEmail = email.toLowerCase();
    const meta = getRequestMeta(req);

    const user = await UserModel.findOne({ email: normalizedEmail });
    if (!user) {
      await AuditLogModel.create({
        actorId: null,
        actorEmail: normalizedEmail,
        action: 'auth.login_failed',
        entityType: 'user',
        entityId: '',
        ...meta,
        metadata: { reason: 'user_not_found' },
      });
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    if (!user.isActive) {
      await AuditLogModel.create({
        actorId: user._id,
        actorEmail: user.email,
        action: 'auth.login_failed',
        entityType: 'user',
        entityId: user._id.toString(),
        ...meta,
        metadata: { reason: 'account_disabled' },
      });
      throw new AppError(403, 'ACCOUNT_DISABLED', 'Your account has been disabled by an administrator');
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatches) {
      await AuditLogModel.create({
        actorId: user._id,
        actorEmail: user.email,
        action: 'auth.login_failed',
        entityType: 'user',
        entityId: user._id.toString(),
        ...meta,
        metadata: { reason: 'wrong_password' },
      });
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const authUser = {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
    };
    const token = signAccessToken(authUser);

    await AuditLogModel.create({
      actorId: user._id,
      actorEmail: user.email,
      action: 'auth.login_success',
      entityType: 'user',
      entityId: user._id.toString(),
      ...meta,
      metadata: { role: user.role },
    });

    res.json({ token, user: authUser });
  } catch (err) {
    next(err);
  }
}

export async function getCurrentUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    res.json({ user: req.user });
  } catch (err) {
    next(err);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (req.user) {
      const meta = getRequestMeta(req);
      await AuditLogModel.create({
        actorId: req.user.id,
        actorEmail: req.user.email,
        action: 'auth.logout',
        entityType: 'user',
        entityId: req.user.id,
        ...meta,
      });
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}
