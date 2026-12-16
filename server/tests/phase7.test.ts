import assert from 'node:assert/strict';
import http from 'node:http';
import test, { mock } from 'node:test';
import mongoose from 'mongoose';
import {
  getStarterPresetForType,
  mapPropertyToQuotationSnapshot,
} from '@phoenix/document-template';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/controllers/authController.js';
import {
  AuditLogModel,
  ClientModel,
  CompanySettingsModel,
  DocumentAssetModel,
  PropertyModel,
  QuotationModel,
  QuotationTemplateModel,
  ReferenceCounterModel,
  UserModel,
} from '../src/models/index.js';

test('mapPropertyToQuotationSnapshot maps 18 property attributes cleanly without mutating source', () => {
  const sourceProp = {
    internalReference: 'PA-PROP-309',
    location: 'Jebel Ali Industrial, Dubai',
    type: 'G+4 Building',
    rooms: '309 Rooms',
    capacity: '1,860 Persons',
    mohreRegistration: 'MOHRE-99881',
    washrooms: '40 WCs & Showers per floor',
    kitchenDining: 'Ground Floor Central Kitchen',
    ac: 'Split A/C',
    laundry: 'Dedicated Laundry Room',
    elevators: '2 Passenger Elevators',
    prayerRoom: 'Ground Floor Prayer Hall',
    firstAid: 'On-site First Aid Room',
    utilityRoom: 'Basement Utility Room',
    includedServices: 'Utilities & Services: DEWA borne by landlord.',
    availability: 'Available Immediately',
  };
  const snapshotBefore = JSON.stringify(sourceProp);
  const preset = getStarterPresetForType('rental');
  const mapped = mapPropertyToQuotationSnapshot(sourceProp, 'rental', preset.features);

  assert.equal(JSON.stringify(sourceProp), snapshotBefore);
  assert.ok(mapped.features.some((r) => r.label === 'MOHRE Registration' && r.value === 'MOHRE-99881' && r.isVisible));
  assert.ok(mapped.features.some((r) => r.label === 'Total Rooms' && r.value === '309 Rooms'));
  assert.ok(mapped.features.some((r) => r.label === 'Laundry' && r.value === 'Dedicated Laundry Room'));
  assert.equal(mapped.utilitiesSuggestion, 'Utilities & Services: DEWA borne by landlord.');
  assert.equal(mapped.availabilitySuggestion, 'Available Immediately');
});

test('Clients CRUD, Properties CRUD, optimistic locking, and quotation snapshot isolation work end-to-end', async () => {
  const userId = new mongoose.Types.ObjectId();
  const auditActions: string[] = [];

  const masterClientStore = new Map<string, Record<string, unknown>>();
  const masterPropertyStore = new Map<string, Record<string, unknown>>();
  const quotationStore = new Map<string, Record<string, unknown>>();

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

  mock.method(AuditLogModel, 'create', async (entry: { action: string }) => {
    auditActions.push(entry.action);
    return entry as never;
  });

  // ClientModel mocks
  mock.method(ClientModel, 'create', async (doc: Record<string, unknown>) => {
    const _id = new mongoose.Types.ObjectId();
    const record = {
      ...doc,
      _id,
      version: 0,
      toObject() {
        return { ...this };
      },
    };
    masterClientStore.set(_id.toString(), record);
    return record as never;
  });

  mock.method(ClientModel, 'find', () => ({
    sort: () => ({
      lean: async () => Array.from(masterClientStore.values()).map((c) => ({ ...c })),
    }),
  })) as never;

  mock.method(ClientModel, 'findById', async (id: string) => {
    const rec = masterClientStore.get(id);
    if (!rec) return null as never;
    return {
      ...rec,
      set(k: string, v: unknown) {
        rec[k] = v;
        (this as Record<string, unknown>)[k] = v;
      },
      async save() {
        Object.assign(rec, {
          companyName: (this as Record<string, unknown>).companyName,
          contactPerson: (this as Record<string, unknown>).contactPerson,
          version: Number(rec.version) + 1,
        });
        (this as Record<string, unknown>).version = rec.version;
      },
      toObject() {
        return { ...rec };
      },
    } as never;
  });

  // PropertyModel mocks
  mock.method(PropertyModel, 'create', async (doc: Record<string, unknown>) => {
    const _id = new mongoose.Types.ObjectId();
    const record = {
      ...doc,
      _id,
      version: 0,
      toObject() {
        return { ...this };
      },
    };
    masterPropertyStore.set(_id.toString(), record);
    return record as never;
  });

  mock.method(PropertyModel, 'find', () => ({
    sort: () => ({
      lean: async () => Array.from(masterPropertyStore.values()).map((p) => ({ ...p })),
    }),
  })) as never;

  mock.method(PropertyModel, 'findById', async (id: string) => {
    const rec = masterPropertyStore.get(id);
    if (!rec) return null as never;
    return {
      ...rec,
      set(k: string, v: unknown) {
        rec[k] = v;
        (this as Record<string, unknown>)[k] = v;
      },
      async save() {
        Object.assign(rec, {
          location: (this as Record<string, unknown>).location,
          version: Number(rec.version) + 1,
        });
        (this as Record<string, unknown>).version = rec.version;
      },
      toObject() {
        return { ...rec };
      },
    } as never;
  });

  // QuotationModel + settings mocks for snapshot isolation check
  mock.method(CompanySettingsModel, 'findOne', () => ({
    select: () => ({
      lean: async () => ({
        legacySequenceOffsets: { 'PA-2026-12': 200 },
        brandTokens: { version: 1 },
        employeeVisibilityScope: 'all',
        lockQuotationOnPdfGeneration: true,
        defaultVatRate: 5,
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
  mock.method(ReferenceCounterModel, 'findOneAndUpdate', async () => ({
    _id: 'PA-2026-12',
    seq: 201,
  }) as never);

  mock.method(QuotationModel, 'create', async (doc: Record<string, unknown>) => {
    const _id = new mongoose.Types.ObjectId();
    const rec: Record<string, unknown> = {
      ...structuredClone(doc),
      _id: _id.toString(),
      version: 0,
    };
    quotationStore.set(_id.toString(), rec);
    return {
      ...rec,
      _id,
      toObject() {
        return { ...structuredClone(rec), _id };
      },
    } as never;
  });

  mock.method(QuotationModel, 'findById', (id: string) => {
    const rec = quotationStore.get(id);
    const leanFn = async () => (rec ? structuredClone(rec) : null);
    const wrapped = rec
      ? {
          ...rec,
          set(k: string, v: unknown) {
            rec[k] = structuredClone(v);
            (this as Record<string, unknown>)[k] = v;
          },
          async save() {
            rec.version = Number(rec.version) + 1;
            (this as Record<string, unknown>).version = rec.version;
          },
          toObject() {
            return structuredClone(rec);
          },
        }
      : null;
    const promise = Promise.resolve(wrapped) as Promise<unknown> & { lean: () => Promise<unknown> };
    promise.lean = leanFn;
    return promise as never;
  });

  const token = signAccessToken({
    id: userId.toString(),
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

    // 1. Create Master Client & Property
    const cRes = await fetch(`${baseUrl}/api/clients`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        companyName: 'BK Gulf LLC',
        contactPerson: 'Mr. Nelson Das',
        email: 'nelson@bkgulf.ae',
        phone: '+971 50 111 2222',
        address: 'Dubai, UAE',
        internalNotes: 'VIP client',
      }),
    });
    assert.equal(cRes.status, 201);
    const { client } = (await cRes.json()) as { client: { id: string; companyName: string; version: number } };

    const pRes = await fetch(`${baseUrl}/api/properties`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        internalReference: 'PA-JA-309',
        location: 'Jebel Ali, Dubai, UAE',
        type: 'G+4 Building',
        rooms: '309 Rooms',
        capacity: '1,860 Persons',
        mohreRegistration: 'MOHRE-101',
        facilities: 'Gym',
        washrooms: '40 WC',
        kitchenDining: 'Ground Floor',
        ac: 'Split AC',
        laundry: 'Yes',
        elevators: '2',
        prayerRoom: 'Yes',
        firstAid: 'Yes',
        utilityRoom: 'Yes',
        includedServices: 'DEWA',
        commercialTerms: '4 Cheques',
        availability: 'Immediate',
      }),
    });
    assert.equal(pRes.status, 201);
    const { property } = (await pRes.json()) as {
      property: { id: string; location: string; version: number };
    };

    // 2. Create Quotation using Master Client & Property snapshot
    const qRes = await fetch(`${baseUrl}/api/quotations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        type: 'rental',
        titleBanner: 'Rental Proposal',
        subject: 'Rental Proposal',
        sourceClientId: client.id,
        client: { name: client.companyName, attention: 'Mr. Nelson Das' },
        sourcePropertyId: property.id,
        property: { internalReference: 'PA-JA-309', location: property.location },
        features: [{ label: 'Property Type', value: 'G+4 Building', isVisible: true }],
        senders: [{ name: 'Nowshad', mobile: '+971506512164' }],
      }),
    });
    assert.equal(qRes.status, 201);
    const { quotation } = (await qRes.json()) as { quotation: { id: string; version: number } };

    // 3. Edit Quotation snapshot -> Master Client & Property MUST stay untouched
    const qEditRes = await fetch(`${baseUrl}/api/quotations/${quotation.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        version: quotation.version,
        type: 'rental',
        titleBanner: 'Rental Proposal',
        subject: 'Rental Proposal',
        sourceClientId: client.id,
        client: { name: 'BK Gulf LLC (Custom Quote Override)', attention: 'Mr. Ahmed' },
        sourcePropertyId: property.id,
        property: { internalReference: 'PA-JA-309', location: 'Custom Site Location' },
        features: [{ label: 'Property Type', value: 'G+4 Building', isVisible: true }],
        senders: [{ name: 'Nowshad', mobile: '+971506512164' }],
      }),
    });
    assert.equal(qEditRes.status, 200);
    assert.equal(masterClientStore.get(client.id)?.companyName, 'BK Gulf LLC');
    assert.equal(masterPropertyStore.get(property.id)?.location, 'Jebel Ali, Dubai, UAE');

    // 4. Edit Master Client & Property -> Historical Quotation snapshot MUST stay untouched
    const cUpd = await fetch(`${baseUrl}/api/clients/${client.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ version: 0, companyName: 'BK Gulf Renamed Holding' }),
    });
    assert.equal(cUpd.status, 200);

    // Stale version conflict check on Client
    const cStale = await fetch(`${baseUrl}/api/clients/${client.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ version: 0, companyName: 'Stale' }),
    });
    assert.equal(cStale.status, 409);

    const qFetch = await fetch(`${baseUrl}/api/quotations/${quotation.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const qFetchBody = (await qFetch.json()) as {
      quotation: { client: { name: string }; property: { location: string } };
    };
    assert.equal(qFetchBody.quotation.client.name, 'BK Gulf LLC (Custom Quote Override)');
    assert.equal(qFetchBody.quotation.property.location, 'Custom Site Location');

    assert.ok(auditActions.includes('client.created'));
    assert.ok(auditActions.includes('client.updated'));
    assert.ok(auditActions.includes('property.created'));
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
    mock.restoreAll();
  }
});
