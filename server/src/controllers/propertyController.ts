import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../middleware/errorHandler.js';
import { AuditLogModel, PropertyModel } from '../models/index.js';

const propertyPayloadSchema = z.object({
  internalReference: z.string().trim().min(1, 'Internal reference is required'),
  location: z.string().trim().min(1, 'Location is required'),
  type: z.string().trim().optional().default(''),
  rooms: z.string().trim().optional().default(''),
  capacity: z.string().trim().optional().default(''),
  mohreRegistration: z.string().trim().optional().default(''),
  facilities: z.string().trim().optional().default(''),
  washrooms: z.string().trim().optional().default(''),
  kitchenDining: z.string().trim().optional().default(''),
  ac: z.string().trim().optional().default(''),
  laundry: z.string().trim().optional().default(''),
  elevators: z.string().trim().optional().default(''),
  prayerRoom: z.string().trim().optional().default(''),
  firstAid: z.string().trim().optional().default(''),
  utilityRoom: z.string().trim().optional().default(''),
  includedServices: z.string().trim().optional().default(''),
  commercialTerms: z.string().trim().optional().default(''),
  availability: z.string().trim().optional().default(''),
});

const updatePropertySchema = propertyPayloadSchema.extend({
  version: z.number().int().min(0, 'Optimistic lock version is required'),
});

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serializeProperty(doc: Record<string, unknown>) {
  return {
    ...doc,
    id: doc._id ? String(doc._id) : undefined,
  };
}

export async function listProperties(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const filter = q
      ? {
          $or: [
            { internalReference: { $regex: escapeRegex(q), $options: 'i' } },
            { location: { $regex: escapeRegex(q), $options: 'i' } },
            { type: { $regex: escapeRegex(q), $options: 'i' } },
            { mohreRegistration: { $regex: escapeRegex(q), $options: 'i' } },
          ],
        }
      : {};

    const properties = await PropertyModel.find(filter).sort({ internalReference: 1 }).lean();
    res.json({
      properties: properties.map((p) => serializeProperty(p as Record<string, unknown>)),
    });
  } catch (err) {
    next(err);
  }
}

export async function getPropertyById(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const property = await PropertyModel.findById(req.params.id).lean();
    if (!property) {
      throw new AppError(404, 'PROPERTY_NOT_FOUND', 'Property record not found');
    }
    res.json({ property: serializeProperty(property as Record<string, unknown>) });
  } catch (err) {
    next(err);
  }
}

export async function createProperty(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const payload = propertyPayloadSchema.parse(req.body);
    const property = await PropertyModel.create({
      ...payload,
      createdBy: req.user.id,
      updatedBy: req.user.id,
    });

    await AuditLogModel.create({
      actorId: req.user.id,
      actorEmail: req.user.email,
      action: 'property.created',
      entityType: 'property',
      entityId: property._id.toString(),
      correlationId: req.id ? String(req.id) : '',
      metadata: { internalReference: property.internalReference, location: property.location },
    });

    const plain = typeof property.toObject === 'function' ? property.toObject() : property;
    res.status(201).json({ property: serializeProperty(plain as Record<string, unknown>) });
  } catch (err) {
    next(err);
  }
}

export async function updateProperty(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const payload = updatePropertySchema.parse(req.body);
    const property = await PropertyModel.findById(req.params.id);
    if (!property) {
      throw new AppError(404, 'PROPERTY_NOT_FOUND', 'Property record not found');
    }

    if (property.version !== payload.version) {
      throw new AppError(
        409,
        'VERSION_CONFLICT',
        'Property record was modified by another user. Reload and try again.',
      );
    }

    property.internalReference = payload.internalReference;
    property.location = payload.location;
    property.type = payload.type;
    property.rooms = payload.rooms;
    property.capacity = payload.capacity;
    property.mohreRegistration = payload.mohreRegistration;
    property.facilities = payload.facilities;
    property.washrooms = payload.washrooms;
    property.kitchenDining = payload.kitchenDining;
    property.ac = payload.ac;
    property.laundry = payload.laundry;
    property.elevators = payload.elevators;
    property.prayerRoom = payload.prayerRoom;
    property.firstAid = payload.firstAid;
    property.utilityRoom = payload.utilityRoom;
    property.includedServices = payload.includedServices;
    property.commercialTerms = payload.commercialTerms;
    property.availability = payload.availability;
    property.set('updatedBy', req.user.id);
    await property.save();

    await AuditLogModel.create({
      actorId: req.user.id,
      actorEmail: req.user.email,
      action: 'property.updated',
      entityType: 'property',
      entityId: property._id.toString(),
      correlationId: req.id ? String(req.id) : '',
      metadata: { internalReference: property.internalReference, version: property.version },
    });

    const plain = typeof property.toObject === 'function' ? property.toObject() : property;
    res.json({ property: serializeProperty(plain as Record<string, unknown>) });
  } catch (err) {
    next(err);
  }
}

export async function deleteProperty(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const property = await PropertyModel.findByIdAndDelete(req.params.id).lean();
    if (!property) {
      throw new AppError(404, 'PROPERTY_NOT_FOUND', 'Property record not found');
    }

    await AuditLogModel.create({
      actorId: req.user.id,
      actorEmail: req.user.email,
      action: 'property.deleted',
      entityType: 'property',
      entityId: String(property._id),
      correlationId: req.id ? String(req.id) : '',
      metadata: { internalReference: property.internalReference },
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}
