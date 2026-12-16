import mongoose, { type InferSchemaType } from 'mongoose';

const quotationFeatureSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true },
    value: { type: String, default: '', trim: true },
    order: { type: Number, required: true, default: 0 },
    isVisible: { type: Boolean, required: true, default: true },
  },
  { _id: false },
);

const feeLineSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    basis: {
      type: String,
      enum: ['monthly_rent', 'annual_rent', 'contract_total', 'sale_price', 'fixed_amount', 'custom_base'],
      default: 'annual_rent',
    },
    ratePercent: { type: mongoose.Schema.Types.Decimal128, default: null },
    customBaseAmount: { type: mongoose.Schema.Types.Decimal128, default: null },
    taxable: { type: Boolean, default: false },
    computedAmount: { type: mongoose.Schema.Types.Decimal128, default: null },
    vatAmount: { type: mongoose.Schema.Types.Decimal128, default: null },
    overrideAmount: { type: mongoose.Schema.Types.Decimal128, default: null },
    effectiveAmount: { type: mongoose.Schema.Types.Decimal128, default: null },
    isOverridden: { type: Boolean, default: false },
  },
  { _id: false },
);

const senderSnapshotSchema = new mongoose.Schema(
  {
    senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'SenderProfile', default: null },
    name: { type: String, required: true, trim: true },
    mobile: { type: String, required: true, trim: true },
    title: { type: String, default: '', trim: true },
  },
  { _id: false },
);

const amenitySubsectionSchema = new mongoose.Schema(
  {
    heading: { type: String, required: true, trim: true },
    items: [{ type: String, trim: true }],
  },
  { _id: false },
);

const paragraphLocationEnum = [
  'after_table1',
  'after_table2',
  'before_signature',
  'after_signature',
] as const;

const paragraphStyleSchema = new mongoose.Schema(
  {
    visible: { type: Boolean, default: undefined },
    align: { type: String, enum: ['left', 'center', 'right', 'justify'], default: undefined },
    fontFamily: { type: String, enum: ['body', 'strong'], default: undefined },
    fontSizePt: { type: Number, default: undefined },
    lineHeight: { type: Number, default: undefined },
    indentLeftPt: { type: Number, default: undefined },
    marginTopPt: { type: Number, default: undefined },
    marginBottomPt: { type: Number, default: undefined },
    boxStyle: {
      type: String,
      enum: ['none', 'tint', 'accent_left', 'bordered'],
      default: undefined,
    },
    bold: { type: Boolean, default: undefined },
    italic: { type: Boolean, default: undefined },
    underline: { type: Boolean, default: undefined },
  },
  { _id: false },
);

const customParagraphSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true },
    title: { type: String, default: '', trim: true },
    content: { type: String, default: '' },
    location: {
      type: String,
      enum: paragraphLocationEnum,
      default: 'after_table2',
    },
    align: {
      type: String,
      enum: ['left', 'center', 'right', 'justify'],
      default: 'left',
    },
    order: { type: Number, default: 50 },
    style: { type: paragraphStyleSchema, default: undefined },
  },
  { _id: false },
);

const quotationSchema = new mongoose.Schema(
  {
    referenceNumber: { type: String, required: true, trim: true, index: true },
    revision: { type: Number, required: true, default: 0, min: 0 },
    parentQuotationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Quotation', default: null },
    type: { type: String, enum: ['rental', 'sale'], required: true, index: true },
    status: {
      type: String,
      enum: ['draft', 'generated', 'sent', 'revised', 'archived'],
      default: 'draft',
      required: true,
      index: true,
    },

    // Reproducibility versioning
    templateVersion: { type: Number, required: true, default: 1 },
    brandTokenVersion: { type: Number, required: true, default: 1 },
    assetVersions: {
      letterhead: { type: Number, default: 1 },
      seal: { type: Number, default: 1 },
    },

    // Snapshot-isolated Client & Property details
    sourceClientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', default: null },
    client: {
      name: { type: String, required: true, trim: true },
      attention: { type: String, default: '', trim: true },
      email: { type: String, default: '', trim: true },
      phone: { type: String, default: '', trim: true },
      address: { type: String, default: '', trim: true },
    },
    sourcePropertyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Property', default: null },
    property: {
      internalReference: { type: String, default: '', trim: true },
      location: { type: String, required: true, trim: true },
    },

    proposalDate: { type: Date, required: true, default: () => new Date() },
    titleBanner: { type: String, required: true, trim: true },
    subject: { type: String, required: true, trim: true },
    headerFields: {
      type: [
        new mongoose.Schema(
          {
            key: { type: String, required: true },
            label: { type: String, required: true },
            value: { type: String, default: '' },
          },
          { _id: false },
        ),
      ],
      default: [],
    },

    table2Title: { type: String, default: '', trim: true },
    table2Headers: {
      type: [String],
      default: ['Feature', 'Details'],
    },
    features: {
      type: [quotationFeatureSchema],
      default: [],
    },

    paragraphs: {
      utilities: { type: String, default: '' },
      availabilityLine: { type: String, default: '' },
      closing: { type: String, default: '' },
      amenitiesTitle: { type: String, default: '' },
      amenitySubsections: {
        type: [amenitySubsectionSchema],
        default: [],
      },
      locations: {
        utilities: { type: String, enum: paragraphLocationEnum, default: 'after_table2' },
        amenities: { type: String, enum: paragraphLocationEnum, default: 'after_table2' },
        availabilityLine: { type: String, enum: paragraphLocationEnum, default: 'after_table2' },
        closing: { type: String, enum: paragraphLocationEnum, default: 'after_table2' },
      },
      orders: {
        utilities: { type: Number, default: 10 },
        amenities: { type: Number, default: 20 },
        availabilityLine: { type: Number, default: 30 },
        closing: { type: Number, default: 40 },
      },
      styles: {
        utilities: { type: paragraphStyleSchema, default: undefined },
        amenities: { type: paragraphStyleSchema, default: undefined },
        availabilityLine: { type: paragraphStyleSchema, default: undefined },
        closing: { type: paragraphStyleSchema, default: undefined },
      },
      customParagraphs: {
        type: [customParagraphSchema],
        default: [],
      },
    },

    financials: {
      schemaMode: {
        type: String,
        enum: ['legacy_manual', 'structured'],
        default: 'legacy_manual',
      },
      currency: { type: String, default: 'AED' },
      persons: { type: Number, default: null },
      contractMonths: { type: Number, default: 12 },
      paymentCheques: { type: Number, default: null },
      monthlyRatePerPerson: { type: mongoose.Schema.Types.Decimal128, default: null },
      monthlyRent: { type: mongoose.Schema.Types.Decimal128, default: null },
      annualRent: { type: mongoose.Schema.Types.Decimal128, default: null },
      contractTotal: { type: mongoose.Schema.Types.Decimal128, default: null },
      salePrice: { type: mongoose.Schema.Types.Decimal128, default: null },
      vatRatePercent: { type: mongoose.Schema.Types.Decimal128, default: null },
      feesSubtotal: { type: mongoose.Schema.Types.Decimal128, default: null },
      vatTotal: { type: mongoose.Schema.Types.Decimal128, default: null },
      grandTotal: { type: mongoose.Schema.Types.Decimal128, default: null },
      amountInWords: { type: String, default: '' },
      fees: { type: [feeLineSchema], default: [] },
    },

    senders: {
      type: [senderSnapshotSchema],
      default: [],
    },

    layout: {
      paperSize: { type: String, enum: ['A4'], default: 'A4' },
      orientation: { type: String, enum: ['portrait'], default: 'portrait' },
      smartFit: { type: Boolean, default: true },
      layoutMode: { type: String, enum: ['standard', 'compact'], default: 'standard' },
      fontScale: { type: Number, default: 1.0 },
    },

    // Persistent cloud storage metadata for generated PDFs (GridFS or R2/S3)
    pdf: {
      storageProvider: { type: String, enum: ['gridfs', 'r2', 's3'], default: null },
      storageKey: { type: String, default: '' },
      checksumSha256: { type: String, default: '' },
      pageCount: { type: Number, default: null },
      sizeBytes: { type: Number, default: null },
      overflowWarned: { type: Boolean, default: false },
      generatedAt: { type: Date, default: null },
    },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    revisedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    revisedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    versionKey: 'version',
    optimisticConcurrency: true,
  },
);

quotationSchema.index({ referenceNumber: 1, revision: 1 }, { unique: true });
quotationSchema.index({ createdAt: -1 });
quotationSchema.index({ 'client.name': 1, status: 1, type: 1 });

export type QuotationDocument = InferSchemaType<typeof quotationSchema> & {
  _id: mongoose.Types.ObjectId;
};
export const QuotationModel = mongoose.model('Quotation', quotationSchema, 'quotations');
