import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { isDatabaseReady } from '../config/database.js';
import { ASSETS_DIR } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';
import { AuditLogModel, DocumentAssetModel } from '../models/index.js';
import { getStorageProvider } from '../services/storage/index.js';

const assetTypeSchema = z.enum(['letterhead', 'seal', 'logo', 'watermark', 'footer']);

const uploadAssetSchema = z.object({
  filename: z.string().trim().min(1, 'Filename is required'),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/svg+xml']),
  dataBase64: z.string().min(1, 'Asset content is required'),
});

const MAX_ASSET_BYTES = 5 * 1024 * 1024;

const REFERENCE_ASSET_FALLBACKS: Partial<
  Record<z.infer<typeof assetTypeSchema>, { filename: string; mimeType: string }>
> = {
  letterhead: {
    filename: 'Elegant Navy and Gold Corporate Letterhead (1).png',
    mimeType: 'image/png',
  },
  seal: {
    filename: 'Picture1.jpg',
    mimeType: 'image/jpeg',
  },
};

export function inspectImageDimensions(
  buffer: Buffer,
  mimeType: 'image/png' | 'image/jpeg' | 'image/svg+xml',
): { widthPx: number | null; heightPx: number | null } {
  if (mimeType === 'image/png') {
    if (buffer.length < 24 || buffer.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
      throw new AppError(400, 'INVALID_IMAGE', 'Invalid PNG file header');
    }
    const widthPx = buffer.readUInt32BE(16);
    const heightPx = buffer.readUInt32BE(20);
    if (widthPx <= 0 || heightPx <= 0) {
      throw new AppError(400, 'INVALID_IMAGE', 'PNG dimensions must be positive');
    }
    return { widthPx, heightPx };
  }

  if (mimeType === 'image/jpeg') {
    if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
      throw new AppError(400, 'INVALID_IMAGE', 'Invalid JPEG file header');
    }
    let offset = 2;
    while (offset + 8 < buffer.length) {
      if (buffer[offset] !== 0xff) break;
      const marker = buffer[offset + 1];
      const segLength = buffer.readUInt16BE(offset + 2);
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        const heightPx = buffer.readUInt16BE(offset + 5);
        const widthPx = buffer.readUInt16BE(offset + 7);
        return { widthPx, heightPx };
      }
      if (segLength < 2) break;
      offset += 2 + segLength;
    }
    return { widthPx: null, heightPx: null };
  }

  const svgText = buffer.toString('utf8');
  if (!svgText.includes('<svg')) {
    throw new AppError(400, 'INVALID_IMAGE', 'Invalid SVG markup');
  }
  return { widthPx: null, heightPx: null };
}

export async function listAssets(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const assets = await DocumentAssetModel.find({})
      .sort({ assetType: 1, version: -1 })
      .lean();
    res.json({
      assets: assets.map((a) => ({
        ...a,
        id: a._id ? String(a._id) : undefined,
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function uploadBrandAsset(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const assetType = assetTypeSchema.parse(req.params.assetType);
    const payload = uploadAssetSchema.parse(req.body);
    const cleanBase64 = payload.dataBase64.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');

    if (buffer.byteLength === 0 || buffer.byteLength > MAX_ASSET_BYTES) {
      throw new AppError(
        400,
        'INVALID_ASSET_SIZE',
        'Asset must be non-empty and under 5 MB',
      );
    }

    const { widthPx, heightPx } = inspectImageDimensions(buffer, payload.mimeType);
    const aspectRatio =
      widthPx && heightPx ? Number((widthPx / heightPx).toFixed(4)) : null;

    const latest = await DocumentAssetModel.findOne({ assetType })
      .sort({ version: -1 })
      .select('version')
      .lean();
    const nextVersion = (latest?.version ?? 0) + 1;

    const safeFilename = path.basename(payload.filename).replace(/[^a-zA-Z0-9._-]/g, '_');
    const storage = getStorageProvider();
    const stored = await storage.putObject({
      keyHint: `brand-assets/${assetType}/v${nextVersion}-${safeFilename}`,
      buffer,
      contentType: payload.mimeType,
      metadata: {
        assetType,
        version: String(nextVersion),
      },
    });

    await DocumentAssetModel.updateMany(
      { assetType, isActive: true },
      { $set: { isActive: false } },
    );

    const created = await DocumentAssetModel.create({
      assetType,
      filename: payload.filename,
      storageProvider: stored.provider,
      storageKey: stored.storageKey,
      version: nextVersion,
      checksumSha256: stored.checksumSha256,
      mimeType: payload.mimeType,
      sizeBytes: stored.sizeBytes,
      widthPx,
      heightPx,
      aspectRatio,
      isActive: true,
      uploadedBy: req.user.id,
    });

    await AuditLogModel.create({
      actorId: req.user.id,
      actorEmail: req.user.email,
      action: 'asset.uploaded',
      entityType: 'asset',
      entityId: created._id.toString(),
      correlationId: req.id ? String(req.id) : '',
      metadata: {
        assetType,
        version: nextVersion,
        checksumSha256: stored.checksumSha256,
        storageProvider: stored.provider,
      },
    });

    const plain = typeof created.toObject === 'function' ? created.toObject() : created;
    res.status(201).json({
      asset: {
        ...(plain as Record<string, unknown>),
        id: created._id.toString(),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getActiveBrandAsset(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const assetType = assetTypeSchema.parse(req.params.assetType);

    if (isDatabaseReady()) {
      const asset = await DocumentAssetModel.findOne({ assetType, isActive: true })
        .sort({ version: -1 })
        .lean();

      if (asset) {
        const storage = getStorageProvider(asset.storageProvider);
        const buffer = await storage.getObjectBuffer(asset.storageKey);
        res.setHeader('Content-Type', asset.mimeType);
        res.setHeader('ETag', `"${asset.checksumSha256}"`);
        res.setHeader('Cache-Control', 'private, max-age=300');
        res.send(buffer);
        return;
      }
    }

    const fallback = REFERENCE_ASSET_FALLBACKS[assetType];
    if (fallback) {
      const fullPath = path.join(ASSETS_DIR, fallback.filename);
      if (fs.existsSync(fullPath)) {
        const buffer = fs.readFileSync(fullPath);
        res.setHeader('Content-Type', fallback.mimeType);
        res.setHeader('Cache-Control', 'private, max-age=300');
        res.send(buffer);
        return;
      }
    }

    throw new AppError(404, 'ASSET_NOT_FOUND', `No active ${assetType} asset is configured`);
  } catch (err) {
    next(err);
  }
}
