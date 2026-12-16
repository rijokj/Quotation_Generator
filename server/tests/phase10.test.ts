import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test, { after, mock } from 'node:test';
import express from 'express';
import mongoose from 'mongoose';
import { getStarterPresetForType, type QuotationDocumentData } from '@phoenix/document-template';
import { renderQuotationHtml } from '@phoenix/document-template/server';
import { createApp } from '../src/app.js';
import { ASSETS_DIR, FONTS_DIR, REPO_ROOT } from '../src/config/env.js';
import { signAccessToken } from '../src/controllers/authController.js';
import { createRateLimiter } from '../src/middleware/rateLimit.js';
import { sanitizeNoSqlInput } from '../src/middleware/sanitizeInput.js';
import { AuditLogModel, UserModel } from '../src/models/index.js';
import { pdfRenderQueue } from '../src/services/pdf/browserQueue.js';
import { renderQuotationPdf } from '../src/services/pdf/smartFitEngine.js';

function fileDataUri(filename: string, mime: string): string | undefined {
  const full = path.join(ASSETS_DIR, filename);
  if (!fs.existsSync(full)) return undefined;
  return `data:${mime};base64,${fs.readFileSync(full).toString('base64')}`;
}

after(async () => {
  await pdfRenderQueue.closeBrowser();
});

test('sanitizeNoSqlInput strips $ operators and dotted keys recursively', () => {
  const app = express();
  app.use(express.json());
  app.use(sanitizeNoSqlInput);
  app.post('/echo', (req, res) => {
    res.json({ body: req.body, query: req.query });
  });

  const server = http.createServer(app);
  return new Promise<void>((resolve, reject) => {
    server.listen(0, '127.0.0.1', async () => {
      try {
        const addr = server.address();
        assert.ok(addr && typeof addr === 'object');
        const res = await fetch(`http://127.0.0.1:${addr.port}/echo?safe=1&$where=evil`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'user@pa.ae',
            $ne: null,
            nested: { 'client.name': 'spoof', ok: true },
          }),
        });
        const data = (await res.json()) as {
          body: Record<string, unknown>;
          query: Record<string, unknown>;
        };
        assert.equal(data.body.email, 'user@pa.ae');
        assert.equal('$ne' in data.body, false);
        assert.equal('client.name' in (data.body.nested as Record<string, unknown>), false);
        assert.equal((data.body.nested as Record<string, unknown>).ok, true);
        assert.equal('$where' in data.query, false);
        resolve();
      } catch (e) {
        reject(e);
      } finally {
        server.close();
      }
    });
  });
});

test('createRateLimiter returns 429 RATE_LIMITED when window budget is exceeded', async () => {
  const app = express();
  app.get('/limited', createRateLimiter({ windowMs: 60000, maxRequests: 2 }), (_req, res) => {
    res.json({ ok: true });
  });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const url = `http://127.0.0.1:${addr.port}/limited`;
    assert.equal((await fetch(url)).status, 200);
    assert.equal((await fetch(url)).status, 200);
    const blocked = await fetch(url);
    assert.equal(blocked.status, 429);
    assert.ok(blocked.headers.get('retry-after'));
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
});

test('GET /api/audit-logs enforces Admin RBAC and returns paginated logs', async () => {
  const adminId = new mongoose.Types.ObjectId();
  const empId = new mongoose.Types.ObjectId();

  mock.method(UserModel, 'findById', (id: string) => ({
    select: () => ({
      lean: async () =>
        id === adminId.toString()
          ? { _id: adminId, email: 'admin@pa.ae', name: 'Admin', role: 'admin', isActive: true }
          : { _id: empId, email: 'emp@pa.ae', name: 'Emp', role: 'employee', isActive: true },
    }),
  })) as never;

  mock.method(AuditLogModel, 'find', () => ({
    sort: () => ({
      skip: () => ({
        limit: () => ({
          lean: async () => [
            {
              _id: new mongoose.Types.ObjectId(),
              actorEmail: 'admin@pa.ae',
              action: 'pdf.generated',
              entityType: 'pdf',
              entityId: '123',
              createdAt: new Date(),
            },
          ],
        }),
      }),
    }),
  })) as never;

  mock.method(AuditLogModel, 'countDocuments', async () => 1);

  const adminToken = signAccessToken({ id: adminId.toString(), email: 'admin@pa.ae', role: 'admin' });
  const empToken = signAccessToken({ id: empId.toString(), email: 'emp@pa.ae', role: 'employee' });

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const empRes = await fetch(`${baseUrl}/api/audit-logs`, {
      headers: { Authorization: `Bearer ${empToken}` },
    });
    assert.equal(empRes.status, 403);

    const adminRes = await fetch(`${baseUrl}/api/audit-logs?action=pdf`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminRes.status, 200);
    const body = (await adminRes.json()) as {
      logs: Array<{ action: string }>;
      pagination: { total: number };
    };
    assert.equal(body.pagination.total, 1);
    assert.equal(body.logs[0].action, 'pdf.generated');
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
    mock.restoreAll();
  }
});

test('Acceptance Scenarios 5-7, 12, and 13: long wrapping text, Sale 1-page without blank page 2, and seal aspect ratio', async () => {
  const salePreset = getStarterPresetForType('sale');
  const saleData: QuotationDocumentData = {
    referenceNumber: 'PA-2026-11-149',
    revision: 0,
    type: 'sale',
    titleBanner: 'SALE PROPOSAL | 232 ROOMS STAFF ACCOMMODATION | JEBEL ALI',
    dateFormatted: 'November 24, 2026',
    client: {
      name: 'Sanmarco International Real Estate & Workforce Housing Investments LLC (Dubai Branch)',
      attention: 'Executive Acquisition Committee',
    },
    property: { location: 'Jebel Ali Freehold Area, Dubai, United Arab Emirates' },
    subject: '232 Rooms Staff Accommodation | G+4 Building | Jebel Ali, DUBAI, UAE.',
    table2Title: salePreset.table2Title,
    table2Headers: salePreset.table2Headers,
    features: salePreset.features.map((r, i) =>
      i === 0
        ? {
            ...r,
            value:
              'G+4 Labor Accommodation / Staff Camp with dedicated supervisor suites, full fire-safety certification, and compliant ground-floor amenities.',
          }
        : r,
    ),
    paragraphs: {
      ...salePreset.paragraphs,
      closing:
        'Located in Jebel Ali Freehold Area, it comes fully MOHRE-approved for 1,150 occupants and features complete turnkey ground-floor amenities—including dining, prayer, and medical facilities—for immediate, compliant workforce housing. For further technical details or to arrange a physical inspection, please reach out.',
    },
    senders: [{ name: 'Nowshad Ahamed', mobile: '+971 50 651 2164' }],
    layout: {
      paperSize: 'A4',
      orientation: 'portrait',
      smartFit: true,
      layoutMode: 'compact',
      fontScale: 1,
    },
    assets: {
      letterheadSrc: fileDataUri('Elegant Navy and Gold Corporate Letterhead (1).png', 'image/png'),
      sealSrc: fileDataUri('Picture1.jpg', 'image/jpeg'),
      sealAspectRatio: 1.4492,
    },
  };

  const html = renderQuotationHtml({ data: saleData, fontsDir: FONTS_DIR });
  assert.ok(html.includes('aspect-ratio:1.4492') || html.includes('aspect-ratio: 1.4492'));
  assert.ok(html.includes('object-fit:contain') || html.includes('object-fit: contain'));

  const res = await renderQuotationPdf({ data: saleData });
  assert.equal(res.inspection.pageCount, 1);
  assert.equal(res.inspection.isA4Portrait, true);
  assert.equal(res.overflowWarning, null);
});

test('Deployment artifacts: Dockerfile enforces fc-list fonts, and Render/Vercel/Netlify configs exist', () => {
  const dockerfile = fs.readFileSync(path.join(REPO_ROOT, 'Dockerfile'), 'utf8');
  assert.match(dockerfile, /fc-list.*Carlito/i);
  assert.match(dockerfile, /fc-list.*Liberation Sans/i);
  assert.match(dockerfile, /fc-list.*Noto Sans Arabic/i);
  assert.match(dockerfile, /verifyBundledFontsExist/);
  assert.match(dockerfile, /USER node/);

  const renderYaml = fs.readFileSync(path.join(REPO_ROOT, 'render.yaml'), 'utf8');
  assert.match(renderYaml, /healthCheckPath:\s*\/api\/health/);

  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'client', 'vercel.json')), true);
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'client', 'netlify.toml')), true);
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'docs', 'OPERATIONS.md')), true);
});
