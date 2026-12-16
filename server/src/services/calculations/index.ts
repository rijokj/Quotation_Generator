import mongoose from 'mongoose';
import { z } from 'zod';
import {
  calculateFinancials,
  type ComputedFinancialSummary,
  type ProposalType,
} from '@phoenix/document-template';
import { AppError } from '../../middleware/errorHandler.js';

export const feeInputSchema = z.object({
  code: z.string().trim().min(1),
  label: z.string().trim().min(1),
  basis: z
    .enum([
      'monthly_rent',
      'annual_rent',
      'contract_total',
      'sale_price',
      'fixed_amount',
      'custom_base',
    ])
    .default('annual_rent'),
  ratePercent: z.union([z.number(), z.string(), z.null()]).optional().default(null),
  customBaseAmount: z.union([z.number(), z.string(), z.null()]).optional().default(null),
  taxable: z.boolean().default(false),
  isOverridden: z.boolean().default(false),
  overrideAmount: z.union([z.number(), z.string(), z.null()]).optional().default(null),
});

export const financialsPayloadSchema = z.object({
  schemaMode: z.enum(['legacy_manual', 'structured']).default('legacy_manual'),
  currency: z.literal('AED').default('AED'),
  persons: z.number().int().min(0).nullable().optional().default(null),
  contractMonths: z.number().int().min(1).max(240).optional().default(12),
  paymentCheques: z.number().int().min(0).max(120).nullable().optional().default(null),
  monthlyRatePerPerson: z.union([z.number(), z.string(), z.null()]).optional().default(null),
  salePrice: z.union([z.number(), z.string(), z.null()]).optional().default(null),
  vatRatePercent: z.union([z.number(), z.string(), z.null()]).optional().default(null),
  fees: z.array(feeInputSchema).optional().default([]),
});

export type FinancialsPayload = z.infer<typeof financialsPayloadSchema>;

export function toDecimal128(value: string | number | null | undefined): mongoose.Types.Decimal128 | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  return mongoose.Types.Decimal128.fromString(String(value));
}

export function fromDecimal128(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (typeof value === 'object' && value !== null) {
    const maybe = value as { toString?: () => string; $numberDecimal?: string };
    if (typeof maybe.$numberDecimal === 'string') return maybe.$numberDecimal;
    if (typeof maybe.toString === 'function') {
      const str = maybe.toString();
      return str === '[object Object]' ? null : str;
    }
  }
  return null;
}

export interface AuthoritativeFinancialResult {
  dbDoc: Record<string, unknown>;
  summary: ComputedFinancialSummary | null;
  overriddenFees: Array<{
    code: string;
    label: string;
    computedAmount: string;
    overrideAmount: string | null;
  }>;
}

export function computeAuthoritativeFinancials(
  type: ProposalType,
  payload: FinancialsPayload | undefined,
  defaultVatRate: number = 5,
): AuthoritativeFinancialResult {
  if (!payload || payload.schemaMode === 'legacy_manual') {
    return {
      dbDoc: {
        schemaMode: 'legacy_manual',
        currency: 'AED',
      },
      summary: null,
      overriddenFees: [],
    };
  }

  let summary: ComputedFinancialSummary;
  try {
    summary = calculateFinancials({
      type,
      persons: payload.persons ?? null,
      monthlyRatePerPerson: payload.monthlyRatePerPerson ?? null,
      contractMonths: payload.contractMonths ?? 12,
      paymentCheques: payload.paymentCheques ?? null,
      salePrice: payload.salePrice ?? null,
      vatRatePercent: payload.vatRatePercent ?? defaultVatRate,
      fees: payload.fees,
    });
  } catch (err) {
    throw new AppError(
      400,
      'INVALID_FINANCIAL_INPUT',
      err instanceof Error ? err.message : 'Invalid financial inputs',
    );
  }

  const overriddenFees = summary.fees
    .filter((f) => f.isOverridden)
    .map((f) => ({
      code: f.code,
      label: f.label,
      computedAmount: f.computedAmount,
      overrideAmount: f.overrideAmount,
    }));

  return {
    summary,
    overriddenFees,
    dbDoc: {
      schemaMode: 'structured',
      currency: 'AED',
      persons: summary.persons,
      contractMonths: summary.contractMonths,
      paymentCheques: summary.paymentCheques,
      monthlyRatePerPerson: toDecimal128(summary.monthlyRatePerPerson),
      monthlyRent: toDecimal128(summary.monthlyRent),
      annualRent: toDecimal128(summary.annualRent),
      contractTotal: toDecimal128(summary.contractTotal),
      salePrice: toDecimal128(summary.salePrice),
      vatRatePercent: toDecimal128(summary.vatRatePercent),
      feesSubtotal: toDecimal128(summary.feesSubtotal),
      vatTotal: toDecimal128(summary.vatTotal),
      grandTotal: toDecimal128(summary.grandTotal),
      amountInWords: summary.amountInWords,
      fees: summary.fees.map((f) => ({
        code: f.code,
        label: f.label,
        basis: f.basis,
        ratePercent: toDecimal128(f.ratePercent),
        customBaseAmount: toDecimal128(f.customBaseAmount),
        taxable: f.taxable,
        computedAmount: toDecimal128(f.computedAmount),
        vatAmount: toDecimal128(f.vatAmount),
        overrideAmount: toDecimal128(f.overrideAmount),
        effectiveAmount: toDecimal128(f.effectiveAmount),
        isOverridden: f.isOverridden,
      })),
    },
  };
}

export function serializeFinancialsForJson(raw: Record<string, unknown> | undefined) {
  if (!raw) {
    return { schemaMode: 'legacy_manual', currency: 'AED', fees: [] };
  }

  const fees = Array.isArray(raw.fees) ? raw.fees : [];
  return {
    schemaMode: raw.schemaMode === 'structured' ? 'structured' : 'legacy_manual',
    currency: 'AED',
    persons: raw.persons ?? null,
    contractMonths: raw.contractMonths ?? 12,
    paymentCheques: raw.paymentCheques ?? null,
    monthlyRatePerPerson: fromDecimal128(raw.monthlyRatePerPerson),
    monthlyRent: fromDecimal128(raw.monthlyRent),
    annualRent: fromDecimal128(raw.annualRent),
    contractTotal: fromDecimal128(raw.contractTotal),
    salePrice: fromDecimal128(raw.salePrice),
    vatRatePercent: fromDecimal128(raw.vatRatePercent),
    feesSubtotal: fromDecimal128(raw.feesSubtotal),
    vatTotal: fromDecimal128(raw.vatTotal),
    grandTotal: fromDecimal128(raw.grandTotal),
    amountInWords: typeof raw.amountInWords === 'string' ? raw.amountInWords : '',
    fees: fees.map((f: Record<string, unknown>) => ({
      code: f.code,
      label: f.label,
      basis: f.basis,
      ratePercent: fromDecimal128(f.ratePercent),
      customBaseAmount: fromDecimal128(f.customBaseAmount),
      taxable: Boolean(f.taxable),
      computedAmount: fromDecimal128(f.computedAmount),
      vatAmount: fromDecimal128(f.vatAmount),
      overrideAmount: fromDecimal128(f.overrideAmount),
      effectiveAmount: fromDecimal128(f.effectiveAmount),
      isOverridden: Boolean(f.isOverridden),
    })),
  };
}

export function adaptLegacyQuotationFinancials(
  doc: Record<string, unknown>,
): Record<string, unknown> {
  const existing = (doc.financials ?? {}) as Record<string, unknown>;
  if (existing.schemaMode === 'structured') {
    return existing;
  }
  return {
    ...existing,
    schemaMode: 'legacy_manual',
    currency: existing.currency || 'AED',
    fees: Array.isArray(existing.fees) ? existing.fees : [],
  };
}
