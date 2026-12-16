import mongoose, { type InferSchemaType } from 'mongoose';

const featureRowSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true },
    value: { type: String, default: '', trim: true },
    order: { type: Number, required: true, default: 0 },
    isVisible: { type: Boolean, required: true, default: true },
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

const quotationTemplateSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['rental', 'sale'],
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    version: { type: Number, required: true, default: 1 },
    brandTokenVersion: { type: Number, required: true, default: 1 },
    defaultTitleBannerPrefix: { type: String, trim: true, default: '' },
    defaultSubjectPrefix: { type: String, trim: true, default: '' },
    table2Title: { type: String, trim: true, default: '' },
    table2Headers: {
      type: [String],
      default: ['Feature', 'Details'],
    },
    defaultFeatures: {
      type: [featureRowSchema],
      default: [],
    },
    defaultParagraphs: {
      utilities: { type: String, default: '' },
      availabilityLine: { type: String, default: '' },
      closing: { type: String, default: '' },
      amenitiesTitle: { type: String, default: '' },
      amenitySubsections: {
        type: [amenitySubsectionSchema],
        default: [],
      },
      locations: {
        type: mongoose.Schema.Types.Mixed,
        default: undefined,
      },
      orders: {
        type: mongoose.Schema.Types.Mixed,
        default: undefined,
      },
      customParagraphs: {
        type: [mongoose.Schema.Types.Mixed],
        default: [],
      },
    },
    defaultLayout: {
      paperSize: { type: String, enum: ['A4'], default: 'A4' },
      orientation: { type: String, enum: ['portrait'], default: 'portrait' },
      smartFit: { type: Boolean, default: true },
      layoutMode: { type: String, enum: ['standard', 'compact'], default: 'standard' },
      fontScale: { type: Number, default: 1.0 },
    },
    isActive: { type: Boolean, default: true, required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  {
    timestamps: true,
    versionKey: 'docVersion',
    optimisticConcurrency: true,
  },
);

quotationTemplateSchema.index({ type: 1, version: -1 });

export type QuotationTemplateDocument = InferSchemaType<typeof quotationTemplateSchema> & {
  _id: mongoose.Types.ObjectId;
};
export const QuotationTemplateModel = mongoose.model(
  'QuotationTemplate',
  quotationTemplateSchema,
  'quotationTemplates',
);
