import assert from 'node:assert/strict';
import http from 'node:http';
import test, { mock } from 'node:test';
import mongoose from 'mongoose';
import { renderQuotationHtml } from '@phoenix/document-template/server';
import { createApp } from '../src/app.js';
import { FONTS_DIR } from '../src/config/env.js';
import { signAccessToken } from '../src/controllers/authController.js';
import { UserModel } from '../src/models/index.js';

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

test('GET /api/assets/active/:assetType enforces authentication and serves active assets', async () => {
  const userId = new mongoose.Types.ObjectId();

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

  const token = signAccessToken({
    id: userId.toString(),
    email: 'emp@phoenixaura.ae',
    role: 'employee',
  });

  try {
    await withServer(async (baseUrl) => {
      const unauth = await fetch(`${baseUrl}/api/assets/active/letterhead`);
      assert.equal(unauth.status, 401);

      const letterhead = await fetch(`${baseUrl}/api/assets/active/letterhead`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(letterhead.status, 200);
      assert.equal(letterhead.headers.get('content-type'), 'image/png');
      const lhBuf = Buffer.from(await letterhead.arrayBuffer());
      assert.ok(lhBuf.byteLength > 100000);

      const seal = await fetch(`${baseUrl}/api/assets/active/seal`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(seal.status, 200);
      assert.equal(seal.headers.get('content-type'), 'image/jpeg');

      const badType = await fetch(`${baseUrl}/api/assets/active/unknown`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(badType.status, 400);
    });
  } finally {
    mock.restoreAll();
  }
});

test('renderQuotationHtml renders bundled font-faces, compact layout class, Arabic bidi, and seal ratio', () => {
  const html = renderQuotationHtml({
    fontsDir: FONTS_DIR,
    data: {
      referenceNumber: 'PA-2026-12-201',
      revision: 1,
      type: 'sale',
      titleBanner: 'SALE PROPOSAL | 232 ROOMS',
      dateFormatted: 'December 15, 2026',
      client: { name: 'شركة الخليج للمقاولات', attention: 'Mr. Ahmed' },
      property: { location: 'Jebel Ali Freehold Area' },
      subject: 'Sale Proposal | 232 Rooms',
      table2Title: 'Property Overview & Specifications',
      table2Headers: ['Parameter', 'Property Details'],
      features: [{ label: 'Tenure', value: 'Freehold', order: 1, isVisible: true }],
      paragraphs: {
        utilities: '',
        amenitiesTitle: 'Layout & Amenities',
        amenitySubsections: [{ heading: 'Ground Floor:', items: ['Prayer Room'] }],
        closing: 'Please reach out for an inspection.',
      },
      senders: [
        { name: 'Nowshad Ahmed', mobile: '+971 50 651 2164' },
        { name: 'Biju Lawrence', mobile: '+971 55 529 9705' },
      ],
      layout: {
        paperSize: 'A4',
        orientation: 'portrait',
        smartFit: true,
        layoutMode: 'compact',
        fontScale: 0.94,
      },
      assets: {
        sealSrc: 'data:image/jpeg;base64,ZmFrZQ==',
        sealAspectRatio: 1.4492,
      },
    },
  });

  assert.ok(html.includes('pa-layout-compact'));
  assert.ok(html.includes('font-family: "Carlito"'));
  assert.ok(html.includes('font-family: "Liberation Sans"'));
  assert.ok(html.includes('font-family: "Noto Sans Arabic"'));
  assert.ok(html.includes('print-color-adjust:exact') || html.includes('print-color-adjust: exact'));
  assert.ok(html.includes('dir="auto"'));
  assert.ok(html.includes('aspect-ratio:1.4492') || html.includes('aspect-ratio: 1.4492'));
  assert.ok(html.includes('PA-2026-12-201 (Rev. 01)'));
});
