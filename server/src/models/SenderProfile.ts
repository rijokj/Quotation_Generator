import mongoose, { type InferSchemaType } from 'mongoose';

const senderProfileSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    mobile: { type: String, required: true, trim: true },
    title: { type: String, trim: true, default: '' },
    isActive: { type: Boolean, default: true, required: true, index: true },
  },
  {
    timestamps: true,
    versionKey: 'version',
    optimisticConcurrency: true,
  },
);

senderProfileSchema.index({ name: 1, mobile: 1 }, { unique: true });

export type SenderProfileDocument = InferSchemaType<typeof senderProfileSchema> & {
  _id: mongoose.Types.ObjectId;
};
export const SenderProfileModel = mongoose.model(
  'SenderProfile',
  senderProfileSchema,
  'senderProfiles',
);
