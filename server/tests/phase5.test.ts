import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test, { after, mock } from 'node:test';
import zlib from 'node:zlib';
import mongoose from 'mongoose';
import type { QuotationDocumentData } from '@phoenix/document-template';
import { createApp } from '../src/app.js';
import { ASSETS_DIR } from '../src/config/env.js';
import { signAccessToken } from '../src/controllers/authController.js';
import {
  AuditLogModel,
  CompanySettingsModel,
  QuotationModel,
  UserModel,
} from '../src/models/index.js';
import { pdfRenderQueue } from '../src/services/pdf/browserQueue.js';
import { renderQuotationPdf } from '../src/services/pdf/smartFitEngine.js';
import { sha256Hex } from '../src/services/storage/index.js';

function fileDataUri(filename: string, mime: string): string | undefined {
  const full = path.join(ASSETS_DIR, filename);
  if (!fs.existsSync(full)) return undefined;
  return `data:${mime};base64,${fs.readFileSync(full).toString('base64')}`;
}

/**
 * Decodes an 8-bit RGB/RGBA PNG buffer using Node's built-in zlib
 * to verify exact brand colours in rendered pixel output.
 */
function extractDistinctPngColors(pngBuf: Buffer): Set<string> {
  assert.equal(pngBuf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'Invalid PNG header');
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = 6;
  const idatChunks: Buffer[] = [];

  while (offset < pngBuf.length) {
    const length = pngBuf.readUInt32BE(offset);
    const type = pngBuf.subarray(offset + 4, offset + 8).toString('ascii');
    const data = pngBuf.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }

  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const prevRow = Buffer.alloc(stride);
  const curRow = Buffer.alloc(stride);
  const colors = new Set<string>();

  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    const filter = raw[rowStart];
    for (let i = 0; i < stride; i++) {
      const x = raw[rowStart + 1 + i];
      const a = i >= bpp ? curRow[i - bpp] : 0;
      const b = prevRow[i];
      const c = i >= bpp ? prevRow[i - bpp] : 0;
      let val = x;
      if (filter === 1) val = (x + a) & 0xff;
      else if (filter === 2) val = (x + b) & 0xff;
      else if (filter === 3) val = (x + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        val = (x + pr) & 0xff;
      }
      curRow[i] = val;
    }
    if (y % 4 === 0) {
      for (let x = 0; x < width; x += 4) {
        const idx = x * bpp;
        const hex = `#${curRow[idx].toString(16).padStart(2, '0')}${curRow[idx + 1]
          .toString(16)
          .padStart(2, '0')}${curRow[idx + 2].toString(16).padStart(2, '0')}`.toUpperCase();
        colors.add(hex);
      }
    }
    curRow.copy(prevRow);
  }

  return colors;
}

function buildRentalData(rowCount: number, arabicClient = false): QuotationDocumentData {
  const baseRows = [
    { label: 'Property Type', value: 'G+4 Building' },
    { label: 'Total Rooms', value: '309 Rooms' },
    { label: 'Total Capacity', value: '1,860 Persons' },
    { label: 'Washroom Facilities', value: "40 WC's , 40 Showers In Each Floor" },
    { label: 'Kitchen & Dining', value: 'Ground Floor' },
    { label: 'Air Conditioning', value: 'Split A/C units provided in all rooms' },
    { label: 'Rent', value: 'AED 1,100 per Head (All Inclusive)' },
    { label: 'Total Annual Rent', value: 'AED 24,552,000/-' },
    { label: 'Payment', value: '4 Cheque' },
    { label: 'Security Deposit', value: '5% of the Annual Contract Value (Refundable)' },
    { label: 'Agency Commission', value: '5% of the Annual Contract Value + VAT' },
  ];

  const features = Array.from({ length: rowCount }, (_, i) => {
    const preset = baseRows[i % baseRows.length];
    return {
      label: i < baseRows.length ? preset.label : `Additional Facility ${i + 1}`,
      value:
        i < baseRows.length
          ? preset.value
          : 'Dedicated compliant workforce amenity and maintenance provision across all floors.',
      order: i + 1,
      isVisible: true,
    };
  });

  return {
    referenceNumber: 'PA-2026-12-198',
    revision: 0,
    type: 'rental',
    titleBanner: 'Rental Proposal | Staff Accommodation | 309 Rooms',
    dateFormatted: 'December 09, 2026',
    client: {
      name: arabicClient ? 'شركة الخليج للمقاولات ذ.م.م / BK Gulf LLC' : 'BK Gulf LLC',
      attention: 'Mr. Nelson Das / Mr. Jeremiah John',
    },
    property: { location: 'Jebel Ali, Dubai, UAE' },
    subject: 'Rental Proposal | Staff Accommodation 309 Rooms | Jebel Ali, Dubai',
    table2Headers: ['Feature', 'Details'],
    features,
    paragraphs: {
      utilities:
        'Utilities & Services: DEWA (Electricity & Water), Cooking Gas, General Maintenance, Cleaning & AMCs — all borne by the landlord.',
      availabilityLine: 'Availability is subject to prior lease confirmation.',
      closing:
        'We look forward to the opportunity of assisting you with your accommodation requirements and arranging a site inspection at your convenience.',
    },
    senders: [
      { name: 'Nowshad Ahmed', mobile: '+971 50 651 2164' },
      { name: 'Biju Lawrence.', mobile: '+971 55 529 9705' },
    ],
    layout: {
      paperSize: 'A4',
      orientation: 'portrait',
      smartFit: true,
      layoutMode: 'standard',
      fontScale: 1,
    },
    assets: {
      letterheadSrc: fileDataUri('Elegant Navy and Gold Corporate Letterhead (1).png', 'image/png'),
      sealSrc: fileDataUri('Picture1.jpg', 'image/jpeg'),
      sealAspectRatio: 1.4492,
    },
  };
}

after(async () => {
  await pdfRenderQueue.closeBrowser();
});

test('Golden file: PA-198 Rental renders 1 A4 page with exact sampled brand colours', async () => {
  const result = await renderQuotationPdf({
    data: buildRentalData(11),
    capturePreviewPng: true,
  });

  assert.equal(result.inspection.pageCount, 1);
  assert.equal(result.inspection.isA4Portrait, true);
  assert.equal(result.inspection.hasTextContent, true);
  assert.equal(result.fittedSinglePage, true);
  assert.equal(result.overflowWarning, null);

  assert.ok(result.previewPngBuffer);
  const sampledColors = extractDistinctPngColors(result.previewPngBuffer);
  assert.equal(sampledColors.has('#17365D'), true, 'Expected #17365D navy fill in rendered pixels');
  assert.equal(sampledColors.has('#BDD7EE'), true, 'Expected #BDD7EE label fill in rendered pixels');
  assert.equal(sampledColors.has('#FFFFFF'), true, 'Expected #FFFFFF white background in rendered pixels');
  assert.equal(sampledColors.has('#000000'), true, 'Expected #000000 black text/borders in rendered pixels');
});

test('Golden file: 5 rows and 15 rows fit on 1 A4 page; 45+ rows trigger explicit overflow warning', async () => {
  const fiveRows = await renderQuotationPdf({ data: buildRentalData(5) });
  assert.equal(fiveRows.inspection.pageCount, 1);
  assert.equal(fiveRows.overflowWarning, null);

  const fifteenRows = await renderQuotationPdf({ data: buildRentalData(15) });
  assert.equal(fifteenRows.inspection.pageCount, 1);
  assert.equal(fifteenRows.overflowWarning, null);
  assert.ok(fifteenRows.appliedSteps.length >= 1, 'Expected Smart Fit adjustments for 15 rows');

  const overflowRows = await renderQuotationPdf({ data: buildRentalData(45) });
  assert.ok(overflowRows.inspection.pageCount >= 2);
  assert.equal(overflowRows.fittedSinglePage, false);
  assert.equal(overflowRows.overflowWarning?.code, 'OVERFLOW_WARNING');
  assert.ok((overflowRows.overflowWarning?.suggestions.length ?? 0) >= 2);
});

test('Golden file: bundled Carlito, Liberation Sans, and Noto Sans Arabic embed without fallback', async () => {
  const res = await renderQuotationPdf({
    data: buildRentalData(11, true),
    cssVariableOverrides: {
      '--font-body': 'Carlito, "Noto Sans Arabic", sans-serif',
      '--font-strong': '"Liberation Sans", "Noto Sans Arabic", sans-serif',
    },
  });

  assert.equal(res.inspection.pageCount, 1);
  const joined = res.inspection.embeddedFonts.join(',');
  assert.match(joined, /Carlito/i);
  assert.match(joined, /LiberationSans-Bold/i);
  assert.match(joined, /NotoSansArabic/i);
});

test('POST & GET /api/quotations/:id/pdf persist PDF, lock draft, verify checksum, and log audit events', async () => {
  const userId = new mongoose.Types.ObjectId();
  const quotationId = new mongoose.Types.ObjectId();
  const storedObjects = new Map<string, Buffer>();
  const auditActions: string[] = [];

  // Mock Mongoose DB storage via GridFSBucket prototype or intercept storage by overriding mongoose connection db?
  // Even cleaner: stub getGridFS methods via mongoose.connection.db using an in-memory GridFS mock?
  // Better: test with mongoose.mongo.GridFSBucket mocked at prototype level!
  const fakeQuotation: Record<string, unknown> & {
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
    proposalDate: new Date('2026-12-15T00:00:00Z'),
    titleBanner: 'Rental Proposal | Staff Accommodation',
    subject: 'Rental Proposal | Jebel Ali',
    client: { name: 'BK Gulf LLC', attention: 'Mr. Nelson' },
    property: { location: 'Jebel Ali, Dubai' },
    table2Headers: ['Feature', 'Details'],
    features: buildRentalData(5).features,
    paragraphs: buildRentalData(5).paragraphs,
    senders: buildRentalData(5).senders,
    layout: buildRentalData(5).layout,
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

  mock.method(QuotationModel, 'findById', (id: string) => {
    const leanFn = async () => (id === quotationId.toString() ? fakeQuotation.toObject() : null);
    const result = Promise.resolve(id === quotationId.toString() ? fakeQuotation : null) as Promise<unknown> & {
      lean: () => Promise<unknown>;
    };
    result.lean = leanFn;
    return result as never;
  });

  mock.method(AuditLogModel, 'create', async (entry: { action: string }) => {
    auditActions.push(entry.action);
    return entry as never;
  });

  // Mock GridFSStorageProvider prototype methods for in-memory verification
  const { GridFSStorageProvider } = await import('../src/services/storage/gridfsStorage.js');
  mock.method(
    GridFSStorageProvider.prototype,
    'putObject',
    async (params: { keyHint: string; buffer: Buffer; contentType: string }) => {
      const key = `gridfs://${params.keyHint}`;
      storedObjects.set(key, params.buffer);
      return {
        provider: 'gridfs' as const,
        storageKey: key,
        checksumSha256: sha256Hex(params.buffer),
        sizeBytes: params.buffer.byteLength,
        contentType: params.contentType,
      };
    },
  );
  mock.method(GridFSStorageProvider.prototype, 'getObjectBuffer', async (key: string) => {
    const buf = storedObjects.get(key);
    assert.ok(buf, `Missing object for key ${key}`);
    return buf;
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

    // Generate PDF
    const genRes = await fetch(`${baseUrl}/api/quotations/${quotationId.toString()}/pdf`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(genRes.status, 200);
    const genBody = (await genRes.json()) as {
      quotation: { status: string; pdf: { storageKey: string; pageCount: number } };
      pdf: { filename: string; pageCount: number; isA4Portrait: boolean };
    };
    assert.equal(genBody.quotation.status, 'generated');
    assert.equal(genBody.pdf.filename, 'PA-2026-12-201-Rev00.pdf');
    assert.equal(genBody.pdf.pageCount, 1);
    assert.equal(genBody.pdf.isA4Portrait, true);

    // Download PDF
    const dlRes = await fetch(`${baseUrl}/api/quotations/${quotationId.toString()}/pdf`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(dlRes.status, 200);
    assert.equal(dlRes.headers.get('content-type'), 'application/pdf');
    assert.match(dlRes.headers.get('content-disposition') ?? '', /PA-2026-12-201-Rev00\.pdf/);
    const dlBuf = Buffer.from(await dlRes.arrayBuffer());
    assert.equal(dlBuf.subarray(0, 5).toString('ascii'), '%PDF-');

    assert.deepEqual(auditActions, ['pdf.generated', 'pdf.downloaded']);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
    mock.restoreAll();
  }
});
