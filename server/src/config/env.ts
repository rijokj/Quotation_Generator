import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');

// Load .env from repo root or server/ if present
dotenv.config({ path: path.join(repoRoot, '.env') });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z
    .string()
    .min(1, 'MONGODB_URI is required')
    .default('mongodb://127.0.0.1:27017/phoenix_quotation'),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  JWT_SECRET: z
    .string()
    .min(16, 'JWT_SECRET must be at least 16 characters')
    .default('dev-insecure-secret-change-in-prod'),
  JWT_EXPIRES_IN: z.string().default('12h'),
  STORAGE_PROVIDER: z.enum(['gridfs', 'r2', 's3']).default('gridfs'),
  OBJECT_STORAGE_BUCKET: z.string().optional().default(''),
  OBJECT_STORAGE_REGION: z.string().optional().default('auto'),
  OBJECT_STORAGE_ENDPOINT: z.string().optional().default(''),
  OBJECT_STORAGE_ACCESS_KEY_ID: z.string().optional().default(''),
  OBJECT_STORAGE_SECRET_ACCESS_KEY: z.string().optional().default(''),
  DEFAULT_VAT_RATE: z.coerce.number().min(0).max(100).default(5),
  DEFAULT_DEC2026_SEQUENCE_OFFSET: z.coerce.number().int().min(0).default(200),
  PUPPETEER_EXECUTABLE_PATH: z.string().optional().default(''),
  PDF_RENDER_CONCURRENCY: z.coerce.number().int().min(1).max(8).default(2),
  PDF_RENDER_TIMEOUT_MS: z.coerce.number().int().min(5000).max(60000).default(20000),
  SEED_ADMIN_EMAIL: z.string().email().default('admin@phoenixaura.ae'),
  SEED_ADMIN_PASSWORD: z.string().min(8).default('ChangeMe123!'),
  SEED_ADMIN_NAME: z.string().min(1).default('Phoenix Aura Admin'),
});

export type AppEnv = z.infer<typeof envSchema>;

export function loadEnv(raw: Record<string, string | undefined> = process.env): AppEnv {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  const data = parsed.data;
  if (data.NODE_ENV === 'production') {
    if (!raw.MONGODB_URI) {
      throw new Error('MONGODB_URI must be explicitly set in production');
    }
    if (!raw.JWT_SECRET || data.JWT_SECRET.includes('dev-insecure')) {
      throw new Error('A strong JWT_SECRET must be explicitly set in production');
    }
    if ((data.STORAGE_PROVIDER === 'r2' || data.STORAGE_PROVIDER === 's3') && !data.OBJECT_STORAGE_BUCKET) {
      throw new Error('OBJECT_STORAGE_BUCKET is required when STORAGE_PROVIDER is r2 or s3');
    }
  }

  return data;
}

export const env = loadEnv();
export const REPO_ROOT = repoRoot;
export const ASSETS_DIR = path.join(repoRoot, 'assets');
export const FONTS_DIR = path.join(ASSETS_DIR, 'fonts');
