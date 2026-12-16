import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test, { mock } from 'node:test';
import JSZip from 'jszip';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { ASSETS_DIR } from '../src/config/env.js';
import { signAccessToken } from '../src/controllers/authController.js';
import {
  AuditLogModel,
  ClientModel,
  CompanySettingsModel,
  ImportSessionModel,
  PropertyModel,
  QuotationModel,
  ReferenceCounterModel,
  SenderProfileModel,
  UserModel,
} from '../src/models/index.js';
import { analyzeAndDeduplicateSession } from '../src/services/importer/deduplicator.js';
import {
  parseDocxProposal,
  parsePdfProposal,
} from '../src/services/importer/documentParser.js';
import { extractStructuredFinancialsFromFeatures } from '../src/services/importer/financialExtractor.js';
import { fromDecimal128 } from '../src/services/calculations/index.js';
import { sha256Hex } from '../src/services/storage/index.js';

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

async function createSampleDocxBuffer(params: {
  clientName: string;
  refNo: string;
  location: string;
  rooms: string;
}): Promise<Buffer> {
  const zip = new JSZip();
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
  <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:body>
      <w:tbl>
        <w:tr><w:tc><w:p><w:r><w:t>Rental Proposal | Staff Accommodation</w:t></w:r></w:p></w:tc></w:tr>
        <w:tr>
          <w:tc><w:p><w:r><w:t>Client Name</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>${params.clientName}</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>Ref No</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>${params.refNo}</w:t></w:r></w:p></w:tc>
        </w:tr>
        <w:tr>
          <w:tc><w:p><w:r><w:t>Property Location</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>${params.location}</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>Attention</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>Mr. Nelson Das</w:t></w:r></w:p></w:tc>
        </w:tr>
        <w:tr>
          <w:tc><w:p><w:r><w:t>Subject</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>Rental Proposal | ${params.rooms}</w:t></w:r></w:p></w:tc>
        </w:tr>
      </w:tbl>
      <w:tbl>
        <w:tr>
          <w:tc><w:p><w:r><w:t>Feature</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>Details</w:t></w:r></w:p></w:tc>
        </w:tr>
        <w:tr>
          <w:tc><w:p><w:r><w:t>Property Type</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>G+4 Building</w:t></w:r></w:p></w:tc>
        </w:tr>
        <w:tr>
          <w:tc><w:p><w:r><w:t>Total Rooms</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>${params.rooms}</w:t></w:r></w:p></w:tc>
        </w:tr>
      </w:tbl>
      <w:p><w:r><w:t>Utilities &amp; Services: DEWA borne by landlord.</w:t></w:r></w:p>
      <w:p><w:r><w:t>Best regards,</w:t></w:r></w:p>
      <w:p><w:r><w:t>Nowshad Ahamed</w:t></w:r></w:p>
      <w:p><w:r><w:t>Mobile: +971 50 651 2164</w:t></w:r></w:p>
    </w:body>
  </w:document>`;
  zip.file('word/document.xml', xml);
  return zip.generateAsync({ type: 'nodebuffer' });
}

test('parsePdfProposal accurately extracts fields from real reference Rental & Sale PDFs', async () => {
  const rentalBuf = fs.readFileSync(
    path.join(ASSETS_DIR, 'Ref no. PA-198 Rental proposal for 309 rooms Jebel Ali.pdf'),
  );
  const rental = await parsePdfProposal(
    rentalBuf,
    'Ref no. PA-198 Rental proposal for 309 rooms Jebel Ali.pdf',
  );
  assert.equal(rental.type, 'rental');
  assert.equal(rental.referenceNumber, 'PA-2026-12-198');
  assert.equal(rental.client.name, 'BK Gulf LLC');
  assert.equal(rental.property.location, 'Jebel Ali, Dubai, UAE');
  assert.ok(rental.features.length >= 10);
  assert.ok(rental.paragraphs.utilities.includes('DEWA'));

  const saleBuf = fs.readFileSync(
    path.join(ASSETS_DIR, 'Ref No. 149 SALE PROPOSAL 232 Rooms, Jebel Ali.pdf'),
  );
  const sale = await parsePdfProposal(
    saleBuf,
    'Ref No. 149 SALE PROPOSAL 232 Rooms, Jebel Ali.pdf',
  );
  assert.equal(sale.type, 'sale');
  assert.equal(sale.referenceNumber, 'PA-2026-11-149');
  assert.equal(sale.client.name, 'SANMARCO REALESTATE');
  assert.equal(sale.property.meta.plotNumber, '599-2267');
  assert.ok(sale.features.length >= 12);
});

test('parseDocxProposal and deduplicator cluster repeated clients, properties, and colliding ref numbers', async () => {
  const docx1 = await createSampleDocxBuffer({
    clientName: 'BK Gulf LLC',
    refNo: 'PA-2026-12-301',
    location: 'Jebel Ali, Dubai, UAE',
    rooms: '309 Rooms',
  });
  const docx2 = await createSampleDocxBuffer({
    clientName: 'B.K. Gulf L.L.C.',
    refNo: 'PA-2026-12-301',
    location: 'Jebel Ali, Dubai',
    rooms: '309 Rooms',
  });

  const p1 = await parseDocxProposal(docx1, 'offer-1.docx');
  const p2 = await parseDocxProposal(docx2, 'offer-2.docx');

  assert.equal(p1.client.name, 'BK Gulf LLC');
  assert.equal(p2.client.name, 'B.K. Gulf L.L.C.');

  mock.method(ClientModel, 'find', () => ({ lean: async () => [] })) as never;
  mock.method(PropertyModel, 'find', () => ({ lean: async () => [] })) as never;
  mock.method(QuotationModel, 'find', () => ({
    select: () => ({ lean: async () => [] }),
  })) as never;

  try {
    const analyzed = await analyzeAndDeduplicateSession([
      {
        itemId: '1',
        pairKey: 'offer-1',
        wordFilename: 'offer-1.docx',
        pdfFilename: 'offer-1.pdf',
        parseSource: 'docx',
        confidence: p1.confidence,
        warnings: [...p1.warnings],
        include: true,
        clientGroupId: 'pending',
        propertyGroupId: 'pending',
        stagedPdf: null,
        parsed: p1,
      },
      {
        itemId: '2',
        pairKey: 'offer-2',
        wordFilename: 'offer-2.docx',
        pdfFilename: '',
        parseSource: 'docx',
        confidence: p2.confidence,
        warnings: [...p2.warnings],
        include: true,
        clientGroupId: 'pending',
        propertyGroupId: 'pending',
        stagedPdf: null,
        parsed: p2,
      },
    ]);

    assert.equal(analyzed.clientClusters.length, 1);
    assert.equal(analyzed.clientClusters[0].quotationCount, 2);
    assert.equal(analyzed.propertyClusters.length, 1);
    assert.equal(analyzed.propertyClusters[0].quotationCount, 2);
    assert.equal(analyzed.propertyClusters[0].suggestedInternalRef, 'PA-PROP-001 - 309 Rooms');
    assert.equal(analyzed.items[0].parsed.revision, 0);
    assert.equal(analyzed.items[1].parsed.revision, 1);
  } finally {
    mock.restoreAll();
  }
});

test('deduplicator formats property internalReference with Rooms and calculated/explicit PAX', async () => {
  mock.method(ClientModel, 'find', () => ({ lean: async () => [] })) as never;
  mock.method(PropertyModel, 'find', () => ({ lean: async () => [] })) as never;
  mock.method(QuotationModel, 'find', () => ({
    select: () => ({ lean: async () => [] }),
  })) as never;

  const baseMeta = {
    plotNumber: '',
    propertyType: 'G+4 Building',
    mohreRegistration: '',
    washrooms: '',
    kitchenDining: '',
    ac: '',
    laundry: '',
    elevators: '',
    includedServices: '',
    commercialTerms: '',
    availability: '',
  };

  try {
    const res = await analyzeAndDeduplicateSession([
      {
        itemId: 'a',
        pairKey: 'a',
        wordFilename: 'PA-153.docx',
        pdfFilename: '',
        parseSource: 'docx',
        confidence: 'high',
        warnings: [],
        include: true,
        clientGroupId: 'pending',
        propertyGroupId: 'pending',
        stagedPdf: null,
        parsed: {
          parseSource: 'docx',
          confidence: 'high',
          warnings: [],
          type: 'rental',
          referenceNumber: 'PA-2026-12-153',
          revision: 0,
          proposalDateIso: '2026-12-15',
          titleBanner: 'Rental Proposal',
          subject: '228 rooms',
          client: { name: 'Client A', attention: '' },
          property: {
            location: 'Jebel Ali',
            meta: { ...baseMeta, rooms: '228 Rooms.', capacity: '1408 persons' },
          },
          table2Title: '',
          table2Headers: ['Feature', 'Details'],
          features: [],
          paragraphs: { utilities: '', availabilityLine: '', closing: '', amenitiesTitle: '', amenitySubsections: [] },
          senders: [],
        },
      },
      {
        itemId: 'b',
        pairKey: 'b',
        wordFilename: 'PA-171.docx',
        pdfFilename: '',
        parseSource: 'docx',
        confidence: 'high',
        warnings: [],
        include: true,
        clientGroupId: 'pending',
        propertyGroupId: 'pending',
        stagedPdf: null,
        parsed: {
          parseSource: 'docx',
          confidence: 'high',
          warnings: [],
          type: 'rental',
          referenceNumber: 'PA-2026-12-171',
          revision: 0,
          proposalDateIso: '2026-12-15',
          titleBanner: 'Rental Proposal | 70 Pax DIP 2',
          subject: '70 Pax DIP 2',
          client: { name: 'Client B', attention: '' },
          property: {
            location: 'DIP 2, Dubai',
            meta: { ...baseMeta, rooms: '', capacity: '' },
          },
          table2Title: '',
          table2Headers: ['Feature', 'Details'],
          features: [],
          paragraphs: { utilities: '', availabilityLine: '', closing: '', amenitiesTitle: '', amenitySubsections: [] },
          senders: [],
        },
      },
      {
        itemId: 'c',
        pairKey: 'c',
        wordFilename: 'PA-151.docx',
        pdfFilename: '',
        parseSource: 'docx',
        confidence: 'high',
        warnings: [],
        include: true,
        clientGroupId: 'pending',
        propertyGroupId: 'pending',
        stagedPdf: null,
        parsed: {
          parseSource: 'docx',
          confidence: 'high',
          warnings: [],
          type: 'rental',
          referenceNumber: 'PA-2026-12-151',
          revision: 0,
          proposalDateIso: '2026-12-15',
          titleBanner: 'Rental Proposal',
          subject: '20 Rooms',
          client: { name: 'Client C', attention: '' },
          property: {
            location: 'Al Quoz, Dubai',
            meta: { ...baseMeta, rooms: '20 Rooms', capacity: 'Upto 8 person per room' },
          },
          table2Title: '',
          table2Headers: ['Feature', 'Details'],
          features: [],
          paragraphs: { utilities: '', availabilityLine: '', closing: '', amenitiesTitle: '', amenitySubsections: [] },
          senders: [],
        },
      },
    ]);

    assert.equal(res.propertyClusters[0].suggestedInternalRef, 'PA-PROP-001 - 228 Rooms / 1408 PAX');
    assert.equal(res.propertyClusters[1].suggestedInternalRef, 'PA-PROP-002 - 70 PAX');
    assert.equal(res.propertyClusters[2].suggestedInternalRef, 'PA-PROP-003 - 20 Rooms / 160 PAX');
  } finally {
    mock.restoreAll();
  }
});

test('Bulk import endpoints pair DOCX + PDF chunked upload and commit deduplicated records', async () => {
  const userId = new mongoose.Types.ObjectId();
  const sessionId = new mongoose.Types.ObjectId();
  const docxBuf = await createSampleDocxBuffer({
    clientName: 'Al Futtaim Contracting LLC',
    refNo: 'PA-2026-12-450',
    location: 'Al Quoz Industrial Area 2, Dubai',
    rooms: '120 Rooms',
  });
  const pdfBuf = fs.readFileSync(
    path.join(ASSETS_DIR, 'Ref no. PA-198 Rental proposal for 309 rooms Jebel Ali.pdf'),
  );

  const sessionState: Record<string, unknown> & {
    set: (k: string, v: unknown) => void;
    save: () => Promise<void>;
    toObject: () => Record<string, unknown>;
  } = {
    _id: sessionId,
    createdBy: userId,
    status: 'staging',
    items: [],
    clientClusters: [],
    propertyClusters: [],
    commitSummary: null,
    set(k: string, v: unknown) {
      this[k] = v;
    },
    async save() {
      // Simulate Mongoose hydrating array items as subdocuments between requests
      return;
    },
    toObject() {
      const { set: _s, save: _sv, toObject: _to, ...rest } = this;
      return JSON.parse(JSON.stringify(rest));
    },
  };

  mock.method(UserModel, 'findById', () => ({
    select: () => ({
      lean: async () => ({
        _id: userId,
        email: 'admin@phoenixaura.ae',
        name: 'Admin',
        role: 'admin',
        isActive: true,
      }),
    }),
  })) as never;

  mock.method(ImportSessionModel, 'create', async (doc: Record<string, unknown>) => {
    Object.assign(sessionState, doc);
    return sessionState as never;
  });
  mock.method(ImportSessionModel, 'findById', async (id: string) => {
    return id === sessionId.toString() ? (sessionState as never) : (null as never);
  });

  mock.method(ClientModel, 'find', () => ({ lean: async () => [] })) as never;
  mock.method(PropertyModel, 'find', () => ({ lean: async () => [] })) as never;
  mock.method(PropertyModel, 'findOne', () => ({
    select: () => ({ lean: async () => null }),
  })) as never;
  mock.method(QuotationModel, 'find', () => ({
    select: () => ({ lean: async () => [] }),
  })) as never;
  mock.method(CompanySettingsModel, 'findOne', () => ({
    select: () => ({ lean: async () => ({ brandTokens: { version: 1 } }) }),
  })) as never;
  mock.method(SenderProfileModel, 'find', () => ({
    limit: () => ({ lean: async () => [] }),
  })) as never;

  const createdClients: unknown[] = [];
  const createdProps: unknown[] = [];
  const createdQuotes: Array<{ referenceNumber: string; pdf?: { sizeBytes: number } }> = [];

  mock.method(ClientModel, 'create', async (doc: Record<string, unknown>) => {
    const id = new mongoose.Types.ObjectId();
    createdClients.push(doc);
    return { ...doc, _id: id } as never;
  });
  mock.method(PropertyModel, 'create', async (doc: Record<string, unknown>) => {
    const id = new mongoose.Types.ObjectId();
    createdProps.push(doc);
    return { ...doc, _id: id } as never;
  });
  mock.method(QuotationModel, 'create', async (doc: Record<string, unknown>) => {
    createdQuotes.push(doc as { referenceNumber: string; pdf?: { sizeBytes: number } });
    return { ...doc, _id: new mongoose.Types.ObjectId() } as never;
  });
  mock.method(ReferenceCounterModel, 'findOneAndUpdate', async () => ({ _id: 'PA-2026-12', seq: 450 }) as never);
  mock.method(AuditLogModel, 'create', async (e: unknown) => e as never);

  const { GridFSStorageProvider } = await import('../src/services/storage/gridfsStorage.js');
  mock.method(
    GridFSStorageProvider.prototype,
    'putObject',
    async (params: { keyHint: string; buffer: Buffer }) => ({
      provider: 'gridfs' as const,
      storageKey: `gridfs://${params.keyHint}`,
      checksumSha256: sha256Hex(params.buffer),
      sizeBytes: params.buffer.byteLength,
    }),
  );

  const token = signAccessToken({
    id: userId.toString(),
    email: 'admin@phoenixaura.ae',
    role: 'admin',
  });

  try {
    await withServer(async (baseUrl) => {
      const sRes = await fetch(`${baseUrl}/api/imports/sessions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(sRes.status, 201);

      const form = new FormData();
      form.append(
        'files',
        new Blob([new Uint8Array(Buffer.from('lockfile'))], {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        }),
        '~$al-futtaim-450.docx',
      );
      form.append(
        'files',
        new Blob([new Uint8Array(docxBuf)], {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        }),
        'al-futtaim-450.docx',
      );
      form.append(
        'files',
        new Blob([new Uint8Array(pdfBuf)], { type: 'application/pdf' }),
        'al-futtaim-450.pdf',
      );

      const upRes = await fetch(`${baseUrl}/api/imports/sessions/${sessionId.toString()}/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      assert.equal(upRes.status, 200);
      const upBody = (await upRes.json()) as {
        session: { stats: { totalItems: number; pairedWordAndPdf: number } };
      };
      assert.equal(upBody.session.stats.totalItems, 1);
      assert.equal(upBody.session.stats.pairedWordAndPdf, 1);

      // Upload a second chunk to verify multi-chunk hydration across requests
      const docxBuf2 = await createSampleDocxBuffer({
        clientName: 'Al Futtaim Contracting L.L.C.',
        refNo: 'PA-2026-12-451',
        location: 'Al Quoz Industrial Area 2, Dubai',
        rooms: '120 Rooms',
      });
      const form2 = new FormData();
      form2.append(
        'files',
        new Blob([new Uint8Array(docxBuf2)], {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        }),
        'al-futtaim-451.docx',
      );
      const upRes2 = await fetch(`${baseUrl}/api/imports/sessions/${sessionId.toString()}/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form2,
      });
      assert.equal(upRes2.status, 200);
      const upBody2 = (await upRes2.json()) as {
        session: { stats: { totalItems: number; totalClientClusters: number } };
      };
      assert.equal(upBody2.session.stats.totalItems, 2);
      assert.equal(upBody2.session.stats.totalClientClusters, 1);

      const commitRes = await fetch(`${baseUrl}/api/imports/sessions/${sessionId.toString()}/commit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ importedStatus: 'generated' }),
      });
      assert.equal(commitRes.status, 200);
      const commitBody = (await commitRes.json()) as {
        summary: {
          quotationsCreated: number;
          pdfsAttached: number;
          clientsCreated: number;
          propertiesCreated: number;
        };
      };
      assert.equal(commitBody.summary.quotationsCreated, 2);
      assert.equal(commitBody.summary.pdfsAttached, 1);
      assert.equal(commitBody.summary.clientsCreated, 1);
      assert.equal(commitBody.summary.propertiesCreated, 1);
      assert.equal(createdQuotes[0].referenceNumber, 'PA-2026-12-450');
      assert.equal(createdQuotes[1].referenceNumber, 'PA-2026-12-451');
      assert.ok((createdQuotes[0].pdf?.sizeBytes ?? 0) > 10000);
    });
  } finally {
    mock.restoreAll();
  }
});

test('extractStructuredFinancialsFromFeatures extracts per-head, per-room, and sale financials cleanly', () => {
  const perHead = extractStructuredFinancialsFromFeatures('rental', [
    { label: 'Total Capacity', value: '1,860 Persons', order: 1, isVisible: true },
    { label: 'Rent', value: 'AED 1,100 per Head (All Inclusive)', order: 2, isVisible: true },
    { label: 'Total Annual Rent', value: 'AED 24,552,000/-', order: 3, isVisible: true },
    { label: 'Payment', value: '4 Cheque', order: 4, isVisible: true },
    { label: 'Security Deposit', value: '5% of the Annual Contract Value', order: 5, isVisible: true },
    { label: 'Agency Commission', value: '5% of the Annual Contract Value + VAT', order: 6, isVisible: true },
  ]);
  assert.equal(perHead.schemaMode, 'structured');
  assert.equal(perHead.persons, 1860);
  assert.equal(perHead.paymentCheques, 4);
  assert.equal(fromDecimal128(perHead.annualRent), '24552000.00');
  assert.equal(fromDecimal128(perHead.monthlyRent), '2046000.00');

  const perRoom = extractStructuredFinancialsFromFeatures('rental', [
    { label: 'Total Rooms', value: '3 Rooms.', order: 1, isVisible: true },
    { label: 'Capacity/Room', value: 'Up to 8 Persons per Room', order: 2, isVisible: true },
    { label: 'Monthly Rent/ Room', value: 'AED 8000/- All Inclusive', order: 3, isVisible: true },
    { label: 'Total Annual Rent', value: 'AED 288,000/-', order: 4, isVisible: true },
    { label: 'Payment', value: '3 Cheque', order: 5, isVisible: true },
  ]);
  assert.equal(perRoom.schemaMode, 'structured');
  assert.equal(perRoom.persons, 24);
  assert.equal(fromDecimal128(perRoom.monthlyRent), '24000.00');
  assert.equal(fromDecimal128(perRoom.annualRent), '288000.00');

  const sale = extractStructuredFinancialsFromFeatures('sale', [
    { label: 'Asking Sale Price', value: 'AED 50,000,000/-', order: 1, isVisible: true },
    { label: 'Agency Fee', value: '2% of Total Sale Price + 5% VAT', order: 2, isVisible: true },
  ]);
  assert.equal(sale.schemaMode, 'structured');
  assert.equal(fromDecimal128(sale.salePrice), '50000000.00');
  assert.equal(fromDecimal128(sale.grandTotal), '51050000.00');
});
