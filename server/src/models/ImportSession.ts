import mongoose, { type InferSchemaType } from 'mongoose';

const stagedPdfSchema = new mongoose.Schema(
  {
    storageProvider: { type: String, enum: ['gridfs', 'r2', 's3'], required: true },
    storageKey: { type: String, required: true },
    checksumSha256: { type: String, required: true },
    pageCount: { type: Number, default: 1 },
    sizeBytes: { type: Number, required: true },
  },
  { _id: false },
);

const importClientClusterSchema = new mongoose.Schema(
  {
    groupId: { type: String, required: true },
    companyName: { type: String, required: true, trim: true },
    contactPersons: [{ type: String, trim: true }],
    matchedExistingClientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Client',
      default: null,
    },
    matchedExistingCompanyName: { type: String, default: '' },
    quotationCount: { type: Number, default: 0 },
  },
  { _id: false },
);

const importPropertyClusterSchema = new mongoose.Schema(
  {
    groupId: { type: String, required: true },
    suggestedInternalRef: { type: String, required: true, trim: true },
    location: { type: String, required: true, trim: true },
    plotNumber: { type: String, default: '', trim: true },
    type: { type: String, default: '', trim: true },
    rooms: { type: String, default: '', trim: true },
    capacity: { type: String, default: '', trim: true },
    mohreRegistration: { type: String, default: '', trim: true },
    washrooms: { type: String, default: '', trim: true },
    kitchenDining: { type: String, default: '', trim: true },
    ac: { type: String, default: '', trim: true },
    laundry: { type: String, default: '', trim: true },
    elevators: { type: String, default: '', trim: true },
    includedServices: { type: String, default: '', trim: true },
    commercialTerms: { type: String, default: '', trim: true },
    availability: { type: String, default: '', trim: true },
    matchedExistingPropertyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Property',
      default: null,
    },
    matchedExistingInternalRef: { type: String, default: '' },
    quotationCount: { type: Number, default: 0 },
  },
  { _id: false },
);

const importItemSchema = new mongoose.Schema(
  {
    itemId: { type: String, required: true },
    pairKey: { type: String, required: true },
    wordFilename: { type: String, default: '' },
    pdfFilename: { type: String, default: '' },
    parseSource: { type: String, enum: ['docx', 'doc', 'pdf'], required: true },
    confidence: { type: String, enum: ['high', 'medium', 'low'], required: true },
    warnings: [{ type: String }],
    include: { type: Boolean, default: true },
    clientGroupId: { type: String, required: true },
    propertyGroupId: { type: String, required: true },
    stagedPdf: { type: stagedPdfSchema, default: null },
    parsed: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  { _id: false },
);

const importSessionSchema = new mongoose.Schema(
  {
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    status: {
      type: String,
      enum: ['staging', 'committed'],
      default: 'staging',
      required: true,
    },
    items: { type: [importItemSchema], default: [] },
    clientClusters: { type: [importClientClusterSchema], default: [] },
    propertyClusters: { type: [importPropertyClusterSchema], default: [] },
    commitSummary: { type: mongoose.Schema.Types.Mixed, default: null },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
      index: { expireAfterSeconds: 0 },
    },
  },
  {
    timestamps: true,
  },
);

export type ImportSessionDocument = InferSchemaType<typeof importSessionSchema> & {
  _id: mongoose.Types.ObjectId;
};
export const ImportSessionModel = mongoose.model(
  'ImportSession',
  importSessionSchema,
  'importSessions',
);
