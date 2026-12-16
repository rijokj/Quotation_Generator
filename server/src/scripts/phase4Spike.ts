import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer';
import type { QuotationDocumentData } from '@phoenix/document-template';
import { renderQuotationHtml } from '@phoenix/document-template/server';
import { ASSETS_DIR, FONTS_DIR, env } from '../config/env.js';

function fileToDataUri(filePath: string, mimeType: string): string | undefined {
  if (!fs.existsSync(filePath)) return undefined;
  const b64 = fs.readFileSync(filePath).toString('base64');
  return `data:${mimeType};base64,${b64}`;
}

function findLocalBrowserExecutable(): string | undefined {
  if (env.PUPPETEER_EXECUTABLE_PATH && fs.existsSync(env.PUPPETEER_EXECUTABLE_PATH)) {
    return env.PUPPETEER_EXECUTABLE_PATH;
  }
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function countPdfPagesHeuristic(pdfBuffer: Buffer): number {
  const str = pdfBuffer.toString('latin1');
  const matches = str.match(/\/Type\s*\/Page\b(?!s)/g);
  return matches ? matches.length : 0;
}

async function runSpike() {
  const outDir = process.env.SPIKE_OUT_DIR || path.resolve(process.cwd(), '../tmp-spike');
  fs.mkdirSync(outDir, { recursive: true });

  const letterheadSrc = fileToDataUri(
    path.join(ASSETS_DIR, 'Elegant Navy and Gold Corporate Letterhead (1).png'),
    'image/png',
  );
  const sealSrc = fileToDataUri(path.join(ASSETS_DIR, 'Picture1.jpg'), 'image/jpeg');

  const rentalData: QuotationDocumentData = {
    referenceNumber: 'PA-2026-12-198',
    revision: 0,
    type: 'rental',
    titleBanner: 'Rental Proposal | Staff Accommodation | 309 Rooms',
    dateFormatted: 'December 09, 2026',
    client: {
      name: 'BK Gulf LLC',
      attention: 'Mr. Nelson Das /\nMr. Jeremiah John',
    },
    property: { location: 'Jebel Ali, Dubai, UAE' },
    subject: 'Rental Proposal | Staff Accommodation 309 Rooms | Jebel Ali, Dubai',
    table2Headers: ['Feature', 'Details'],
    features: [
      { label: 'Property Type', value: 'G+4 Building', order: 1, isVisible: true },
      { label: 'Total Rooms', value: '309 Rooms', order: 2, isVisible: true },
      { label: 'Total Capacity', value: '1,860 Persons', order: 3, isVisible: true },
      {
        label: 'Washroom Facilities',
        value: "40 WC's , 40 Showers In Each Floor",
        order: 4,
        isVisible: true,
      },
      { label: 'Kitchen & Dining', value: 'Ground Floor', order: 5, isVisible: true },
      {
        label: 'Air Conditioning',
        value: 'Split A/C units provided in all rooms',
        order: 6,
        isVisible: true,
      },
      { label: 'Rent', value: 'AED 1,100 per Head (All Inclusive)', order: 7, isVisible: true },
      { label: 'Total Annual Rent', value: 'AED 24,552,000/-', order: 8, isVisible: true },
      { label: 'Payment', value: '4 Cheque', order: 9, isVisible: true },
      {
        label: 'Security Deposit',
        value: '5% of the Annual Contract Value\n(Refundable)',
        order: 10,
        isVisible: true,
      },
      {
        label: 'Agency Commission',
        value: '5% of the Annual Contract Value + VAT',
        order: 11,
        isVisible: true,
      },
    ],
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
    assets: { letterheadSrc, sealSrc, sealAspectRatio: 1.4492 },
  };

  const saleData: QuotationDocumentData = {
    referenceNumber: 'PA-2026-11-149',
    revision: 0,
    type: 'sale',
    titleBanner: 'SALE PROPOSAL | 232 ROOMS STAFF ACCOMMODATION | JEBEL ALI',
    dateFormatted: 'November 24, 2026',
    client: { name: 'SANMARCO REALESTATE', attention: 'SANMARCO REALESTATE' },
    property: { location: 'Jebel Ali Freehold Area, Dubai, UAE' },
    subject: '232 Rooms Staff Accommodation | G+4 Building | Jebel Ali, DUBAI, UAE.',
    table2Title: 'Property Overview & Specifications',
    table2Headers: ['Parameter', 'Property Details'],
    features: [
      {
        label: 'Property Type',
        value: 'G+4 Labor Accommodation / Staff Camp',
        order: 1,
        isVisible: true,
      },
      { label: 'Location', value: 'Jebel Ali Freehold Area, Dubai, UAE', order: 2, isVisible: true },
      { label: 'Plot Number', value: '599-2267', order: 3, isVisible: true },
      { label: 'Tenure', value: 'Freehold', order: 4, isVisible: true },
      { label: 'Building Structure', value: 'Ground + 4 Floors (G+4)', order: 5, isVisible: true },
      { label: 'Building Age', value: '8 Years', order: 6, isVisible: true },
      { label: 'Total Plot Area', value: '20,000 sq. ft.', order: 7, isVisible: true },
      { label: 'Total Built-Up Area (BUA)', value: '77,155 sq. ft.', order: 8, isVisible: true },
      {
        label: 'Total Room Count',
        value: '232 Rooms (includes 20 Supervisor Rooms)',
        order: 9,
        isVisible: true,
      },
      {
        label: 'Approved Occupancy',
        value: '1,150 Persons (MOHRE Approved)',
        order: 10,
        isVisible: true,
      },
      { label: 'Vertical Transportation', value: '2 Passenger Elevators', order: 11, isVisible: true },
      {
        label: 'Asking Sale Price',
        value: 'AED 50,000,000/- (Fifty Million Dirhams Only)',
        order: 12,
        isVisible: true,
      },
      {
        label: 'Agency Fee',
        value: '2% of Total Sale Price + 5% VAT',
        order: 13,
        isVisible: true,
      },
    ],
    paragraphs: {
      utilities: '',
      amenitiesTitle: 'Layout & Amenities',
      amenitySubsections: [
        {
          heading: 'Ground Floor Facilities:',
          items: [
            'Central Kitchen & Dining Area',
            'Prayer Room',
            'On-site First Aid / Medical Room',
            'Administrative & Facility Management Offices',
          ],
        },
        {
          heading: 'Upper Floors (1st – 4th Floor):',
          items: [
            'Fully layout-optimized labor accommodation rooms',
            'Dedicated supervisor suites with private/upgraded quarters',
            'Communal washroom and shower facilities per floor',
          ],
        },
      ],
      closing:
        'Located in Jebel Ali Freehold Area, it comes fully MOHRE-approved for 1,150 occupants and features complete turnkey ground-floor amenities—including dining, prayer, and medical facilities—for immediate, compliant workforce housing.\nFor further technical details, or to arrange a physical inspection of the property, please don’t hesitate to reach out.',
    },
    senders: [{ name: 'Nowshad Ahmed', mobile: '+971 50 651 2164' }],
    layout: {
      paperSize: 'A4',
      orientation: 'portrait',
      smartFit: true,
      layoutMode: 'compact',
      fontScale: 0.94,
    },
    assets: { letterheadSrc, sealSrc, sealAspectRatio: 1.4492 },
  };

  const arabicBidiData: QuotationDocumentData = {
    ...rentalData,
    referenceNumber: 'PA-2026-12-201',
    client: {
      name: 'شركة الخليج للمقاولات ذ.م.م / BK Gulf LLC',
      attention: 'السيد أحمد المنصوري',
    },
    property: {
      location: 'المنطقة الحرة جبل علي، دبي — Jebel Ali, Dubai',
    },
  };

  const executablePath = findLocalBrowserExecutable();
  const browser = await puppeteer.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const cases: Array<{
      name: string;
      data: QuotationDocumentData;
      cssOverrides?: Record<string, string>;
    }> = [
      { name: 'spike-rental-pa198', data: rentalData },
      { name: 'spike-sale-pa149', data: saleData },
      { name: 'spike-arabic-bidi', data: arabicBidiData },
      {
        name: 'spike-bundled-linux-emulation',
        data: arabicBidiData,
        cssOverrides: {
          '--font-body': 'Carlito, "Noto Sans Arabic", sans-serif',
          '--font-strong': '"Liberation Sans", "Noto Sans Arabic", sans-serif',
        },
      },
    ];

    for (const item of cases) {
      const page = await browser.newPage();
      const html = renderQuotationHtml({
        data: item.data,
        fontsDir: FONTS_DIR,
        cssVariableOverrides: item.cssOverrides,
      });
      await page.setContent(html, { waitUntil: 'load' });
      await page.emulateMediaType('print');

      const diagnostics = await page.evaluate(async () => {
        await Promise.all(Array.from(document.fonts).map((f) => f.load()));
        await document.fonts.ready;
        const root = document.querySelector('.pa-document-root') as HTMLElement | null;
        const th = document.querySelector('thead th') as HTMLElement | null;
        const labelTd = document.querySelector('tbody td') as HTMLElement | null;
        const thStyle = th ? getComputedStyle(th) : null;
        const labelStyle = labelTd ? getComputedStyle(labelTd) : null;

        return {
          carlitoLoaded: document.fonts.check('12pt Carlito'),
          liberationBoldLoaded: document.fonts.check('700 12pt "Liberation Sans"'),
          arabicLoaded: document.fonts.check('12pt "Noto Sans Arabic"'),
          scrollHeightPx: root?.scrollHeight ?? 0,
          navyBg: thStyle?.backgroundColor ?? '',
          labelBg: labelStyle?.backgroundColor ?? '',
          borderColor: labelStyle?.borderTopColor ?? '',
        };
      });

      const pdfBytes = await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: { top: 0, right: 0, bottom: 0, left: 0 },
      });
      const pdfBuf = Buffer.from(pdfBytes);
      const outPath = path.join(outDir, `${item.name}.pdf`);
      fs.writeFileSync(outPath, pdfBuf);

      const pageCount = countPdfPagesHeuristic(pdfBuf);
      console.log(
        JSON.stringify({
          case: item.name,
          outPath,
          pageCount,
          bytes: pdfBuf.byteLength,
          ...diagnostics,
        }),
      );
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

runSpike().catch((err) => {
  console.error('Phase 4.0 spike failed:', err);
  process.exit(1);
});
