import { env } from '../../config/env.js';
import { GridFSStorageProvider } from './gridfsStorage.js';
import { S3ObjectStorageProvider } from './s3Storage.js';
import type { StorageProvider, StorageProviderName } from './types.js';

export type { StorageProvider, StorageProviderName, StoredObjectResult } from './types.js';
export { sha256Hex } from './gridfsStorage.js';

const cachedProviders = new Map<StorageProviderName, StorageProvider>();

export function getStorageProvider(provider: StorageProviderName = env.STORAGE_PROVIDER): StorageProvider {
  const existing = cachedProviders.get(provider);
  if (existing) {
    return existing;
  }

  const created =
    provider === 'gridfs' ? new GridFSStorageProvider() : new S3ObjectStorageProvider(provider);
  cachedProviders.set(provider, created);
  return created;
}
