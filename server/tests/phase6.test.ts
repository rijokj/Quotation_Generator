import assert from 'node:assert/strict';
import http from 'node:http';
import test, { mock } from 'node:test';
import mongoose from 'mongoose';
import {
  amountToAedWords,
  calculateFinancials,
  formatAed,
  syncFinancialsToFeatureRows,
} from '@phoenix/document-template';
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
import { adaptLegacyQuotationFinancials } from '../src/services/calculations/index.js';

test('amountToAedWords converts Dirhams and Fils accurately', () => {
  assert.equal(
    amountToAedWords(731430),
    'Seven Hundred Thirty-One Thousand Four Hundred Thirty Dirhams Only',
  );
  assert.equal(
    amountToAedWords(24552000),
    'Twenty-Four Million Five Hundred Fifty-Two Thousand Dirhams Only',
  );
  assert.equal(
    amountToAedWords('1250.50'),
    'One Thousand Two Hundred Fifty Dirhams and Fifty Fils Only',
  );
  assert.equal(amountToAedWords('1.01'), 'One Dirham and One Fil Only');
  assert.equal(amountToAedWords(0), 'Zero Dirhams Only');
  assert.equal(formatAed(731430), 'AED 731,430');
  assert.equal(formatAed('1250.5'), 'AED 1,250.50');
});

test('calculateFinancials handles configurable fee bases, custom contract duration, and decimal precision', () => {
  const result = calculateFinancials({
    type: 'rental',
    persons: 1860,
    monthlyRatePerPerson: '1100',
    contractMonths: 12,
    paymentCheques: 4,
    vatRatePercent: '5',
    fees: [
      {
        code: 'monthly_fee',
        label: 'Monthly Service Fee',
        basis: 'monthly_rent',
        ratePercent: '10',
        taxable: false,
      },
      {
        code: 'agency_commission',
        label: 'Agency Commission',
        basis: 'annual_rent',
        ratePercent: '5',
        taxable: true,
      },
      {
        code: 'ejari_fee',
        label: 'Ejari Fee',
        basis: 'fixed_amount',
        customBaseAmount: '220.25',
        taxable: false,
      },
      {
        code: 'custom_fee',
        label: 'Custom Base Fee',
        basis: 'custom_base',
        customBaseAmount: '333.33',
        ratePercent: '10',
        taxable: true,
        isOverridden: true,
        overrideAmount: '50.00',
      },
    ],
  });

  assert.equal(result.monthlyRent, '2046000.00');
  assert.equal(result.annualRent, '24552000.00');
  assert.equal(result.fees[0].computedAmount, '204600.00');
  assert.equal(result.fees[1].computedAmount, '1227600.00');
  assert.equal(result.fees[1].vatAmount, '61380.00');
  assert.equal(result.fees[2].computedAmount, '220.25');
  assert.equal(result.fees[3].computedAmount, '33.33');
  assert.equal(result.fees[3].isOverridden, true);
  assert.equal(result.fees[3].effectiveAmount, '50.00');
  assert.equal(result.fees[3].vatAmount, '2.50');
  assert.equal(result.vatTotal, '61382.50');

  const synced = syncFinancialsToFeatureRows('rental', [], result);
  assert.ok(synced.some((r) => r.label === 'Total Annual Rent' && r.value.includes('AED 24,552,000/-')));
  assert.ok(synced.some((r) => r.label === 'Custom Base Fee' && r.value.includes('[Manual Override]')));
});

test('adaptLegacyQuotationFinancials preserves pre-Phase-6 manual drafts safely', () => {
  const legacy = adaptLegacyQuotationFinancials({});
  assert.equal(legacy.schemaMode, 'legacy_manual');
  assert.equal(legacy.currency, 'AED');
});

test('POST /api/quotations recalculates Decimal128 financials authoritatively and audits manual overrides', async () => {
  const userId = new mongoose.Types.ObjectId();
  const auditActions: Array<{ action: string; metadata?: unknown }> = [];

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
        defaultVatRate: 5,
      }),
    }),
  })) as never;

  mock.method(QuotationTemplateModel, 'findOne', () => ({
    sort: () => ({
      select: () => ({ lean: async () => ({ version: 1 }) }),
    }),
  })) as never;

  mock.method(DocumentAssetModel, 'findOne', () => ({
    sort: () => ({
      select: () => ({ lean: async () => ({ version: 1 }) }),
    }),
  })) as never;

  mock.method(ReferenceCounterModel, 'updateOne', async () => ({ acknowledged: true }) as never);
  mock.method(ReferenceCounterModel, 'findOneAndUpdate', async () => ({
    _id: 'PA-2026-12',
    seq: 201,
  }) as never);

  mock.method(QuotationModel, 'create', async (doc: Record<string, unknown>) => ({
    ...doc,
    _id: new mongoose.Types.ObjectId(),
    version: 0,
    toObject() {
      return this;
    },
  })) as never;

  mock.method(AuditLogModel, 'create', async (entry: { action: string; metadata?: unknown }) => {
    auditActions.push({ action: entry.action, metadata: entry.metadata });
    return entry as never;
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

    // 1. Negative input rejected with 400
    const badRes = await fetch(`${baseUrl}/api/quotations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        type: 'sale',
        titleBanner: 'SALE PROPOSAL',
        subject: 'Sale',
        client: { name: 'Sanmarco', attention: '' },
        property: { location: 'Jebel Ali' },
        features: [{ label: 'Tenure', value: 'Freehold', isVisible: true }],
        senders: [{ name: 'Nowshad', mobile: '+971506512164' }],
        financials: {
          schemaMode: 'structured',
          salePrice: -100,
          fees: [],
        },
      }),
    });
    assert.equal(badRes.status, 400);

    // 2. Valid structured sale proposal with override logs financial.manual_override
    const okRes = await fetch(`${baseUrl}/api/quotations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        type: 'sale',
        titleBanner: 'SALE PROPOSAL',
        subject: 'Sale',
        client: { name: 'Sanmarco', attention: '' },
        property: { location: 'Jebel Ali' },
        features: [{ label: 'Asking Sale Price', value: 'AED 50,000,000/-', isVisible: true }],
        senders: [{ name: 'Nowshad', mobile: '+971506512164' }],
        financials: {
          schemaMode: 'structured',
          salePrice: '50000000',
          vatRatePercent: '5',
          fees: [
            {
              code: 'agency_commission',
              label: 'Agency Fee',
              basis: 'sale_price',
              ratePercent: '2',
              taxable: true,
              isOverridden: true,
              overrideAmount: '900000',
            },
          ],
        },
      }),
    });
    assert.equal(okRes.status, 201);
    const okBody = (await okRes.json()) as {
      quotation: {
        financials: {
          salePrice: string;
          vatTotal: string;
          amountInWords: string;
          fees: Array<{ computedAmount: string; effectiveAmount: string; isOverridden: boolean }>;
        };
      };
    };

    assert.equal(okBody.quotation.financials.salePrice, '50000000.00');
    assert.equal(okBody.quotation.financials.amountInWords, 'Fifty Million Dirhams Only');
    assert.equal(okBody.quotation.financials.fees[0].computedAmount, '1000000.00');
    assert.equal(okBody.quotation.financials.fees[0].effectiveAmount, '900000.00');
    assert.equal(okBody.quotation.financials.fees[0].isOverridden, true);
    assert.equal(okBody.quotation.financials.vatTotal, '45000.00');

    assert.deepEqual(
      auditActions.map((a) => a.action),
      ['quotation.created', 'financial.manual_override'],
    );
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
    mock.restoreAll();
  }
});
