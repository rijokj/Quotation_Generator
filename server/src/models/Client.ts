import mongoose, { type InferSchemaType } from 'mongoose';

const clientSchema = new mongoose.Schema(
  {
    companyName: { type: String, required: true, trim: true, index: true },
    contactPerson: { type: String, trim: true, default: '' },
    email: { type: String, trim: true, lowercase: true, default: '' },
    phone: { type: String, trim: true, default: '' },
    address: { type: String, trim: true, default: '' },
    internalNotes: { type: String, trim: true, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  {
    timestamps: true,
    versionKey: 'version',
    optimisticConcurrency: true,
  },
);

export type ClientDocument = InferSchemaType<typeof clientSchema> & { _id: mongoose.Types.ObjectId };
export const ClientModel = mongoose.model('Client', clientSchema, 'clients');
