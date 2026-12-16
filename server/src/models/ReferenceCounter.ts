import mongoose, { type InferSchemaType } from 'mongoose';

const referenceCounterSchema = new mongoose.Schema(
  {
    _id: {
      type: String, // Format: PA-YYYY-MM
      required: true,
    },
    seq: {
      type: Number,
      required: true,
      default: 0,
    },
  },
  {
    timestamps: true,
  },
);

export type ReferenceCounterDocument = InferSchemaType<typeof referenceCounterSchema>;
export const ReferenceCounterModel = mongoose.model(
  'ReferenceCounter',
  referenceCounterSchema,
  'referenceCounters',
);

export function formatReferencePrefix(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `PA-${year}-${month}`;
}

export function formatReferenceNumber(prefix: string, seq: number): string {
  return `${prefix}-${String(seq).padStart(3, '0')}`;
}

/**
 * Atomically allocates the next sequential reference number (e.g. PA-2026-12-201).
 * Uses a single atomic findOneAndUpdate + $inc to prevent duplicates under concurrency.
 */
export async function allocateNextReferenceNumber(
  date: Date = new Date(),
  initialOffset: number = 0,
): Promise<string> {
  const prefix = formatReferencePrefix(date);

  if (initialOffset > 0) {
    // Ensure counter document exists at least at initialOffset before incrementing
    await ReferenceCounterModel.updateOne(
      { _id: prefix },
      { $setOnInsert: { seq: initialOffset } },
      { upsert: true },
    );
  }

  const counter = await ReferenceCounterModel.findOneAndUpdate(
    { _id: prefix },
    { $inc: { seq: 1 } },
    { new: true, upsert: true },
  );

  return formatReferenceNumber(prefix, counter.seq);
}
