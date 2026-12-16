import mongoose, { type InferSchemaType } from 'mongoose';

const documentAssetSchema = new mongoose.Schema(
  {
    assetType: {
      type: String,
      enum: ['letterhead', 'seal', 'logo', 'watermark', 'footer'],
      required: true,
      index: true,
    },
    filename: { type: String, required: true, trim: true },
    storageProvider: {
      type: String,
      enum: ['gridfs', 'r2', 's3'],
      required: true,
    },
    storageKey: { type: String, required: true },
    version: { type: Number, required: true, default: 1 },
    checksumSha256: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    widthPx: { type: Number, default: null },
    heightPx: { type: Number, default: null },
    aspectRatio: { type: Number, default: null },
    isActive: { type: Boolean, default: true, required: true, index: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  {
    timestamps: true,
  },
);

documentAssetSchema.index({ assetType: 1, version: -1 });

export type DocumentAssetDocument = InferSchemaType<typeof documentAssetSchema> & {
  _id: mongoose.Types.ObjectId;
};
export const DocumentAssetModel = mongoose.model(
  'DocumentAsset',
  documentAssetSchema,
  'documentAssets',
);
