import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../middleware/errorHandler.js';
import { AuditLogModel, ClientModel } from '../models/index.js';

const clientPayloadSchema = z.object({
  companyName: z.string().trim().min(1, 'Company name is required'),
  contactPerson: z.string().trim().optional().default(''),
  email: z.string().trim().email('Invalid email').or(z.literal('')).optional().default(''),
  phone: z.string().trim().optional().default(''),
  address: z.string().trim().optional().default(''),
  internalNotes: z.string().trim().optional().default(''),
});

const updateClientSchema = clientPayloadSchema.extend({
  version: z.number().int().min(0, 'Optimistic lock version is required'),
});

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serializeClient(doc: Record<string, unknown>) {
  return {
    ...doc,
    id: doc._id ? String(doc._id) : undefined,
  };
}

export async function listClients(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const filter = q
      ? {
          $or: [
            { companyName: { $regex: escapeRegex(q), $options: 'i' } },
            { contactPerson: { $regex: escapeRegex(q), $options: 'i' } },
            { email: { $regex: escapeRegex(q), $options: 'i' } },
            { phone: { $regex: escapeRegex(q), $options: 'i' } },
          ],
        }
      : {};

    const clients = await ClientModel.find(filter).sort({ companyName: 1 }).lean();
    res.json({ clients: clients.map((c) => serializeClient(c as Record<string, unknown>)) });
  } catch (err) {
    next(err);
  }
}

export async function getClientById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const client = await ClientModel.findById(req.params.id).lean();
    if (!client) {
      throw new AppError(404, 'CLIENT_NOT_FOUND', 'Client record not found');
    }
    res.json({ client: serializeClient(client as Record<string, unknown>) });
  } catch (err) {
    next(err);
  }
}

export async function createClient(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const payload = clientPayloadSchema.parse(req.body);
    const client = await ClientModel.create({
      ...payload,
      createdBy: req.user.id,
      updatedBy: req.user.id,
    });

    await AuditLogModel.create({
      actorId: req.user.id,
      actorEmail: req.user.email,
      action: 'client.created',
      entityType: 'client',
      entityId: client._id.toString(),
      correlationId: req.id ? String(req.id) : '',
      metadata: { companyName: client.companyName },
    });

    const plain = typeof client.toObject === 'function' ? client.toObject() : client;
    res.status(201).json({ client: serializeClient(plain as Record<string, unknown>) });
  } catch (err) {
    next(err);
  }
}

export async function updateClient(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const payload = updateClientSchema.parse(req.body);
    const client = await ClientModel.findById(req.params.id);
    if (!client) {
      throw new AppError(404, 'CLIENT_NOT_FOUND', 'Client record not found');
    }

    if (client.version !== payload.version) {
      throw new AppError(
        409,
        'VERSION_CONFLICT',
        'Client record was modified by another user. Reload and try again.',
      );
    }

    client.companyName = payload.companyName;
    client.contactPerson = payload.contactPerson;
    client.email = payload.email;
    client.phone = payload.phone;
    client.address = payload.address;
    client.internalNotes = payload.internalNotes;
    client.set('updatedBy', req.user.id);
    await client.save();

    await AuditLogModel.create({
      actorId: req.user.id,
      actorEmail: req.user.email,
      action: 'client.updated',
      entityType: 'client',
      entityId: client._id.toString(),
      correlationId: req.id ? String(req.id) : '',
      metadata: { companyName: client.companyName, version: client.version },
    });

    const plain = typeof client.toObject === 'function' ? client.toObject() : client;
    res.json({ client: serializeClient(plain as Record<string, unknown>) });
  } catch (err) {
    next(err);
  }
}

export async function deleteClient(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const client = await ClientModel.findByIdAndDelete(req.params.id).lean();
    if (!client) {
      throw new AppError(404, 'CLIENT_NOT_FOUND', 'Client record not found');
    }

    await AuditLogModel.create({
      actorId: req.user.id,
      actorEmail: req.user.email,
      action: 'client.deleted',
      entityType: 'client',
      entityId: String(client._id),
      correlationId: req.id ? String(req.id) : '',
      metadata: { companyName: client.companyName },
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}
