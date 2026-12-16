import type { Readable } from 'node:stream';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { env } from '../../config/env.js';
import { sha256Hex } from './gridfsStorage.js';
import type { StorageProvider, StoredObjectResult } from './types.js';

export class S3ObjectStorageProvider implements StorageProvider {
  public readonly name: 'r2' | 's3';
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(providerName: 'r2' | 's3') {
    this.name = providerName;
    if (!env.OBJECT_STORAGE_BUCKET) {
      throw new Error('OBJECT_STORAGE_BUCKET is required for R2/S3 storage');
    }
    this.bucket = env.OBJECT_STORAGE_BUCKET;
    this.client = new S3Client({
      region: env.OBJECT_STORAGE_REGION || 'auto',
      endpoint: env.OBJECT_STORAGE_ENDPOINT || undefined,
      credentials:
        env.OBJECT_STORAGE_ACCESS_KEY_ID && env.OBJECT_STORAGE_SECRET_ACCESS_KEY
          ? {
              accessKeyId: env.OBJECT_STORAGE_ACCESS_KEY_ID,
              secretAccessKey: env.OBJECT_STORAGE_SECRET_ACCESS_KEY,
            }
          : undefined,
    });
  }

  async putObject(params: {
    keyHint: string;
    buffer: Buffer;
    contentType: string;
    metadata?: Record<string, string>;
  }): Promise<StoredObjectResult> {
    const checksumSha256 = sha256Hex(params.buffer);
    const key = `${params.keyHint.replace(/^\/+/, '')}`;

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: params.buffer,
        ContentType: params.contentType,
        Metadata: {
          checksumsha256: checksumSha256,
          ...(params.metadata ?? {}),
        },
      }),
    );

    return {
      provider: this.name,
      storageKey: key,
      checksumSha256,
      sizeBytes: params.buffer.byteLength,
      contentType: params.contentType,
    };
  }

  async getObjectStream(storageKey: string): Promise<Readable> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
      }),
    );
    if (!response.Body) {
      throw new Error(`Object not found: ${storageKey}`);
    }
    return response.Body as Readable;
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
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
      }),
    );
  }
}
