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
  QuotationModel,
  QuotationTemplateModel,
  ReferenceCounterModel,
  UserModel,
} from '../src/models/index.js';

test('Phase 8 lifecycle: search, summary, status lock, duplicate, and immutable revisions work end-to-end', async () => {
  const empId = new mongoose.Types.ObjectId();
  const otherId = new mongoose.Types.ObjectId();
  const origId = new mongoose.Types.ObjectId();
  const auditActions: string[] = [];

  const quotations = new Map<string, Record<string, unknown>>();
  quotations.set(origId.toString(), {
    _id: origId,
    referenceNumber: 'PA-2026-12-201',
    revision: 0,
    parentQuotationId: null,
    type: 'rental',
    status: 'generated',
    version: 1,
    templateVersion: 1,
    brandTokenVersion: 1,
    assetVersions: { letterhead: 1, seal: 1 },
    client: { name: 'BK Gulf LLC', attention: 'Mr. Nelson' },
    property: { location: 'Jebel Ali, Dubai', internalReference: 'PA-JA-309' },
    proposalDate: new Date('2026-12-10T00:00:00Z'),
    titleBanner: 'Rental Proposal | 309 Rooms',
    subject: 'Rental Proposal | Jebel Ali',
    table2Headers: ['Feature', 'Details'],
    features: [{ label: 'Property Type', value: 'G+4 Building', order: 1, isVisible: true }],
    paragraphs: { utilities: 'DEWA borne by landlord', closing: 'Thank you.' },
    financials: { schemaMode: 'legacy_manual', currency: 'AED', fees: [] },
    senders: [{ name: 'Nowshad Ahamed', mobile: '+971 50 651 2164' }],
    layout: {
      paperSize: 'A4',
      orientation: 'portrait',
      smartFit: true,
      layoutMode: 'standard',
      fontScale: 1,
    },
    pdf: {
      storageProvider: 'gridfs',
      storageKey: 'gridfs://orig-pdf',
      checksumSha256: 'abc123',
      pageCount: 1,
      generatedAt: new Date('2026-12-10T10:00:00Z'),
    },
    createdBy: empId,
    createdAt: new Date('2026-12-10T09:00:00Z'),
  });

  // Add another user's quotation to verify 'own' visibility filter
  const otherDocId = new mongoose.Types.ObjectId();
  quotations.set(otherDocId.toString(), {
    _id: otherDocId,
    referenceNumber: 'PA-2026-12-202',
    revision: 0,
    type: 'sale',
    status: 'draft',
    version: 0,
    client: { name: 'Other Client' },
    property: { location: 'DIP 2' },
    proposalDate: new Date('2026-12-11T00:00:00Z'),
    subject: 'Sale Proposal',
    createdBy: otherId,
    createdAt: new Date('2026-12-11T09:00:00Z'),
  });

  let visibilityScope: 'all' | 'own' = 'all';
  let nextCounterSeq = 202;

  mock.method(UserModel, 'findById', () => ({
    select: () => ({
      lean: async () => ({
        _id: empId,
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
        employeeVisibilityScope: visibilityScope,
        lockQuotationOnPdfGeneration: true,
        legacySequenceOffsets: { 'PA-2026-12': 200 },
        brandTokens: { version: 1 },
      }),
    }),
  })) as never;

  mock.method(QuotationTemplateModel, 'findOne', () => ({
    sort: () => ({ select: () => ({ lean: async () => ({ version: 1 }) }) }),
  })) as never;
  mock.method(DocumentAssetModel, 'findOne', () => ({
    sort: () => ({ select: () => ({ lean: async () => ({ version: 1 }) }) }),
  })) as never;
  mock.method(ReferenceCounterModel, 'updateOne', async () => ({ acknowledged: true }) as never);
  mock.method(ReferenceCounterModel, 'findOneAndUpdate', async () => {
    nextCounterSeq += 1;
    return { _id: 'PA-2026-12', seq: nextCounterSeq } as never;
  });

  function applyFilter(filter: Record<string, unknown>) {
    let list = Array.from(quotations.values());
    const clauses = Array.isArray(filter.$and)
      ? (filter.$and as Record<string, unknown>[])
      : [filter];

    for (const c of clauses) {
      if (c.createdBy) {
        list = list.filter((d) => String(d.createdBy) === String(c.createdBy));
      }
      if (c.type) {
        list = list.filter((d) => d.type === c.type);
      }
      if (c.status) {
        list = list.filter((d) => d.status === c.status);
      }
      if (Array.isArray(c.$or)) {
        const rx = (c.$or[0] as { referenceNumber?: { $regex?: string } }).referenceNumber?.$regex;
        if (rx) {
          const re = new RegExp(rx, 'i');
          list = list.filter(
            (d) =>
              re.test(String(d.referenceNumber)) ||
              re.test(String((d.client as { name?: string })?.name ?? '')) ||
              re.test(String((d.property as { location?: string })?.location ?? '')),
          );
        }
      }
    }
    return list;
  }

  mock.method(QuotationModel, 'find', (filter: Record<string, unknown> = {}) => {
    const matched = applyFilter(filter);
    return {
      sort: () => ({
        skip: () => ({
          limit: () => ({
            lean: async () => structuredClone(matched),
          }),
        }),
        limit: () => ({
          lean: async () => structuredClone(matched),
        }),
      }),
    };
  }) as never;

  mock.method(QuotationModel, 'countDocuments', async (filter: Record<string, unknown> = {}) => {
    return applyFilter(filter).length;
  });

  mock.method(QuotationModel, 'findOne', (query: { referenceNumber?: string }) => ({
    sort: () => ({
      select: () => ({
        lean: async () => {
          const matching = Array.from(quotations.values())
            .filter((d) => d.referenceNumber === query.referenceNumber)
            .sort((a, b) => Number(b.revision) - Number(a.revision));
          return matching[0] ? structuredClone(matching[0]) : null;
        },
      }),
    }),
  })) as never;

  mock.method(QuotationModel, 'findById', (id: string) => {
    const rec = quotations.get(id);
    const leanFn = async () => (rec ? structuredClone(rec) : null);
    const wrapped = rec
      ? {
          ...rec,
          set(k: string, v: unknown) {
            rec[k] = structuredClone(v);
            (this as Record<string, unknown>)[k] = v;
          },
          async save() {
            rec.status = (this as Record<string, unknown>).status;
            rec.version = Number(rec.version) + 1;
            (this as Record<string, unknown>).version = rec.version;
          },
          toObject() {
            return structuredClone(rec);
          },
        }
      : null;
    const p = Promise.resolve(wrapped) as Promise<unknown> & { lean: () => Promise<unknown> };
    p.lean = leanFn;
    return p as never;
  });

  mock.method(QuotationModel, 'create', async (doc: Record<string, unknown>) => {
    const _id = new mongoose.Types.ObjectId();
    const stored: Record<string, unknown> = {
      ...structuredClone(doc),
      _id,
      version: 0,
      createdAt: new Date(),
    };
    quotations.set(_id.toString(), stored);
    return {
      ...stored,
      toObject() {
        return structuredClone(stored);
      },
    } as never;
  });

  mock.method(AuditLogModel, 'create', async (entry: { action: string }) => {
    auditActions.push(entry.action);
    return entry as never;
  });

  const token = signAccessToken({
    id: empId.toString(),
    email: 'emp@phoenixaura.ae',
    role: 'employee',
  });

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const baseUrl = `http://127.0.0.1:${address.port}`;

    // 1. Search by query + visibility scope
    const searchAll = await fetch(`${baseUrl}/api/quotations?q=BK%20Gulf&type=rental`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(searchAll.status, 200);
    const searchBody = (await searchAll.json()) as {
      quotations: Array<{ referenceNumber: string }>;
      pagination: { total: number };
    };
    assert.equal(searchBody.pagination.total, 1);
    assert.equal(searchBody.quotations[0].referenceNumber, 'PA-2026-12-201');

    visibilityScope = 'own';
    const summaryOwn = await fetch(`${baseUrl}/api/quotations/summary`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const summaryBody = (await summaryOwn.json()) as { counts: { total: number; generated: number } };
    assert.equal(summaryBody.counts.total, 1);
    assert.equal(summaryBody.counts.generated, 1);
    visibilityScope = 'all';

    // 2. Status transitions + invalid backwards transition + stale version check
    const sentRes = await fetch(`${baseUrl}/api/quotations/${origId.toString()}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status: 'sent', version: 1 }),
    });
    assert.equal(sentRes.status, 200);

    const invalidBack = await fetch(`${baseUrl}/api/quotations/${origId.toString()}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status: 'draft', version: 2 }),
    });
    assert.equal(invalidBack.status, 409);

    // 3. Immutable Revision Rev. 01 + Rev. 02 (original retained intact!)
    const rev1Res = await fetch(`${baseUrl}/api/quotations/${origId.toString()}/revisions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(rev1Res.status, 201);
    const rev1Body = (await rev1Res.json()) as {
      quotation: {
        referenceNumber: string;
        revision: number;
        status: string;
        revisedBy: string;
        revisedAt: string;
        pdf: { storageKey?: string };
      };
    };
    assert.equal(rev1Body.quotation.referenceNumber, 'PA-2026-12-201');
    assert.equal(rev1Body.quotation.revision, 1);
    assert.equal(rev1Body.quotation.status, 'draft');
    assert.equal(String(rev1Body.quotation.revisedBy), empId.toString());
    assert.ok(rev1Body.quotation.revisedAt);
    assert.equal(rev1Body.quotation.pdf?.storageKey, undefined);

    // Source quotation kept original PDF untouched and moved to 'revised'
    const origAfter = quotations.get(origId.toString());
    assert.equal(origAfter?.status, 'revised');
    assert.equal((origAfter?.pdf as { storageKey?: string })?.storageKey, 'gridfs://orig-pdf');

    // Second revision creates Rev. 02
    const rev2Res = await fetch(`${baseUrl}/api/quotations/${origId.toString()}/revisions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(rev2Res.status, 201);
    const rev2Body = (await rev2Res.json()) as { quotation: { revision: number } };
    assert.equal(rev2Body.quotation.revision, 2);

    // 4. Duplicate creates fresh draft with new reference number
    const dupRes = await fetch(`${baseUrl}/api/quotations/${origId.toString()}/duplicate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(dupRes.status, 201);
    const dupBody = (await dupRes.json()) as {
      quotation: { referenceNumber: string; revision: number; status: string };
    };
    assert.equal(dupBody.quotation.referenceNumber, 'PA-2026-12-203');
    assert.equal(dupBody.quotation.revision, 0);
    assert.equal(dupBody.quotation.status, 'draft');

    assert.deepEqual(auditActions, [
      'quotation.status_changed',
      'quotation.revised',
      'quotation.revised',
      'quotation.duplicated',
    ]);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
    mock.restoreAll();
  }
});
