import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import mongoose from 'mongoose';
import type { StorageProvider, StoredObjectResult } from './types.js';

const BUCKET_NAME = 'phoenix_files';

function getBucket(): mongoose.mongo.GridFSBucket {
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('MongoDB connection must be open before using GridFS storage');
  }
  return new mongoose.mongo.GridFSBucket(db, { bucketName: BUCKET_NAME });
}

export function sha256Hex(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export class GridFSStorageProvider implements StorageProvider {
  public readonly name = 'gridfs' as const;

  async putObject(params: {
    keyHint: string;
    buffer: Buffer;
    contentType: string;
    metadata?: Record<string, string>;
  }): Promise<StoredObjectResult> {
    const bucket = getBucket();
    const checksumSha256 = sha256Hex(params.buffer);

    const fileId = await new Promise<mongoose.mongo.ObjectId>((resolve, reject) => {
      const uploadStream = bucket.openUploadStream(params.keyHint, {
        metadata: {
          contentType: params.contentType,
          checksumSha256,
          ...(params.metadata ?? {}),
        },
      });
      uploadStream.on('error', reject);
      uploadStream.on('finish', () => resolve(uploadStream.id as mongoose.mongo.ObjectId));
      Readable.from(params.buffer).pipe(uploadStream);
    });

    return {
      provider: 'gridfs',
      storageKey: fileId.toHexString(),
      checksumSha256,
      sizeBytes: params.buffer.byteLength,
      contentType: params.contentType,
    };
  }

  async getObjectStream(storageKey: string): Promise<Readable> {
    const bucket = getBucket();
    const objectId = new mongoose.mongo.ObjectId(storageKey);
    return bucket.openDownloadStream(objectId);
  }

  async getObjectBuffer(storageKey: string): Promise<Buffer> {
    const stream = await this.getObjectStream(storageKey);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }

  async deleteObject(storageKey: string): Promise<void> {
    const bucket = getBucket();
    const objectId = new mongoose.mongo.ObjectId(storageKey);
    await bucket.delete(objectId);
  }
}
