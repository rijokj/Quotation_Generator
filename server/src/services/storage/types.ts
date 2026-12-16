import type { Readable } from 'node:stream';

export type StorageProviderName = 'gridfs' | 'r2' | 's3';

export interface StoredObjectResult {
  provider: StorageProviderName;
  storageKey: string;
  checksumSha256: string;
  sizeBytes: number;
  contentType: string;
}

export interface StorageProvider {
  readonly name: StorageProviderName;
  putObject(params: {
    keyHint: string;
    buffer: Buffer;
    contentType: string;
    metadata?: Record<string, string>;
  }): Promise<StoredObjectResult>;
  getObjectBuffer(storageKey: string): Promise<Buffer>;
  getObjectStream(storageKey: string): Promise<Readable>;
  deleteObject(storageKey: string): Promise<void>;
}
