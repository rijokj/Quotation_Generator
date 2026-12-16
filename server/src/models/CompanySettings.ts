import mongoose, { type InferSchemaType } from 'mongoose';
import {
  BRAND_COLORS,
  BRAND_FONTS,
  BRAND_TOKEN_VERSION,
  LETTERHEAD_SAFE_BOUNDS_MM,
  PER_FONT_MIN_PT,
} from '@phoenix/document-template/tokens';

const companySettingsSchema = new mongoose.Schema(
  {
    singletonKey: {
      type: String,
      default: 'default',
      unique: true,
      required: true,
    },
    version: { type: Number, required: true, default: 1 },
    companyName: { type: String, default: 'Phoenix Aura Properties LLC', trim: true },
    closingCompanyName: { type: String, default: 'Phoenix Aura Properties LLC', trim: true },
    brandTokens: {
      version: { type: Number, default: BRAND_TOKEN_VERSION },
      fontBody: { type: String, default: BRAND_FONTS.body },
      fontStrong: { type: String, default: BRAND_FONTS.strong },
      colorNavy: { type: String, default: BRAND_COLORS.navy },
      colorLabel: { type: String, default: BRAND_COLORS.label },
      colorWhite: { type: String, default: BRAND_COLORS.white },
      colorBlack: { type: String, default: BRAND_COLORS.black },
    },
    defaultVatRate: { type: Number, default: 5, min: 0, max: 100 },
    smartFitFloors: {
      calibriBodyMinPt: { type: Number, default: PER_FONT_MIN_PT.calibriBody },
      arialStrongMinPt: { type: Number, default: PER_FONT_MIN_PT.arialStrong },
      footerMinPt: { type: Number, default: PER_FONT_MIN_PT.footer },
      marginTopMinMm: { type: Number, default: LETTERHEAD_SAFE_BOUNDS_MM.minMarginTopMm },
      marginBottomMinMm: { type: Number, default: LETTERHEAD_SAFE_BOUNDS_MM.minMarginBottomMm },
      marginXMinMm: { type: Number, default: LETTERHEAD_SAFE_BOUNDS_MM.minMarginXMm },
    },
    legacySequenceOffsets: {
      type: Map,
      of: Number,
      default: () => new Map([['PA-2026-12', 200]]),
    },
    employeeVisibilityScope: {
      type: String,
      enum: ['all', 'own'],
      default: 'all',
    },
    lockQuotationOnPdfGeneration: {
      type: Boolean,
      default: true,
    },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  {
    timestamps: true,
    versionKey: 'docVersion',
    optimisticConcurrency: true,
  },
);

export type CompanySettingsDocument = InferSchemaType<typeof companySettingsSchema> & {
  _id: mongoose.Types.ObjectId;
};
export const CompanySettingsModel = mongoose.model(
  'CompanySettings',
  companySettingsSchema,
  'companySettings',
);
