import { z } from 'zod';
import {
  getDefaultFeesForProposal,
  getStarterPresetForType,
  type FeeCalculationBasis,
  type ParagraphAlign,
  type ParagraphLocation,
  type ParagraphStyleConfig,
  type ProposalType,
} from '@phoenix/document-template';

const paragraphLocationSchema = z.enum([
  'after_table1',
  'after_table2',
  'before_signature',
  'after_signature',
]);

const paragraphAlignSchema = z.enum(['left', 'center', 'right', 'justify']);

const paragraphStyleSchema = z.object({
  visible: z.boolean().nullish().transform((v) => v ?? undefined),
  align: paragraphAlignSchema.nullish().transform((v) => v ?? undefined),
  fontFamily: z.enum(['body', 'strong']).nullish().transform((v) => v ?? undefined),
  fontSizePt: z.number().min(6).max(20).nullish().transform((v) => v ?? undefined),
  lineHeight: z.number().min(1).max(2.5).nullish().transform((v) => v ?? undefined),
  indentLeftPt: z.number().min(0).max(72).nullish().transform((v) => v ?? undefined),
  marginTopPt: z.number().min(0).max(48).nullish().transform((v) => v ?? undefined),
  marginBottomPt: z.number().min(0).max(48).nullish().transform((v) => v ?? undefined),
  boxStyle: z.enum(['none', 'tint', 'accent_left', 'bordered']).nullish().transform((v) => v ?? undefined),
  bold: z.boolean().nullish().transform((v) => v ?? undefined),
  italic: z.boolean().nullish().transform((v) => v ?? undefined),
  underline: z.boolean().nullish().transform((v) => v ?? undefined),
});

export const quotationFormSchema = z.object({
  referenceNumber: z
    .string()
    .trim()
    .min(1, 'Ref No is required (e.g. PA-2026-12-201)')
    .max(64, 'Ref No must be 64 characters or less'),
  type: z.enum(['rental', 'sale']),
  proposalDate: z.string().min(1, 'Proposal date is required'),
  titleBanner: z.string().trim().min(1, 'Proposal banner title is required'),
  subject: z.string().trim().min(1, 'Subject is required'),
  sourceClientId: z.string().nullable().optional().default(null),
  client: z.object({
    name: z.string().trim().min(1, 'Client name is required'),
    attention: z.string().trim().default(''),
    email: z.string().trim().default(''),
    phone: z.string().trim().default(''),
    address: z.string().trim().default(''),
  }),
  sourcePropertyId: z.string().nullable().optional().default(null),
  property: z.object({
    internalReference: z.string().trim().default(''),
    location: z.string().trim().min(1, 'Property location is required'),
  }),
  table2Title: z.string().trim().default(''),
  table2HeaderCol1: z.string().trim().min(1, 'Column 1 header is required'),
  table2HeaderCol2: z.string().trim().min(1, 'Column 2 header is required'),
  features: z
    .array(
      z.object({
        label: z.string().trim().min(1, 'Row label cannot be empty'),
        value: z.string().trim().default(''),
        isVisible: z.boolean(),
      }),
    )
    .min(1, 'Add at least one feature row'),
  paragraphs: z.object({
    utilities: z.string().default(''),
    availabilityLine: z.string().default(''),
    closing: z.string().default(''),
    amenitiesTitle: z.string().default(''),
    amenitySubsections: z
      .array(
        z.object({
          heading: z.string().trim().min(1, 'Subsection heading is required'),
          items: z.array(z.string()),
        }),
      )
      .default([]),
    locations: z
      .object({
        utilities: paragraphLocationSchema.default('after_table2'),
        amenities: paragraphLocationSchema.default('after_table2'),
        availabilityLine: paragraphLocationSchema.default('after_table2'),
        closing: paragraphLocationSchema.default('after_table2'),
      })
      .default({
        utilities: 'after_table2',
        amenities: 'after_table2',
        availabilityLine: 'after_table2',
        closing: 'after_table2',
      }),
    orders: z
      .object({
        utilities: z.number().default(10),
        amenities: z.number().default(20),
        availabilityLine: z.number().default(30),
        closing: z.number().default(40),
      })
      .default({
        utilities: 10,
        amenities: 20,
        availabilityLine: 30,
        closing: 40,
      }),
    styles: z
      .object({
        utilities: paragraphStyleSchema.optional(),
        amenities: paragraphStyleSchema.optional(),
        availabilityLine: paragraphStyleSchema.optional(),
        closing: paragraphStyleSchema.optional(),
      })
      .optional(),
    customParagraphs: z
      .array(
        z.object({
          id: z.string().min(1),
          title: z.string().default(''),
          content: z.string().default(''),
          location: paragraphLocationSchema.default('after_table2'),
          align: paragraphAlignSchema.default('left'),
          order: z.number().default(50),
          style: paragraphStyleSchema.optional(),
        }),
      )
      .default([]),
  }),
  senders: z
    .array(
      z.object({
        senderId: z.string().nullable().optional(),
        name: z.string().trim().min(1),
        mobile: z.string().trim().min(5),
        title: z.string().optional().default(''),
      }),
    )
    .min(1, 'Select at least one signatory'),
  layout: z.object({
    smartFit: z.boolean(),
    layoutMode: z.enum(['standard', 'compact']),
    fontScale: z.number().min(0.6).max(1.5),
  }),
  financials: z.object({
    schemaMode: z.enum(['legacy_manual', 'structured']),
    persons: z.string().default(''),
    monthlyRatePerPerson: z.string().default(''),
    contractMonths: z.string().default('12'),
    paymentCheques: z.string().default('4'),
    salePrice: z.string().default(''),
    vatRatePercent: z.string().default('5'),
    fees: z.array(
      z.object({
        code: z.string().min(1),
        label: z.string().trim().min(1),
        basis: z.enum([
          'monthly_rent',
          'annual_rent',
          'contract_total',
          'sale_price',
          'fixed_amount',
          'custom_base',
        ]),
        ratePercent: z.string().default(''),
        customBaseAmount: z.string().default(''),
        taxable: z.boolean(),
        isOverridden: z.boolean(),
        overrideAmount: z.string().default(''),
      }),
    ),
  }),
});

export type QuotationFormValues = z.infer<typeof quotationFormSchema>;

export interface ServerQuotationDto {
  id?: string;
  _id?: string;
  referenceNumber: string;
  revision: number;
  version: number;
  status: string;
  type: ProposalType;
  proposalDate: string;
  titleBanner: string;
  subject: string;
  sourceClientId?: string | null;
  client: {
    name: string;
    attention?: string;
    email?: string;
    phone?: string;
    address?: string;
  };
  sourcePropertyId?: string | null;
  property: {
    internalReference?: string;
    location: string;
  };
  table2Title?: string;
  table2Headers?: [string, string];
  features: Array<{
    label: string;
    value: string;
    order: number;
    isVisible: boolean;
  }>;
  paragraphs?: {
    utilities?: string;
    availabilityLine?: string;
    closing?: string;
    amenitiesTitle?: string;
    amenitySubsections?: Array<{ heading: string; items: string[] }>;
    locations?: {
      utilities?: ParagraphLocation;
      amenities?: ParagraphLocation;
      availabilityLine?: ParagraphLocation;
      closing?: ParagraphLocation;
    };
    orders?: {
      utilities?: number;
      amenities?: number;
      availabilityLine?: number;
      closing?: number;
    };
    styles?: {
      utilities?: ParagraphStyleConfig;
      amenities?: ParagraphStyleConfig;
      availabilityLine?: ParagraphStyleConfig;
      closing?: ParagraphStyleConfig;
    };
    customParagraphs?: Array<{
      id: string;
      title?: string;
      content: string;
      location: ParagraphLocation;
      align?: ParagraphAlign;
      order: number;
      style?: ParagraphStyleConfig;
    }>;
  };
  senders: Array<{
    senderId?: string | null;
    name: string;
    mobile: string;
    title?: string;
  }>;
  layout?: {
    smartFit?: boolean;
    layoutMode?: 'standard' | 'compact';
    fontScale?: number;
  };
  pdf?: {
    pageCount?: number | null;
    checksumSha256?: string;
    overflowWarned?: boolean;
    generatedAt?: string | null;
  };
  financials?: {
    schemaMode?: 'legacy_manual' | 'structured';
    persons?: number | null;
    contractMonths?: number;
    paymentCheques?: number | null;
    monthlyRatePerPerson?: string | null;
    salePrice?: string | null;
    vatRatePercent?: string | null;
    fees?: Array<{
      code: string;
      label: string;
      basis: FeeCalculationBasis;
      ratePercent?: string | null;
      customBaseAmount?: string | null;
      taxable?: boolean;
      isOverridden?: boolean;
      overrideAmount?: string | null;
    }>;
  };
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function buildDefaultFormValues(type: ProposalType): QuotationFormValues {
  const preset = getStarterPresetForType(type);
  return {
    referenceNumber: '',
    type,
    proposalDate: todayIsoDate(),
    titleBanner: preset.titleBanner,
    subject: preset.subject,
    sourceClientId: null,
    client: {
      name: '',
      attention: '',
      email: '',
      phone: '',
      address: '',
    },
    sourcePropertyId: null,
    property: {
      internalReference: '',
      location: '',
    },
    table2Title: preset.table2Title,
    table2HeaderCol1: preset.table2Headers[0],
    table2HeaderCol2: preset.table2Headers[1],
    features: preset.features.map((f) => ({
      label: f.label,
      value: f.value,
      isVisible: f.isVisible,
    })),
    paragraphs: {
      utilities: preset.paragraphs.utilities,
      availabilityLine: preset.paragraphs.availabilityLine,
      closing: preset.paragraphs.closing,
      amenitiesTitle: preset.paragraphs.amenitiesTitle,
      amenitySubsections: preset.paragraphs.amenitySubsections,
      locations: {
        utilities: 'after_table2',
        amenities: 'after_table2',
        availabilityLine: 'after_table2',
        closing: 'after_table2',
      },
      orders: {
        utilities: 10,
        amenities: 20,
        availabilityLine: 30,
        closing: 40,
      },
      customParagraphs: [],
    },
    senders: [],
    layout: {
      smartFit: true,
      layoutMode: 'standard',
      fontScale: 1.0,
    },
    financials: {
      schemaMode: 'structured',
      persons: '',
      monthlyRatePerPerson: '',
      contractMonths: '12',
      paymentCheques: '4',
      salePrice: '',
      vatRatePercent: '5',
      fees: getDefaultFeesForProposal(type).map((f) => ({
        code: f.code,
        label: f.label,
        basis: f.basis,
        ratePercent: f.ratePercent !== null && f.ratePercent !== undefined ? String(f.ratePercent) : '',
        customBaseAmount:
          f.customBaseAmount !== null && f.customBaseAmount !== undefined
            ? String(f.customBaseAmount)
            : '',
        taxable: f.taxable,
        isOverridden: Boolean(f.isOverridden),
        overrideAmount:
          f.overrideAmount !== null && f.overrideAmount !== undefined
            ? String(f.overrideAmount)
            : '',
      })),
    },
  };
}

export function mapDtoToFormValues(dto: ServerQuotationDto): QuotationFormValues {
  const sortedFeatures = [...dto.features].sort((a, b) => a.order - b.order);
  return {
    referenceNumber: dto.referenceNumber ?? '',
    type: dto.type,
    proposalDate: dto.proposalDate ? dto.proposalDate.slice(0, 10) : todayIsoDate(),
    titleBanner: dto.titleBanner,
    subject: dto.subject,
    sourceClientId: dto.sourceClientId ?? null,
    client: {
      name: dto.client?.name ?? '',
      attention: dto.client?.attention ?? '',
      email: dto.client?.email ?? '',
      phone: dto.client?.phone ?? '',
      address: dto.client?.address ?? '',
    },
    sourcePropertyId: dto.sourcePropertyId ?? null,
    property: {
      internalReference: dto.property?.internalReference ?? '',
      location: dto.property?.location ?? '',
    },
    table2Title: dto.table2Title ?? '',
    table2HeaderCol1: dto.table2Headers?.[0] ?? (dto.type === 'sale' ? 'Parameter' : 'Feature'),
    table2HeaderCol2: dto.table2Headers?.[1] ?? (dto.type === 'sale' ? 'Property Details' : 'Details'),
    features: sortedFeatures.map((f) => ({
      label: f.label,
      value: f.value,
      isVisible: f.isVisible,
    })),
    paragraphs: {
      utilities: dto.paragraphs?.utilities ?? '',
      availabilityLine: dto.paragraphs?.availabilityLine ?? '',
      closing: dto.paragraphs?.closing ?? '',
      amenitiesTitle: dto.paragraphs?.amenitiesTitle ?? '',
      amenitySubsections: dto.paragraphs?.amenitySubsections ?? [],
      locations: {
        utilities: dto.paragraphs?.locations?.utilities ?? 'after_table2',
        amenities: dto.paragraphs?.locations?.amenities ?? 'after_table2',
        availabilityLine: dto.paragraphs?.locations?.availabilityLine ?? 'after_table2',
        closing: dto.paragraphs?.locations?.closing ?? 'after_table2',
      },
      orders: {
        utilities: dto.paragraphs?.orders?.utilities ?? 10,
        amenities: dto.paragraphs?.orders?.amenities ?? 20,
        availabilityLine: dto.paragraphs?.orders?.availabilityLine ?? 30,
        closing: dto.paragraphs?.orders?.closing ?? 40,
      },
      styles: dto.paragraphs?.styles,
      customParagraphs: (dto.paragraphs?.customParagraphs ?? []).map((cp, idx) => ({
        id: cp.id || `cp-${idx + 1}`,
        title: cp.title ?? '',
        content: cp.content ?? '',
        location: cp.location ?? 'after_table2',
        align: cp.align ?? 'left',
        order: typeof cp.order === 'number' ? cp.order : 50 + idx * 10,
        style: cp.style,
      })),
    },
    senders: (dto.senders ?? []).map((s) => ({
      senderId: s.senderId ?? null,
      name: s.name,
      mobile: s.mobile,
      title: s.title ?? '',
    })),
    layout: {
      smartFit: dto.layout?.smartFit ?? true,
      layoutMode: dto.layout?.layoutMode ?? 'standard',
      fontScale: dto.layout?.fontScale ?? 1.0,
    },
    financials: {
      schemaMode: dto.financials?.schemaMode === 'structured' ? 'structured' : 'legacy_manual',
      persons:
        dto.financials?.persons !== null && dto.financials?.persons !== undefined
          ? String(dto.financials.persons)
          : '',
      monthlyRatePerPerson: dto.financials?.monthlyRatePerPerson ?? '',
      contractMonths:
        dto.financials?.contractMonths !== undefined ? String(dto.financials.contractMonths) : '12',
      paymentCheques:
        dto.financials?.paymentCheques !== null && dto.financials?.paymentCheques !== undefined
          ? String(dto.financials.paymentCheques)
          : '4',
      salePrice: dto.financials?.salePrice ?? '',
      vatRatePercent: dto.financials?.vatRatePercent ?? '5',
      fees:
        dto.financials?.fees && dto.financials.fees.length > 0
          ? dto.financials.fees.map((f) => ({
              code: f.code,
              label: f.label,
              basis: f.basis,
              ratePercent: f.ratePercent ?? '',
              customBaseAmount: f.customBaseAmount ?? '',
              taxable: Boolean(f.taxable),
              isOverridden: Boolean(f.isOverridden),
              overrideAmount: f.overrideAmount ?? '',
            }))
          : getDefaultFeesForProposal(dto.type).map((f) => ({
              code: f.code,
              label: f.label,
              basis: f.basis,
              ratePercent:
                f.ratePercent !== null && f.ratePercent !== undefined ? String(f.ratePercent) : '',
              customBaseAmount:
                f.customBaseAmount !== null && f.customBaseAmount !== undefined
                  ? String(f.customBaseAmount)
                  : '',
              taxable: f.taxable,
              isOverridden: Boolean(f.isOverridden),
              overrideAmount: '',
            })),
    },
  };
}

export function mapFormValuesToApiPayload(values: QuotationFormValues) {
  const fin = values.financials;
  return {
    referenceNumber: values.referenceNumber.trim(),
    type: values.type,
    proposalDate: values.proposalDate,
    titleBanner: values.titleBanner,
    subject: values.subject,
    sourceClientId: values.sourceClientId ?? null,
    client: values.client,
    sourcePropertyId: values.sourcePropertyId ?? null,
    property: values.property,
    table2Title: values.table2Title,
    table2Headers: [values.table2HeaderCol1, values.table2HeaderCol2] as [string, string],
    features: values.features.map((row, idx) => ({
      label: row.label,
      value: row.value,
      order: idx + 1,
      isVisible: row.isVisible,
    })),
    paragraphs: {
      ...values.paragraphs,
      amenitySubsections: values.paragraphs.amenitySubsections.map((sub) => ({
        heading: sub.heading,
        items: sub.items.map((item) => item.trim()).filter(Boolean),
      })),
    },
    financials:
      fin.schemaMode === 'legacy_manual'
        ? { schemaMode: 'legacy_manual' as const, currency: 'AED' as const }
        : {
            schemaMode: 'structured' as const,
            currency: 'AED' as const,
            persons: fin.persons ? Number(fin.persons) : null,
            contractMonths: fin.contractMonths ? Number(fin.contractMonths) : 12,
            paymentCheques: fin.paymentCheques ? Number(fin.paymentCheques) : null,
            monthlyRatePerPerson: fin.monthlyRatePerPerson || null,
            salePrice: fin.salePrice || null,
            vatRatePercent: fin.vatRatePercent || '5',
            fees: fin.fees.map((f) => ({
              code: f.code,
              label: f.label,
              basis: f.basis,
              ratePercent: f.ratePercent || null,
              customBaseAmount: f.customBaseAmount || null,
              taxable: f.taxable,
              isOverridden: f.isOverridden,
              overrideAmount: f.isOverridden ? f.overrideAmount || '0' : null,
            })),
          },
    senders: values.senders,
    layout: {
      paperSize: 'A4' as const,
      orientation: 'portrait' as const,
      smartFit: values.layout.smartFit,
      layoutMode: values.layout.layoutMode,
      fontScale: values.layout.fontScale,
    },
  };
}
