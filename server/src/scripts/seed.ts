import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { BRAND_TOKEN_VERSION } from '@phoenix/document-template/tokens';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { ASSETS_DIR, env } from '../config/env.js';
import { logger } from '../config/logger.js';
import {
  CompanySettingsModel,
  DocumentAssetModel,
  QuotationTemplateModel,
  ReferenceCounterModel,
  SenderProfileModel,
  UserModel,
} from '../models/index.js';
import { getStorageProvider, sha256Hex } from '../services/storage/index.js';

const INITIAL_SENDERS = [
  { name: 'Joseph Leo', mobile: '+971 56 338 8311', title: '' },
  { name: 'Nowshad Ahamed', mobile: '+971 50 651 2164', title: '' },
  { name: 'Midhun Francis', mobile: '+971 52 209 2669', title: '' },
  { name: 'Biju Lawrence', mobile: '+971 55 529 9705', title: '' },
];

const RENTAL_DEFAULT_FEATURES = [
  { label: 'Property Type', value: 'G+4 Building', order: 1, isVisible: true },
  { label: 'MOHRE Registration', value: '', order: 2, isVisible: false },
  { label: 'Total Rooms', value: '309 Rooms', order: 3, isVisible: true },
  { label: 'Total Capacity', value: '1,860 Persons', order: 4, isVisible: true },
  { label: 'Washroom Facilities', value: "40 WC's , 40 Showers In Each Floor", order: 5, isVisible: true },
  { label: 'Kitchen & Dining', value: 'Ground Floor', order: 6, isVisible: true },
  { label: 'Air Conditioning', value: 'Split A/C units provided in all rooms', order: 7, isVisible: true },
  { label: 'Rent', value: 'AED 1,100 per Head (All Inclusive)', order: 8, isVisible: true },
  { label: 'Total Annual Rent', value: 'AED 24,552,000/-', order: 9, isVisible: true },
  { label: 'Payment', value: '4 Cheque', order: 10, isVisible: true },
  { label: 'Ejari Fee', value: '', order: 11, isVisible: false },
  { label: 'Security Deposit', value: '5% of the Annual Contract Value (Refundable)', order: 12, isVisible: true },
  { label: 'Agency Commission', value: '5% of the Annual Contract Value + VAT', order: 13, isVisible: true },
];

const SALE_DEFAULT_FEATURES = [
  { label: 'Property Type', value: 'G+4 Labor Accommodation / Staff Camp', order: 1, isVisible: true },
  { label: 'Location', value: 'Jebel Ali Freehold Area, Dubai, UAE', order: 2, isVisible: true },
  { label: 'Plot Number', value: '', order: 3, isVisible: true },
  { label: 'Tenure', value: 'Freehold', order: 4, isVisible: true },
  { label: 'Building Structure', value: 'Ground + 4 Floors (G+4)', order: 5, isVisible: true },
  { label: 'Building Age', value: '', order: 6, isVisible: true },
  { label: 'Total Plot Area', value: '', order: 7, isVisible: true },
  { label: 'Total Built-Up Area (BUA)', value: '', order: 8, isVisible: true },
  { label: 'Total Room Count', value: '', order: 9, isVisible: true },
  { label: 'Approved Occupancy', value: '', order: 10, isVisible: true },
  { label: 'Vertical Transportation', value: '', order: 11, isVisible: true },
  { label: 'Asking Sale Price', value: '', order: 12, isVisible: true },
  { label: 'Agency Fee', value: '2% of Total Sale Price + 5% VAT', order: 13, isVisible: true },
];

async function seedAssetIfPresent(params: {
  assetType: 'letterhead' | 'seal';
  filename: string;
  mimeType: string;
  widthPx: number;
  heightPx: number;
  adminId: unknown;
}) {
  const filePath = path.join(ASSETS_DIR, params.filename);
  if (!fs.existsSync(filePath)) {
    logger.warn({ filePath }, 'Reference asset not found on disk; skipping seed upload');
    return;
  }

  const buffer = fs.readFileSync(filePath);
  const checksum = sha256Hex(buffer);

  const existing = await DocumentAssetModel.findOne({
    assetType: params.assetType,
    checksumSha256: checksum,
    isActive: true,
  }).lean();

  if (existing) {
    logger.info({ assetType: params.assetType, version: existing.version }, 'Asset already seeded');
    return;
  }

  const storage = getStorageProvider();
  const stored = await storage.putObject({
    keyHint: `brand-assets/${params.assetType}/v1-${params.filename}`,
    buffer,
    contentType: params.mimeType,
    metadata: { assetType: params.assetType },
  });

  await DocumentAssetModel.updateMany(
    { assetType: params.assetType, isActive: true },
    { $set: { isActive: false } },
  );

  const latest = await DocumentAssetModel.findOne({ assetType: params.assetType })
    .sort({ version: -1 })
    .lean();

  await DocumentAssetModel.create({
    assetType: params.assetType,
    filename: params.filename,
    storageProvider: stored.provider,
    storageKey: stored.storageKey,
    version: (latest?.version ?? 0) + 1,
    checksumSha256: stored.checksumSha256,
    mimeType: params.mimeType,
    sizeBytes: stored.sizeBytes,
    widthPx: params.widthPx,
    heightPx: params.heightPx,
    aspectRatio: Number((params.widthPx / params.heightPx).toFixed(4)),
    isActive: true,
    uploadedBy: params.adminId,
  });

  logger.info({ assetType: params.assetType, provider: stored.provider }, 'Seeded persistent brand asset');
}

async function runSeed() {
  await connectDatabase();

  // 1. Seed default Admin
  const existingAdmin = await UserModel.findOne({ email: env.SEED_ADMIN_EMAIL.toLowerCase() });
  let adminUser = existingAdmin;
  if (!adminUser) {
    const passwordHash = await bcrypt.hash(env.SEED_ADMIN_PASSWORD, 12);
    adminUser = await UserModel.create({
      email: env.SEED_ADMIN_EMAIL.toLowerCase(),
      passwordHash,
      name: env.SEED_ADMIN_NAME,
      role: 'admin',
      isActive: true,
    });
    logger.info({ email: adminUser.email }, 'Created initial Admin account');
  }

  // 2. Seed initial Sender Profiles
  for (const sender of INITIAL_SENDERS) {
    await SenderProfileModel.updateOne(
      { name: sender.name, mobile: sender.mobile },
      { $setOnInsert: { ...sender, isActive: true } },
      { upsert: true },
    );
  }

  // 3. Seed singleton CompanySettings
  await CompanySettingsModel.updateOne(
    { singletonKey: 'default' },
    {
      $setOnInsert: {
        singletonKey: 'default',
        version: 1,
        defaultVatRate: env.DEFAULT_VAT_RATE,
        legacySequenceOffsets: { 'PA-2026-12': env.DEFAULT_DEC2026_SEQUENCE_OFFSET },
      },
    },
    { upsert: true },
  );

  // 4. Seed ReferenceCounter starting offset for Dec 2026 (200 -> first allocated is PA-2026-12-201)
  await ReferenceCounterModel.updateOne(
    { _id: 'PA-2026-12' },
    { $setOnInsert: { seq: env.DEFAULT_DEC2026_SEQUENCE_OFFSET } },
    { upsert: true },
  );

  // 5. Seed Rental & Sale starter templates
  await QuotationTemplateModel.updateOne(
    { type: 'rental', version: 1 },
    {
      $setOnInsert: {
        type: 'rental',
        name: 'Default Rental Proposal (PA-198 Baseline)',
        version: 1,
        brandTokenVersion: BRAND_TOKEN_VERSION,
        defaultTitleBannerPrefix: 'Rental Proposal | Staff Accommodation',
        defaultSubjectPrefix: 'Rental Proposal | Staff Accommodation',
        table2Title: '',
        table2Headers: ['Feature', 'Details'],
        defaultFeatures: RENTAL_DEFAULT_FEATURES,
        defaultParagraphs: {
          utilities:
            'Utilities & Services: DEWA (Electricity & Water), Cooking Gas, General Maintenance, Cleaning & AMCs — all borne by the landlord.',
          availabilityLine: 'Availability is subject to prior lease confirmation.',
          closing:
            'We look forward to the opportunity of assisting you with your accommodation requirements and arranging a site inspection at your convenience.',
          amenitiesTitle: '',
          amenitySubsections: [],
        },
        defaultLayout: {
          paperSize: 'A4',
          orientation: 'portrait',
          smartFit: true,
          layoutMode: 'standard',
          fontScale: 1.0,
        },
        isActive: true,
      },
    },
    { upsert: true },
  );

  await QuotationTemplateModel.updateOne(
    { type: 'sale', version: 1 },
    {
      $setOnInsert: {
        type: 'sale',
        name: 'Default Sale Proposal (PA-149 Baseline)',
        version: 1,
        brandTokenVersion: BRAND_TOKEN_VERSION,
        defaultTitleBannerPrefix: 'SALE PROPOSAL',
        defaultSubjectPrefix: 'Staff Accommodation | G+4 Building',
        table2Title: 'Property Overview & Specifications',
        table2Headers: ['Parameter', 'Property Details'],
        defaultFeatures: SALE_DEFAULT_FEATURES,
        defaultParagraphs: {
          utilities: '',
          availabilityLine: '',
          closing:
            'For further technical details, or to arrange a physical inspection of the property, please don’t hesitate to reach out.',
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
        },
        defaultLayout: {
          paperSize: 'A4',
          orientation: 'portrait',
          smartFit: true,
          layoutMode: 'standard',
          fontScale: 1.0,
        },
        isActive: true,
      },
    },
    { upsert: true },
  );

  // 6. Seed reference visual assets into persistent GridFS / object storage
  await seedAssetIfPresent({
    assetType: 'letterhead',
    filename: 'Elegant Navy and Gold Corporate Letterhead (1).png',
    mimeType: 'image/png',
    widthPx: 1055,
    heightPx: 1491,
    adminId: adminUser._id,
  });

  await seedAssetIfPresent({
    assetType: 'seal',
    filename: 'Picture1.jpg',
    mimeType: 'image/jpeg',
    widthPx: 171,
    heightPx: 118,
    adminId: adminUser._id,
  });

  logger.info('Seed completed successfully');
  await disconnectDatabase();
}

runSeed().catch(async (err) => {
  logger.error({ err }, 'Seed failed');
  await disconnectDatabase();
  process.exit(1);
});
