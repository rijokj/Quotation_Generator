import mongoose, { type InferSchemaType } from 'mongoose';

const propertySchema = new mongoose.Schema(
  {
    internalReference: { type: String, required: true, unique: true, trim: true },
    location: { type: String, required: true, trim: true, index: true },
    type: { type: String, trim: true, default: '' },
    rooms: { type: String, trim: true, default: '' },
    capacity: { type: String, trim: true, default: '' },
    mohreRegistration: { type: String, trim: true, default: '' },
    facilities: { type: String, trim: true, default: '' },
    washrooms: { type: String, trim: true, default: '' },
    kitchenDining: { type: String, trim: true, default: '' },
    ac: { type: String, trim: true, default: '' },
    laundry: { type: String, trim: true, default: '' },
    elevators: { type: String, trim: true, default: '' },
    prayerRoom: { type: String, trim: true, default: '' },
    firstAid: { type: String, trim: true, default: '' },
    utilityRoom: { type: String, trim: true, default: '' },
    includedServices: { type: String, trim: true, default: '' },
    commercialTerms: { type: String, trim: true, default: '' },
    availability: { type: String, trim: true, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  {
    timestamps: true,
    versionKey: 'version',
    optimisticConcurrency: true,
  },
);

export type PropertyDocument = InferSchemaType<typeof propertySchema> & {
  _id: mongoose.Types.ObjectId;
};
export const PropertyModel = mongoose.model('Property', propertySchema, 'properties');
