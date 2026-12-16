import type { NextFunction, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { AppError } from '../middleware/errorHandler.js';
import { AuditLogModel, UserModel } from '../models/index.js';

const createUserSchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  role: z.enum(['admin', 'employee']).default('employee'),
});

const updateUserStatusSchema = z.object({
  isActive: z.boolean(),
});

const updateUserRoleSchema = z.object({
  role: z.enum(['admin', 'employee']),
});

const resetPasswordSchema = z.object({
  newPassword: z.string().min(8, 'Password must be at least 8 characters'),
});

export async function listUsers(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const users = await UserModel.find({})
      .select('email name role isActive createdAt updatedAt')
      .sort({ name: 1 })
      .lean();
    res.json({
      users: users.map((u) => ({
        id: u._id.toString(),
        email: u.email,
        name: u.name,
        role: u.role,
        isActive: u.isActive,
        createdAt: u.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function createUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const payload = createUserSchema.parse(req.body);
    const passwordHash = await bcrypt.hash(payload.password, 12);
    const user = await UserModel.create({
      email: payload.email.toLowerCase(),
      name: payload.name,
      role: payload.role,
      passwordHash,
      isActive: true,
    });

    await AuditLogModel.create({
      actorId: req.user?.id ?? null,
      actorEmail: req.user?.email ?? '',
      action: 'auth.user_created',
      entityType: 'user',
      entityId: user._id.toString(),
      correlationId: req.id ? String(req.id) : '',
      metadata: { targetEmail: user.email, role: user.role },
    });

    res.status(201).json({
      user: {
        id: user._id.toString(),
        email: user.email,
        name: user.name,
        role: user.role,
        isActive: user.isActive,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateUserStatus(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { isActive } = updateUserStatusSchema.parse(req.body);
    if (req.user?.id === req.params.id && !isActive) {
      throw new AppError(400, 'CANNOT_DISABLE_SELF', 'Administrators cannot disable their own account');
    }

    const user = await UserModel.findById(req.params.id);
    if (!user) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    }

    user.isActive = isActive;
    await user.save();

    await AuditLogModel.create({
      actorId: req.user?.id ?? null,
      actorEmail: req.user?.email ?? '',
      action: isActive ? 'auth.user_enabled' : 'auth.user_disabled',
      entityType: 'user',
      entityId: user._id.toString(),
      correlationId: req.id ? String(req.id) : '',
      metadata: { targetEmail: user.email, isActive },
    });

    res.json({
      user: {
        id: user._id.toString(),
        email: user.email,
        name: user.name,
        role: user.role,
        isActive: user.isActive,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateUserRole(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { role } = updateUserRoleSchema.parse(req.body);
    if (req.user?.id === req.params.id && role !== 'admin') {
      throw new AppError(400, 'CANNOT_DEMOTE_SELF', 'Administrators cannot remove their own admin role');
    }

    const user = await UserModel.findById(req.params.id);
    if (!user) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    }

    const previousRole = user.role;
    user.role = role;
    await user.save();

    await AuditLogModel.create({
      actorId: req.user?.id ?? null,
      actorEmail: req.user?.email ?? '',
      action: 'auth.user_role_changed',
      entityType: 'user',
      entityId: user._id.toString(),
      correlationId: req.id ? String(req.id) : '',
      metadata: { targetEmail: user.email, previousRole, role },
    });

    res.json({
      user: {
        id: user._id.toString(),
        email: user.email,
        name: user.name,
        role: user.role,
        isActive: user.isActive,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function resetUserPassword(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { newPassword } = resetPasswordSchema.parse(req.body);
    const user = await UserModel.findById(req.params.id);
    if (!user) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    }

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    await user.save();

    await AuditLogModel.create({
      actorId: req.user?.id ?? null,
      actorEmail: req.user?.email ?? '',
      action: 'auth.password_reset',
      entityType: 'user',
      entityId: user._id.toString(),
      correlationId: req.id ? String(req.id) : '',
      metadata: { targetEmail: user.email },
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}
