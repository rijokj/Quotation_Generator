import assert from 'node:assert/strict';
import http from 'node:http';
import test, { mock } from 'node:test';
import mongoose from 'mongoose';
import { getStarterPresetForType } from '@phoenix/document-template';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/controllers/authController.js';
import {
  AuditLogModel,
  CompanySettingsModel,
  DocumentAssetModel,
  QuotationModel,
  QuotationTemplateModel,
  ReferenceCounterModel,
  UserModel,
} from '../src/models/index.js';

async function withServer(fn: (baseUrl: string) => Promise<void>) {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  try {
    await fn(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
}

function buildValidQuotationBody(overrides: Record<string, unknown> = {}) {
  return {
    type: 'rental',
    proposalDate: '2026-12-15',
    titleBanner: 'Rental Proposal | Staff Accommodation | 309 Rooms',
    subject: 'Rental Proposal | Staff Accommodation 309 Rooms | Jebel Ali, Dubai',
    client: {
      name: 'BK Gulf LLC',
      attention: 'Mr. Nelson Das',
    },
    property: {
      location: 'Jebel Ali, Dubai, UAE',
    },
    table2Headers: ['Feature', 'Details'],
    features: [
      { label: 'Property Type', value: 'G+4 Building', order: 1, isVisible: true },
      { label: 'Total Rooms', value: '309 Rooms', order: 2, isVisible: true },
    ],
    paragraphs: {
      utilities: 'Utilities & Services: DEWA borne by landlord.',
      availabilityLine: 'Availability is subject to prior lease confirmation.',
      closing: 'We look forward to assisting you.',
    },
    senders: [{ name: 'Nowshad Ahamed', mobile: '+971 50 651 2164' }],
    layout: {
      paperSize: 'A4',
      orientation: 'portrait',
      smartFit: true,
      layoutMode: 'standard',
      fontScale: 1,
    },
    ...overrides,
  };
}

test('getStarterPresetForType returns distinct Rental and Sale presets', () => {
  const rental = getStarterPresetForType('rental');
  const sale = getStarterPresetForType('sale');
  assert.deepEqual(rental.table2Headers, ['Feature', 'Details']);
  assert.ok(rental.features.length >= 11);
  assert.deepEqual(sale.table2Headers, ['Parameter', 'Property Details']);
  assert.equal(sale.table2Title, 'Property Overview & Specifications');
  assert.ok(sale.paragraphs.amenitySubsections.length >= 2);
});

test('concurrent POST /api/quotations allocates unique sequential references without duplicates', async () => {
  const userId = new mongoose.Types.ObjectId();
  const counters = new Map<string, number>();
  const auditActions: string[] = [];

  mock.method(UserModel, 'findById', () => ({
    select: () => ({
      lean: async () => ({
        _id: userId,
        email: 'emp@phoenixaura.ae',
        name: 'Employee',
        role: 'employee',
        isActive: true,
      }),
    }),
  })) as never;

  mock.method(CompanySettingsModel, 'findOne', () => ({
    select: () => ({
      lean: async () => ({
        legacySequenceOffsets: { 'PA-2026-12': 200 },
        brandTokens: { version: 1 },
      }),
    }),
  })) as never;

  mock.method(QuotationTemplateModel, 'findOne', () => ({
    sort: () => ({
      select: () => ({
        lean: async () => ({ version: 1, brandTokenVersion: 1 }),
      }),
    }),
  })) as never;

  mock.method(DocumentAssetModel, 'findOne', () => ({
    sort: () => ({
      select: () => ({
        lean: async () => ({ version: 1 }),
      }),
    }),
  })) as never;

  mock.method(
    ReferenceCounterModel,
    'updateOne',
    async (filter: { _id: string }, update: { $setOnInsert?: { seq: number } }) => {
      if (!counters.has(filter._id) && update.$setOnInsert) {
        counters.set(filter._id, update.$setOnInsert.seq);
      }
      return { acknowledged: true } as never;
    },
  );

  mock.method(ReferenceCounterModel, 'findOneAndUpdate', async (filter: { _id: string }) => {
    const next = (counters.get(filter._id) ?? 0) + 1;
    counters.set(filter._id, next);
    return { _id: filter._id, seq: next } as never;
  });

  mock.method(QuotationModel, 'create', async (doc: Record<string, unknown>) => ({
    ...doc,
    _id: new mongoose.Types.ObjectId(),
    version: 0,
    toObject() {
      return this;
    },
  })) as never;

  mock.method(AuditLogModel, 'create', async (entry: { action: string }) => {
    auditActions.push(entry.action);
    return entry as never;
  });

  const token = signAccessToken({
    id: userId.toString(),
    email: 'emp@phoenixaura.ae',
    role: 'employee',
  });

  try {
    await withServer(async (baseUrl) => {
      const responses = await Promise.all(
        Array.from({ length: 25 }, () =>
          fetch(`${baseUrl}/api/quotations`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(buildValidQuotationBody()),
          }),
        ),
      );

      const refs: string[] = [];
      for (const res of responses) {
        assert.equal(res.status, 201);
        const body = (await res.json()) as { quotation: { referenceNumber: string } };
        refs.push(body.quotation.referenceNumber);
      }

      const uniqueRefs = new Set(refs);
      assert.equal(uniqueRefs.size, 25);
      assert.equal(uniqueRefs.has('PA-2026-12-201'), true);
      assert.equal(uniqueRefs.has('PA-2026-12-225'), true);

      // Manual referenceNumber is accepted when unique and rejects duplicates with 409
      mock.method(QuotationModel, 'findOne', (q: { referenceNumber?: string }) => ({
        select: () => ({
          lean: async () => (q.referenceNumber === 'PA-CUSTOM-501' ? { _id: quotationIdStub } : null),
        }),
      })) as never;
      const quotationIdStub = new mongoose.Types.ObjectId();

      const manualOk = await fetch(`${baseUrl}/api/quotations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(buildValidQuotationBody({ referenceNumber: 'PA-CUSTOM-502' })),
      });
      assert.equal(manualOk.status, 201);
      const manualBody = (await manualOk.json()) as { quotation: { referenceNumber: string } };
      assert.equal(manualBody.quotation.referenceNumber, 'PA-CUSTOM-502');

      const manualDup = await fetch(`${baseUrl}/api/quotations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(buildValidQuotationBody({ referenceNumber: 'PA-CUSTOM-501' })),
      });
      assert.equal(manualDup.status, 409);

      assert.equal(auditActions.filter((a) => a === 'quotation.created').length, 26);
    });
  } finally {
    mock.restoreAll();
  }
});

test('PUT /api/quotations/:id enforces optimistic locking, lock status, and validation', async () => {
  const userId = new mongoose.Types.ObjectId();
  const quotationId = new mongoose.Types.ObjectId();

  const storedDoc: Record<string, unknown> & {
    set: (k: string, v: unknown) => void;
    save: () => Promise<void>;
    toObject: () => Record<string, unknown>;
  } = {
    _id: quotationId,
    referenceNumber: 'PA-2026-12-201',
    revision: 0,
    type: 'rental',
    status: 'draft',
    version: 0,
    createdBy: userId,
    set(key: string, val: unknown) {
      this[key] = val;
    },
    async save() {
      this.version = Number(this.version) + 1;
    },
    toObject() {
      const { set: _s, save: _sv, toObject: _to, ...rest } = this;
      return rest;
    },
  };

  mock.method(UserModel, 'findById', () => ({
    select: () => ({
      lean: async () => ({
        _id: userId,
        email: 'emp@phoenixaura.ae',
        name: 'Employee',
        role: 'employee',
        isActive: true,
      }),
    }),
  })) as never;

  mock.method(CompanySettingsModel, 'findOne', () => ({
    select: () => ({
      lean: async () => ({
        employeeVisibilityScope: 'all',
        lockQuotationOnPdfGeneration: true,
      }),
    }),
  })) as never;

  mock.method(QuotationModel, 'findOne', () => ({
    select: () => ({
      lean: async () => null,
    }),
  })) as never;

  mock.method(QuotationModel, 'findById', async (id: string) => {
    if (id === quotationId.toString()) {
      return storedDoc as never;
    }
    return null as never;
  });

  const auditActions: string[] = [];
  mock.method(AuditLogModel, 'create', async (entry: { action: string }) => {
    auditActions.push(entry.action);
    return entry as never;
  });

  const token = signAccessToken({
    id: userId.toString(),
    email: 'emp@phoenixaura.ae',
    role: 'employee',
  });

  try {
    await withServer(async (baseUrl) => {
      // 1. Missing mandatory client.name -> 400 VALIDATION_ERROR
      const invalidRes = await fetch(`${baseUrl}/api/quotations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(buildValidQuotationBody({ client: { name: '' } })),
      });
      assert.equal(invalidRes.status, 400);

      // 2. First editor updates with version 0 and edits referenceNumber -> succeeds and bumps version to 1
      const okUpdate = await fetch(`${baseUrl}/api/quotations/${quotationId.toString()}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(
          buildValidQuotationBody({
            version: 0,
            referenceNumber: 'PA-2026-12-777',
          }),
        ),
      });
      assert.equal(okUpdate.status, 200);
      const okBody = (await okUpdate.json()) as {
        quotation: { version: number; referenceNumber: string };
      };
      assert.equal(okBody.quotation.version, 1);
      assert.equal(okBody.quotation.referenceNumber, 'PA-2026-12-777');

      // 3. Second editor submits stale version 0 -> 409 VERSION_CONFLICT
      const staleUpdate = await fetch(`${baseUrl}/api/quotations/${quotationId.toString()}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(buildValidQuotationBody({ version: 0 })),
      });
      assert.equal(staleUpdate.status, 409);
      const staleBody = (await staleUpdate.json()) as { error: { code: string } };
      assert.equal(staleBody.error.code, 'VERSION_CONFLICT');

      // 4. Locked status ('generated') rejects direct PUT -> 409 QUOTATION_LOCKED
      storedDoc.status = 'generated';
      const lockedUpdate = await fetch(`${baseUrl}/api/quotations/${quotationId.toString()}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(buildValidQuotationBody({ version: 1 })),
      });
      assert.equal(lockedUpdate.status, 409);
      const lockedBody = (await lockedUpdate.json()) as { error: { code: string } };
      assert.equal(lockedBody.error.code, 'QUOTATION_LOCKED');

      assert.deepEqual(auditActions, ['quotation.updated']);
    });
  } finally {
    mock.restoreAll();
  }
});
