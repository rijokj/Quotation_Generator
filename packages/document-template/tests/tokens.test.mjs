import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BRAND_COLORS,
  BRAND_FONTS,
  BUNDLED_FONT_MANIFEST,
  renderQuotationHtml,
  verifyBundledFontsExist,
} from '../dist/server.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');
const fontsDir = path.join(repoRoot, 'assets', 'fonts');
const tokensCssPath = path.resolve(__dirname, '../src/tokens.css');

test('tokens.css mirrors TypeScript brand colour and font tokens', () => {
  const css = fs.readFileSync(tokensCssPath, 'utf8');
  assert.match(css, new RegExp(`--color-navy:\\s*${BRAND_COLORS.navy}`, 'i'));
  assert.match(css, new RegExp(`--color-label:\\s*${BRAND_COLORS.label}`, 'i'));
  assert.match(css, new RegExp(`--color-white:\\s*${BRAND_COLORS.white}`, 'i'));
  assert.match(css, new RegExp(`--color-black:\\s*${BRAND_COLORS.black}`, 'i'));
  assert.ok(css.includes(`--font-body: ${BRAND_FONTS.body};`));
  assert.ok(css.includes(`--font-strong: ${BRAND_FONTS.strong};`));
  assert.ok(css.includes('print-color-adjust: exact'));
});

test('all bundled font files in manifest exist in assets/fonts', () => {
  const result = verifyBundledFontsExist(fontsDir);
  assert.equal(
    result.allPresent,
    true,
    `Missing font files: ${result.missingFiles.join(', ')}`,
  );
  assert.ok(BUNDLED_FONT_MANIFEST.length >= 8);
});

test('renderQuotationHtml escapes user strings and outputs A4 token markup', () => {
  const html = renderQuotationHtml({
    fontsDir,
    data: {
      referenceNumber: 'PA-2026-12-201',
      revision: 0,
      type: 'rental',
      titleBanner: 'Rental Proposal | Staff Accommodation | 309 Rooms',
      dateFormatted: 'December 15, 2026',
      client: { name: 'ABC <script>alert(1)</script> LLC', attention: 'Mr. Ahmed' },
      property: { location: 'DIP 2, Dubai, UAE' },
      subject: 'Rental Proposal | Staff Accommodation',
      table2Headers: ['Feature', 'Details'],
      features: [{ label: 'Property Type', value: 'G+4 Building', order: 1, isVisible: true }],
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
      assets: {},
    },
  });

  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('PA-2026-12-201'));
  assert.ok(html.includes('var(--color-navy)'));
  assert.ok(html.includes('Noto Sans Arabic'));
});
