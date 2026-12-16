import assert from 'node:assert/strict';
import http from 'node:http';
import test, { mock } from 'node:test';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/controllers/authController.js';
import {
  AuditLogModel,
  CompanySettingsModel,
  DocumentAssetModel,
  QuotationTemplateModel,
  SenderProfileModel,
  UserModel,
} from '../src/models/index.js';
import { sha256Hex } from '../src/services/storage/index.js';

function createMinimalPng(width: number, height: number): Buffer {
  const sig = Buffer.from('89504e470d0a1a0a', 'hex');
  const ihdrLen = Buffer.alloc(4);
  ihdrLen.writeUInt32BE(13, 0);
  const ihdrType = Buffer.from('IHDR', 'ascii');
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 6; // RGBA
  const ihdrCrc = Buffer.alloc(4);
  return Buffer.concat([sig, ihdrLen, ihdrType, ihdrData, ihdrCrc]);
}

test('Phase 9 Admin Console: read-only tokens, template versioning, asset upload, senders, and user offboarding', async () => {
  const adminId = new mongoose.Types.ObjectId();
  const empId = new mongoose.Types.ObjectId();
  const tplId = new mongoose.Types.ObjectId();
  const auditActions: string[] = [];

  const usersStore = new Map<string, Record<string, unknown>>([
    [
      adminId.toString(),
      { _id: adminId, email: 'admin@pa.ae', name: 'Admin', role: 'admin', isActive: true },
    ],
    [
      empId.toString(),
      { _id: empId, email: 'emp@pa.ae', name: 'Emp', role: 'employee', isActive: true },
    ],
  ]);

  const settingsRecord: Record<string, unknown> = {
    _id: new mongoose.Types.ObjectId(),
    singletonKey: 'default',
    version: 1,
    companyName: 'Phoenix Aura Properties LLC',
    closingCompanyName: 'Phoenix Aura Properties LLC',
    defaultVatRate: 5,
    employeeVisibilityScope: 'all',
    lockQuotationOnPdfGeneration: true,
    smartFitFloors: {
      calibriBodyMinPt: 8,
      arialStrongMinPt: 8.5,
      footerMinPt: 6.5,
      marginTopMinMm: 49,
      marginBottomMinMm: 28,
      marginXMinMm: 10,
    },
    async save() {},
  };

  const templateRecord: Record<string, unknown> = {
    _id: tplId,
    type: 'rental',
    name: 'Rental Template',
    version: 1,
    table2Title: '',
    table2Headers: ['Feature', 'Details'],
    defaultFeatures: [],
    defaultParagraphs: { utilities: '', closing: '' },
    defaultLayout: { smartFit: true, layoutMode: 'standard', fontScale: 1 },
    set(k: string, v: unknown) {
      this[k] = v;
    },
    async save() {},
    toObject() {
      const { set: _s, save: _sv, toObject: _to, ...rest } = this;
      return rest;
    },
  };

  const assetStore: Array<Record<string, unknown>> = [];
  const senderStore: Array<Record<string, unknown>> = [];

  mock.method(UserModel, 'findById', (id: string) => {
    const rec = usersStore.get(id);
    const leanFn = async () => (rec ? { ...rec } : null);
    const wrapped = rec
      ? {
          ...rec,
          async save() {
            usersStore.set(id, { ...this });
          },
        }
      : null;
    const p = Promise.resolve(wrapped) as Promise<unknown> & {
      select: () => { lean: () => Promise<unknown> };
    };
    p.select = () => ({ lean: leanFn });
    return p as never;
  });

  mock.method(UserModel, 'create', async (doc: Record<string, unknown>) => {
    const _id = new mongoose.Types.ObjectId();
    const rec = { ...doc, _id };
    usersStore.set(_id.toString(), rec);
    return rec as never;
  });

  mock.method(UserModel, 'find', () => ({
    select: () => ({
      sort: () => ({
        lean: async () => Array.from(usersStore.values()),
      }),
    }),
  })) as never;

  mock.method(CompanySettingsModel, 'findOne', () => {
    const p = Promise.resolve(settingsRecord) as Promise<unknown> & {
      lean: () => Promise<unknown>;
    };
    p.lean = async () => ({ ...settingsRecord });
    return p as never;
  });

  mock.method(QuotationTemplateModel, 'findById', async (id: string) =>
    id === tplId.toString() ? (templateRecord as never) : (null as never),
  );

  mock.method(SenderProfileModel, 'create', async (doc: Record<string, unknown>) => {
    const _id = new mongoose.Types.ObjectId();
    const rec = {
      ...doc,
      _id,
      toObject() {
        return { ...rec };
      },
    };
    senderStore.push(rec);
    return rec as never;
  });

  mock.method(DocumentAssetModel, 'findOne', () => ({
    sort: () => ({
      select: () => ({
        lean: async () => (assetStore.length > 0 ? assetStore[assetStore.length - 1] : null),
      }),
    }),
  })) as never;

  mock.method(DocumentAssetModel, 'updateMany', async () => ({ acknowledged: true }) as never);
  mock.method(DocumentAssetModel, 'create', async (doc: Record<string, unknown>) => {
    const _id = new mongoose.Types.ObjectId();
    const rec = {
      ...doc,
      _id,
      toObject() {
        return { ...rec };
      },
    };
    assetStore.push(rec);
    return rec as never;
  });

  mock.method(DocumentAssetModel, 'find', () => ({
    sort: () => ({
      lean: async () => [...assetStore],
    }),
  })) as never;

  const { GridFSStorageProvider } = await import('../src/services/storage/gridfsStorage.js');
  mock.method(
    GridFSStorageProvider.prototype,
    'putObject',
    async (params: { keyHint: string; buffer: Buffer; contentType: string }) => ({
      provider: 'gridfs' as const,
      storageKey: `gridfs://${params.keyHint}`,
      checksumSha256: sha256Hex(params.buffer),
      sizeBytes: params.buffer.byteLength,
      contentType: params.contentType,
    }),
  );

  mock.method(AuditLogModel, 'create', async (entry: { action: string }) => {
    auditActions.push(entry.action);
    return entry as never;
  });

  const adminToken = signAccessToken({ id: adminId.toString(), email: 'admin@pa.ae', role: 'admin' });
  const empToken = signAccessToken({ id: empId.toString(), email: 'emp@pa.ae', role: 'employee' });

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const baseUrl = `http://127.0.0.1:${address.port}`;

    // 1. Read-only brandTokens rejection
    const badTokens = await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ brandTokens: { colorNavy: '#000000' } }),
    });
    assert.equal(badTokens.status, 400);
    const badTokensBody = (await badTokens.json()) as { error: { code: string } };
    assert.equal(badTokensBody.error.code, 'BRAND_TOKENS_READ_ONLY');

    // 2. Template publish bumps version
    const tplRes = await fetch(`${baseUrl}/api/templates/${tplId.toString()}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'Rental Template Updated' }),
    });
    assert.equal(tplRes.status, 200);
    const tplBody = (await tplRes.json()) as { template: { version: number } };
    assert.equal(tplBody.template.version, 2);

    // 3. Employee blocked from uploading assets; Admin succeeds with PNG dimensions parsed
    const empUpload = await fetch(`${baseUrl}/api/assets/seal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${empToken}` },
      body: JSON.stringify({
        filename: 'seal.png',
        mimeType: 'image/png',
        dataBase64: createMinimalPng(200, 100).toString('base64'),
      }),
    });
    assert.equal(empUpload.status, 403);

    const adminUpload = await fetch(`${baseUrl}/api/assets/seal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        filename: 'seal.png',
        mimeType: 'image/png',
        dataBase64: createMinimalPng(200, 100).toString('base64'),
      }),
    });
    assert.equal(adminUpload.status, 201);
    const assetBody = (await adminUpload.json()) as {
      asset: { version: number; widthPx: number; heightPx: number; aspectRatio: number };
    };
    assert.equal(assetBody.asset.version, 1);
    assert.equal(assetBody.asset.widthPx, 200);
    assert.equal(assetBody.asset.heightPx, 100);
    assert.equal(assetBody.asset.aspectRatio, 2);

    // 4. Create Sender Profile
    const sndRes = await fetch(`${baseUrl}/api/senders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'Biju Lawrence', mobile: '+971 55 529 9705' }),
    });
    assert.equal(sndRes.status, 201);

    // 5. User creation, role change, password reset, and offboarding
    const newUserRes = await fetch(`${baseUrl}/api/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'New Staff',
        email: 'staff@pa.ae',
        password: 'Password123!',
        role: 'employee',
      }),
    });
    assert.equal(newUserRes.status, 201);
    const { user: createdUser } = (await newUserRes.json()) as { user: { id: string } };

    const roleRes = await fetch(`${baseUrl}/api/users/${createdUser.id}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ role: 'admin' }),
    });
    assert.equal(roleRes.status, 200);

    const resetRes = await fetch(`${baseUrl}/api/users/${createdUser.id}/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ newPassword: 'NewPassword456!' }),
    });
    assert.equal(resetRes.status, 200);

    const disableRes = await fetch(`${baseUrl}/api/users/${createdUser.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(disableRes.status, 200);

    assert.deepEqual(auditActions, [
      'template.updated',
      'asset.uploaded',
      'sender.created',
      'auth.user_created',
      'auth.user_role_changed',
      'auth.password_reset',
      'auth.user_disabled',
    ]);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
    mock.restoreAll();
  }
});
