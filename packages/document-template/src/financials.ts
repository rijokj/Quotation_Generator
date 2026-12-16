import { Decimal } from 'decimal.js';
import { amountToAedWords, formatAed } from './amountInWords.js';
import type { ProposalType, QuotationFeatureRow } from './types.js';

export type FeeCalculationBasis =
  | 'monthly_rent'
  | 'annual_rent'
  | 'contract_total'
  | 'sale_price'
  | 'fixed_amount'
  | 'custom_base';

export interface FinancialFeeInput {
  code: string;
  label: string;
  basis: FeeCalculationBasis;
  ratePercent?: string | number | null;
  customBaseAmount?: string | number | null;
  taxable: boolean;
  isOverridden?: boolean;
  overrideAmount?: string | number | null;
}

export interface ComputedFinancialFee {
  code: string;
  label: string;
  basis: FeeCalculationBasis;
  ratePercent: string | null;
  customBaseAmount: string | null;
  taxable: boolean;
  computedAmount: string;
  vatAmount: string;
  isOverridden: boolean;
  overrideAmount: string | null;
  effectiveAmount: string;
  totalWithVat: string;
}

export interface StructuredFinancialInput {
  type: ProposalType;
  persons?: number | null;
  monthlyRatePerPerson?: string | number | null;
  contractMonths?: number | null;
  paymentCheques?: number | null;
  salePrice?: string | number | null;
  vatRatePercent?: string | number | null;
  fees: FinancialFeeInput[];
}

export interface ComputedFinancialSummary {
  schemaMode: 'structured';
  currency: 'AED';
  persons: number | null;
  contractMonths: number;
  paymentCheques: number | null;
  monthlyRatePerPerson: string | null;
  monthlyRent: string;
  annualRent: string;
  contractTotal: string;
  salePrice: string;
  vatRatePercent: string;
  feesSubtotal: string;
  vatTotal: string;
  grandTotal: string;
  primaryAmount: string;
  amountInWords: string;
  grandTotalAmountInWords: string;
  fees: ComputedFinancialFee[];
}

function toSafeDecimal(value: string | number | null | undefined, fieldName: string): Decimal {
  if (value === null || value === undefined || value === '') {
    return new Decimal(0);
  }
  const d = new Decimal(value);
  if (!d.isFinite() || d.isNegative()) {
    throw new Error(`${fieldName} must be a non-negative finite number`);
  }
  return d;
}

function roundMoney(d: Decimal): Decimal {
  return d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function getDefaultFeesForProposal(type: ProposalType): FinancialFeeInput[] {
  if (type === 'sale') {
    return [
      {
        code: 'agency_commission',
        label: 'Agency Fee',
        basis: 'sale_price',
        ratePercent: '2',
        taxable: true,
        isOverridden: false,
        overrideAmount: null,
      },
    ];
  }

  return [
    {
      code: 'ejari_fee',
      label: 'Ejari Fee',
      basis: 'fixed_amount',
      customBaseAmount: '0',
      ratePercent: null,
      taxable: false,
      isOverridden: false,
      overrideAmount: null,
    },
    {
      code: 'security_deposit',
      label: 'Security Deposit',
      basis: 'annual_rent',
      ratePercent: '5',
      taxable: false,
      isOverridden: false,
      overrideAmount: null,
    },
    {
      code: 'agency_commission',
      label: 'Agency Commission',
      basis: 'annual_rent',
      ratePercent: '5',
      taxable: true,
      isOverridden: false,
      overrideAmount: null,
    },
  ];
}

/**
 * Decimal-safe financial calculation engine shared between React live form and Express backend.
 */
export function calculateFinancials(input: StructuredFinancialInput): ComputedFinancialSummary {
  const persons =
    input.persons === null || input.persons === undefined ? null : Number(input.persons);
  if (persons !== null && (!Number.isFinite(persons) || persons < 0)) {
    throw new Error('Persons must be a non-negative number');
  }

  const contractMonths =
    input.contractMonths === null || input.contractMonths === undefined
      ? 12
      : Number(input.contractMonths);
  if (!Number.isFinite(contractMonths) || contractMonths <= 0) {
    throw new Error('Contract duration (months) must be greater than zero');
  }

  const paymentCheques =
    input.paymentCheques === null || input.paymentCheques === undefined
      ? null
      : Number(input.paymentCheques);
  if (paymentCheques !== null && (!Number.isFinite(paymentCheques) || paymentCheques < 0)) {
    throw new Error('Payment cheques must be non-negative');
  }

  const monthlyRateDec = toSafeDecimal(input.monthlyRatePerPerson, 'monthlyRatePerPerson');
  const vatRateDec = toSafeDecimal(input.vatRatePercent ?? 5, 'vatRatePercent');
  if (vatRateDec.greaterThan(100)) {
    throw new Error('VAT rate cannot exceed 100%');
  }

  const monthlyRent =
    input.type === 'rental'
      ? roundMoney(new Decimal(persons ?? 0).times(monthlyRateDec))
      : new Decimal(0);
  const contractTotal =
    input.type === 'rental' ? roundMoney(monthlyRent.times(contractMonths)) : new Decimal(0);
  // Per projectref Section 9: Annual/contract rent = Monthly rent * contract months
  const annualRent = contractTotal;
  const salePrice =
    input.type === 'sale' ? roundMoney(toSafeDecimal(input.salePrice, 'salePrice')) : new Decimal(0);

  let feesSubtotal = new Decimal(0);
  let vatTotal = new Decimal(0);

  const computedFees: ComputedFinancialFee[] = input.fees.map((fee) => {
    const rateDec =
      fee.ratePercent === null || fee.ratePercent === undefined || fee.ratePercent === ''
        ? null
        : toSafeDecimal(fee.ratePercent, `${fee.label} ratePercent`);

    const customBaseDec =
      fee.customBaseAmount === null ||
      fee.customBaseAmount === undefined ||
      fee.customBaseAmount === ''
        ? null
        : toSafeDecimal(fee.customBaseAmount, `${fee.label} customBaseAmount`);

    let basisAmount = new Decimal(0);
    switch (fee.basis) {
      case 'monthly_rent':
        basisAmount = monthlyRent;
        break;
      case 'annual_rent':
        basisAmount = annualRent;
        break;
      case 'contract_total':
        basisAmount = contractTotal;
        break;
      case 'sale_price':
        basisAmount = salePrice;
        break;
      case 'custom_base':
      case 'fixed_amount':
        basisAmount = customBaseDec ?? new Decimal(0);
        break;
    }

    const computedAmount =
      fee.basis === 'fixed_amount'
        ? roundMoney(basisAmount)
        : roundMoney(basisAmount.times(rateDec ?? new Decimal(0)).dividedBy(100));

    const isOverridden = Boolean(fee.isOverridden);
    const overrideDec =
      isOverridden && fee.overrideAmount !== null && fee.overrideAmount !== undefined && fee.overrideAmount !== ''
        ? roundMoney(toSafeDecimal(fee.overrideAmount, `${fee.label} overrideAmount`))
        : null;

    const effectiveAmount = isOverridden && overrideDec !== null ? overrideDec : computedAmount;
    const vatAmount = fee.taxable
      ? roundMoney(effectiveAmount.times(vatRateDec).dividedBy(100))
      : new Decimal(0);

    feesSubtotal = feesSubtotal.plus(effectiveAmount);
    vatTotal = vatTotal.plus(vatAmount);

    return {
      code: fee.code,
      label: fee.label,
      basis: fee.basis,
      ratePercent: rateDec !== null ? rateDec.toFixed(2) : null,
      customBaseAmount: customBaseDec !== null ? customBaseDec.toFixed(2) : null,
      taxable: Boolean(fee.taxable),
      computedAmount: computedAmount.toFixed(2),
      vatAmount: vatAmount.toFixed(2),
      isOverridden,
      overrideAmount: overrideDec !== null ? overrideDec.toFixed(2) : null,
      effectiveAmount: effectiveAmount.toFixed(2),
      totalWithVat: effectiveAmount.plus(vatAmount).toFixed(2),
    };
  });

  const primaryAmount = input.type === 'sale' ? salePrice : annualRent;
  const grandTotal = roundMoney(primaryAmount.plus(feesSubtotal).plus(vatTotal));

  return {
    schemaMode: 'structured',
    currency: 'AED',
    persons,
    contractMonths,
    paymentCheques,
    monthlyRatePerPerson:
      input.monthlyRatePerPerson !== null &&
      input.monthlyRatePerPerson !== undefined &&
      input.monthlyRatePerPerson !== ''
        ? monthlyRateDec.toFixed(2)
        : null,
    monthlyRent: monthlyRent.toFixed(2),
    annualRent: annualRent.toFixed(2),
    contractTotal: contractTotal.toFixed(2),
    salePrice: salePrice.toFixed(2),
    vatRatePercent: vatRateDec.toFixed(2),
    feesSubtotal: feesSubtotal.toFixed(2),
    vatTotal: vatTotal.toFixed(2),
    grandTotal: grandTotal.toFixed(2),
    primaryAmount: primaryAmount.toFixed(2),
    amountInWords: amountToAedWords(primaryAmount),
    grandTotalAmountInWords: amountToAedWords(grandTotal),
    fees: computedFees,
  };
}

function upsertRow(
  rows: QuotationFeatureRow[],
  label: string,
  value: string,
  visible = true,
): QuotationFeatureRow[] {
  const idx = rows.findIndex((r) => r.label.trim().toLowerCase() === label.trim().toLowerCase());
  if (idx >= 0) {
    const next = [...rows];
    next[idx] = { ...next[idx], value, isVisible: visible };
    return next;
  }
  return [
    ...rows,
    {
      label,
      value,
      order: rows.length + 1,
      isVisible: visible,
    },
  ];
}

/**
 * Projects structured commercial calculations back into Table 2 display rows.
 */
export function syncFinancialsToFeatureRows(
  type: ProposalType,
  currentRows: QuotationFeatureRow[],
  summary: ComputedFinancialSummary,
): QuotationFeatureRow[] {
  let rows = currentRows.map((r) => ({ ...r }));

  if (type === 'rental') {
    if (summary.monthlyRatePerPerson && Number(summary.monthlyRatePerPerson) > 0) {
      rows = upsertRow(
        rows,
        'Rent',
        `${formatAed(summary.monthlyRatePerPerson)} per Head (Monthly Total: ${formatAed(summary.monthlyRent)})`,
        true,
      );
    }
    if (Number(summary.annualRent) > 0) {
      const label =
        summary.contractMonths === 12
          ? 'Total Annual Rent'
          : `Total Rent (${summary.contractMonths} Months)`;
      rows = upsertRow(
        rows,
        'Total Annual Rent',
        `${formatAed(summary.annualRent)}/- (${summary.amountInWords})`,
        true,
      );
      if (label !== 'Total Annual Rent') {
        const idx = rows.findIndex((r) => r.label === 'Total Annual Rent');
        if (idx >= 0) rows[idx].label = label;
      }
    }
    if (summary.paymentCheques !== null && summary.paymentCheques > 0) {
      rows = upsertRow(
        rows,
        'Payment',
        `${summary.paymentCheques} Cheque${summary.paymentCheques === 1 ? '' : 's'}`,
        true,
      );
    }
  } else {
    if (Number(summary.salePrice) > 0) {
      rows = upsertRow(
        rows,
        'Asking Sale Price',
        `${formatAed(summary.salePrice)}/- (${summary.amountInWords})`,
        true,
      );
    }
  }

  for (const fee of summary.fees) {
    const effective = Number(fee.effectiveAmount);
    const vat = Number(fee.vatAmount);
    if (effective === 0 && !fee.isOverridden && fee.code === 'ejari_fee') {
      continue;
    }

    const parts: string[] = [];
    if (fee.basis !== 'fixed_amount' && fee.ratePercent) {
      const basisLabel =
        fee.basis === 'monthly_rent'
          ? 'Monthly Rent'
          : fee.basis === 'annual_rent'
            ? 'Annual Contract Value'
            : fee.basis === 'contract_total'
              ? 'Contract Total'
              : fee.basis === 'sale_price'
                ? 'Sale Price'
                : 'Custom Base';
      parts.push(`${Number(fee.ratePercent)}% of ${basisLabel} = ${formatAed(effective)}`);
    } else {
      parts.push(formatAed(effective));
    }

    if (fee.taxable && vat > 0) {
      parts.push(`+ VAT (${Number(summary.vatRatePercent)}% = ${formatAed(vat)})`);
    }
    if (fee.code === 'security_deposit') {
      parts.push('(Refundable)');
    }
    if (fee.isOverridden) {
      parts.push('[Manual Override]');
    }

    rows = upsertRow(rows, fee.label, parts.join(' '), true);
  }

  return rows;
}
