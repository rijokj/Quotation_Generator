import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { BRAND_COLORS, BRAND_TOKEN_VERSION } from '@phoenix/document-template/tokens';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import {
  CompanySettingsModel,
  DocumentAssetModel,
  QuotationModel,
  formatReferenceNumber,
  formatReferencePrefix,
} from '../src/models/index.js';
import { sha256Hex } from '../src/services/storage/index.js';

test('loadEnv enforces production secrets and storage bucket checks', () => {
  assert.throws(
    () => loadEnv({ NODE_ENV: 'production' }),
    /MONGODB_URI must be explicitly set in production/,
  );

  assert.throws(
    () =>
      loadEnv({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb+srv://example/db',
        JWT_SECRET: 'dev-insecure-secret-change-in-prod',
      }),
    /strong JWT_SECRET/,
  );

  const validProd = loadEnv({
    NODE_ENV: 'production',
    MONGODB_URI: 'mongodb+srv://example/db',
    JWT_SECRET: 'super-strong-production-secret-key-2026',
    STORAGE_PROVIDER: 'r2',
    OBJECT_STORAGE_BUCKET: 'phoenix-assets',
  });
  assert.equal(validProd.STORAGE_PROVIDER, 'r2');
  assert.equal(validProd.PORT, 5000);
});

test('Quotation schema defines optimistic locking, compound unique ref+rev, and Decimal128 fields', () => {
  const indexes = QuotationModel.schema.indexes();
  const hasRefRevUnique = indexes.some(
    ([fields, opts]) => fields.referenceNumber === 1 && fields.revision === 1 && opts.unique === true,
  );
  assert.equal(hasRefRevUnique, true, 'Missing compound unique index on (referenceNumber, revision)');
  assert.equal(QuotationModel.schema.get('optimisticConcurrency'), true);
  assert.equal(QuotationModel.schema.get('versionKey'), 'version');
  assert.equal(QuotationModel.schema.path('financials.annualRent')?.instance, 'Decimal128');
  assert.equal(QuotationModel.schema.path('pdf.storageProvider')?.instance, 'String');
});

test('CompanySettings and DocumentAsset schemas align with brand tokens and persistent storage', () => {
  const settings = new CompanySettingsModel({});
  assert.equal(settings.brandTokens?.version, BRAND_TOKEN_VERSION);
  assert.equal(settings.brandTokens?.colorNavy, BRAND_COLORS.navy);
  assert.equal(settings.brandTokens?.colorLabel, BRAND_COLORS.label);
  assert.equal(DocumentAssetModel.schema.path('storageKey')?.options.required, true);
});

test('Reference number formatter produces PA-YYYY-MM-XXX strings', () => {
  const prefix = formatReferencePrefix(new Date('2026-12-15T00:00:00Z'));
  assert.equal(prefix, 'PA-2026-12');
  assert.equal(formatReferenceNumber(prefix, 201), 'PA-2026-12-201');
  assert.equal(formatReferenceNumber(prefix, 5), 'PA-2026-12-005');
});

test('sha256Hex returns deterministic 64-char hex digest', () => {
  const digest1 = sha256Hex(Buffer.from('phoenix-aura'));
  const digest2 = sha256Hex(Buffer.from('phoenix-aura'));
  assert.equal(digest1, digest2);
  assert.equal(digest1.length, 64);
});

test('GET /api/health returns 200 without requiring database connectivity', async () => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const res = await fetch(`http://127.0.0.1:${address.port}/api/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { status: string; service: string };
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'phoenix-quotation-server');
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
});
