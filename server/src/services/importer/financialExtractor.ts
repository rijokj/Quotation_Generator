import { Decimal } from 'decimal.js';
import {
  amountToAedWords,
  getDefaultFeesForProposal,
  type FinancialFeeInput,
  type ProposalType,
  type QuotationFeatureRow,
} from '@phoenix/document-template';
import { computeAuthoritativeFinancials, toDecimal128 } from '../calculations/index.js';

function parseFirstAmount(raw: string): Decimal | null {
  if (!raw) return null;
  const cleaned = raw.replace(/,/g, '');
  const match = cleaned.match(/\b(\d{2,}(?:\.\d{1,2})?)\b/);
  if (!match) return null;
  const d = new Decimal(match[1]);
  return d.isFinite() && d.isPositive() ? d : null;
}

function parseFirstInt(raw: string): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/,/g, '');
  const match = cleaned.match(/\b(\d+)\b/);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : null;
}

function parsePercent(raw: string): Decimal | null {
  const match = raw.match(/(\d+(?:\.\d+)?)\s*%/);
  if (!match) return null;
  const d = new Decimal(match[1]);
  return d.isFinite() && !d.isNegative() ? d : null;
}

function findFeatureByLabel(features: QuotationFeatureRow[], ...patterns: RegExp[]): QuotationFeatureRow | undefined {
  return features.find((f) => patterns.some((rx) => rx.test(f.label)));
}

function buildFeesFromFeatures(
  type: ProposalType,
  features: QuotationFeatureRow[],
): FinancialFeeInput[] {
  const defaults = getDefaultFeesForProposal(type);
  if (type === 'sale') {
    const agencyRow = findFeatureByLabel(features, /agency\s*(?:fee|commission)/i);
    if (agencyRow) {
      const pct = parsePercent(agencyRow.value);
      const taxable = /vat/i.test(agencyRow.value);
      return [
        {
          code: 'agency_commission',
          label: agencyRow.label || 'Agency Fee',
          basis: 'sale_price',
          ratePercent: pct ? pct.toString() : '2',
          taxable,
          isOverridden: false,
          overrideAmount: null,
        },
      ];
    }
    return defaults;
  }

  const depositRow = findFeatureByLabel(features, /security\s*deposit/i);
  const commissionRow = findFeatureByLabel(features, /agency\s*(?:commission|fee)/i);
  const ejariRow = findFeatureByLabel(features, /ejari/i);

  const ejariAmt = ejariRow ? parseFirstAmount(ejariRow.value) : null;
  const depositPct = depositRow ? parsePercent(depositRow.value) : null;
  const depositFixed = !depositPct && depositRow ? parseFirstAmount(depositRow.value) : null;
  const commPct = commissionRow ? parsePercent(commissionRow.value) : null;
  const commFixed = !commPct && commissionRow ? parseFirstAmount(commissionRow.value) : null;

  return [
    {
      code: 'ejari_fee',
      label: ejariRow?.label || 'Ejari Fee',
      basis: 'fixed_amount',
      customBaseAmount: ejariAmt ? ejariAmt.toFixed(2) : '0',
      ratePercent: null,
      taxable: Boolean(ejariRow && /vat/i.test(ejariRow.value)),
      isOverridden: false,
      overrideAmount: null,
    },
    depositFixed
      ? {
          code: 'security_deposit',
          label: 'Security Deposit',
          basis: 'fixed_amount',
          customBaseAmount: depositFixed.toFixed(2),
          ratePercent: null,
          taxable: false,
          isOverridden: false,
          overrideAmount: null,
        }
      : {
          code: 'security_deposit',
          label: 'Security Deposit',
          basis: 'annual_rent',
          ratePercent: depositPct ? depositPct.toString() : '5',
          taxable: false,
          isOverridden: false,
          overrideAmount: null,
        },
    commFixed
      ? {
          code: 'agency_commission',
          label: 'Agency Commission',
          basis: 'fixed_amount',
          customBaseAmount: commFixed.toFixed(2),
          ratePercent: null,
          taxable: commissionRow ? /vat/i.test(commissionRow.value) : true,
          isOverridden: false,
          overrideAmount: null,
        }
      : {
          code: 'agency_commission',
          label: 'Agency Commission',
          basis: 'annual_rent',
          ratePercent: commPct ? commPct.toString() : '5',
          taxable: commissionRow ? /vat/i.test(commissionRow.value) : true,
          isOverridden: false,
          overrideAmount: null,
        },
  ];
}

/**
 * Extracts structured AED financials from Table 2 rows of legacy Word/PDF proposals
 * so imported quotations retain searchable rent/price/fee totals in MongoDB.
 */
export function extractStructuredFinancialsFromFeatures(
  type: ProposalType,
  features: QuotationFeatureRow[],
  defaultVatRate: number = 5,
): Record<string, unknown> {
  const paymentRow = findFeatureByLabel(features, /\bpayment\b/i);
  const paymentCheques = paymentRow ? parseFirstInt(paymentRow.value) : null;
  const fees = buildFeesFromFeatures(type, features).map((f) => ({
    code: f.code,
    label: f.label,
    basis: f.basis,
    ratePercent: f.ratePercent ?? null,
    customBaseAmount: f.customBaseAmount ?? null,
    taxable: f.taxable,
    isOverridden: Boolean(f.isOverridden),
    overrideAmount: f.overrideAmount ?? null,
  }));

  if (type === 'sale') {
    const saleRow = findFeatureByLabel(features, /asking\s*sale\s*price|sale\s*price/i);
    const saleAmt = saleRow ? parseFirstAmount(saleRow.value) : null;
    if (!saleAmt) {
      return { schemaMode: 'legacy_manual', currency: 'AED' };
    }
    return computeAuthoritativeFinancials(
      'sale',
      {
        schemaMode: 'structured',
        currency: 'AED',
        persons: null,
        contractMonths: 12,
        paymentCheques,
        monthlyRatePerPerson: null,
        salePrice: saleAmt.toFixed(2),
        vatRatePercent: String(defaultVatRate),
        fees,
      },
      defaultVatRate,
    ).dbDoc;
  }

  // Rental extraction
  const roomsRow = findFeatureByLabel(features, /total\s*rooms?|room\s*count/i);
  const rooms = roomsRow ? parseFirstInt(roomsRow.value) : null;

  const totalCapRow = findFeatureByLabel(features, /total\s*capacity|approved\s*occupancy/i);
  const perRoomCapRow = findFeatureByLabel(features, /capacity\s*\/\s*room|persons?\s*per\s*room/i);
  let persons = totalCapRow ? parseFirstInt(totalCapRow.value) : null;
  if (!persons && rooms && perRoomCapRow) {
    const perRoom = parseFirstInt(perRoomCapRow.value);
    if (perRoom) persons = rooms * perRoom;
  }

  const annualRentRow = findFeatureByLabel(features, /total\s*annual\s*rent|annual\s*rent/i);
  const rentRow = findFeatureByLabel(features, /^(?:monthly\s*)?rent(?:\s*\/\s*room)?$/i, /\brent\b/i);

  const explicitAnnual = annualRentRow ? parseFirstAmount(annualRentRow.value) : null;
  const rentVal = rentRow ? parseFirstAmount(rentRow.value) : null;
  const isPerHead = Boolean(rentRow && /per\s*(?:head|person|pax)/i.test(rentRow.value));
  const isPerRoom = Boolean(
    rentRow && (/per\s*room|\/\s*room/i.test(rentRow.label) || /per\s*room/i.test(rentRow.value)),
  );

  // Exact per-head formula matches standard calculator (persons * rate * 12)
  if (persons && persons > 0 && isPerHead && rentVal) {
    return computeAuthoritativeFinancials(
      'rental',
      {
        schemaMode: 'structured',
        currency: 'AED',
        persons,
        contractMonths: 12,
        paymentCheques,
        monthlyRatePerPerson: rentVal.toFixed(2),
        salePrice: null,
        vatRatePercent: String(defaultVatRate),
        fees,
      },
      defaultVatRate,
    ).dbDoc;
  }

  // Determine monthly & annual rent from per-room or explicit Annual Rent
  let monthlyRentDec: Decimal | null = null;
  let annualRentDec: Decimal | null = explicitAnnual;

  if (isPerRoom && rentVal && rooms && rooms > 0) {
    monthlyRentDec = rentVal.times(rooms).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    if (!annualRentDec) {
      annualRentDec = monthlyRentDec.times(12).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    }
  } else if (annualRentDec) {
    monthlyRentDec = annualRentDec.dividedBy(12).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  } else if (rentVal) {
    monthlyRentDec = rentVal.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    annualRentDec = monthlyRentDec.times(12).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  }

  if (!annualRentDec || !monthlyRentDec) {
    return { schemaMode: 'legacy_manual', currency: 'AED' };
  }

  const contractTotalDec = annualRentDec;
  const vatRateDec = new Decimal(defaultVatRate);
  let feesSubtotal = new Decimal(0);
  let vatTotal = new Decimal(0);

  const feeDocs = fees.map((fee) => {
    const rateDec = fee.ratePercent ? new Decimal(fee.ratePercent) : new Decimal(0);
    const customBaseDec = fee.customBaseAmount ? new Decimal(fee.customBaseAmount) : new Decimal(0);
    let basisAmt = annualRentDec!;
    if (fee.basis === 'monthly_rent') basisAmt = monthlyRentDec!;
    else if (fee.basis === 'fixed_amount' || fee.basis === 'custom_base') basisAmt = customBaseDec;

    const computed =
      fee.basis === 'fixed_amount'
        ? basisAmt.toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        : basisAmt.times(rateDec).dividedBy(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const vat = fee.taxable
      ? computed.times(vatRateDec).dividedBy(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      : new Decimal(0);

    feesSubtotal = feesSubtotal.plus(computed);
    vatTotal = vatTotal.plus(vat);

    return {
      code: fee.code,
      label: fee.label,
      basis: fee.basis,
      ratePercent: toDecimal128(fee.ratePercent ?? null),
      customBaseAmount: toDecimal128(fee.customBaseAmount ?? null),
      taxable: fee.taxable,
      computedAmount: toDecimal128(computed.toFixed(2)),
      vatAmount: toDecimal128(vat.toFixed(2)),
      overrideAmount: null,
      effectiveAmount: toDecimal128(computed.toFixed(2)),
      isOverridden: false,
    };
  });

  const grandTotal = annualRentDec.plus(feesSubtotal).plus(vatTotal).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const derivedPerPerson =
    persons && persons > 0
      ? monthlyRentDec.dividedBy(persons).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2)
      : null;

  return {
    schemaMode: 'structured',
    currency: 'AED',
    persons: persons ?? null,
    contractMonths: 12,
    paymentCheques,
    monthlyRatePerPerson: toDecimal128(derivedPerPerson),
    monthlyRent: toDecimal128(monthlyRentDec.toFixed(2)),
    annualRent: toDecimal128(annualRentDec.toFixed(2)),
    contractTotal: toDecimal128(contractTotalDec.toFixed(2)),
    salePrice: toDecimal128('0.00'),
    vatRatePercent: toDecimal128(vatRateDec.toFixed(2)),
    feesSubtotal: toDecimal128(feesSubtotal.toFixed(2)),
    vatTotal: toDecimal128(vatTotal.toFixed(2)),
    grandTotal: toDecimal128(grandTotal.toFixed(2)),
    amountInWords: amountToAedWords(annualRentDec.toFixed(2)),
    fees: feeDocs,
  };
}
