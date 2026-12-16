import type { NextFunction, Request, Response } from 'express';
import { AuditLogModel } from '../models/index.js';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function listAuditLogs(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const clauses: Record<string, unknown>[] = [];

    if (typeof req.query.action === 'string' && req.query.action.trim()) {
      clauses.push({ action: { $regex: escapeRegex(req.query.action.trim()), $options: 'i' } });
    }
    if (typeof req.query.entityType === 'string' && req.query.entityType.trim()) {
      clauses.push({ entityType: req.query.entityType.trim() });
    }
    if (typeof req.query.actorEmail === 'string' && req.query.actorEmail.trim()) {
      clauses.push({
        actorEmail: { $regex: escapeRegex(req.query.actorEmail.trim()), $options: 'i' },
      });
    }

    const filter = clauses.length > 0 ? { $and: clauses } : {};
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
    const skip = (page - 1) * limit;

    const [logs, total] = await Promise.all([
      AuditLogModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      AuditLogModel.countDocuments(filter),
    ]);

    res.json({
      logs: logs.map((l) => ({
        ...l,
        id: l._id ? String(l._id) : undefined,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    next(err);
  }
}
