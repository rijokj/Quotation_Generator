import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { logger } from '../config/logger.js';
import { QuotationModel } from '../models/index.js';

/**
 * Idempotent adapter ensuring Phase 3-5 quotations created before Phase 6
 * carry explicit schemaMode: 'legacy_manual' and currency: 'AED' without mutating content.
 */
async function migrateLegacyDrafts() {
  await connectDatabase();
  const result = await QuotationModel.updateMany(
    {
      $or: [
        { 'financials.schemaMode': { $exists: false } },
        { 'financials.currency': { $exists: false } },
      ],
    },
    {
      $set: {
        'financials.schemaMode': 'legacy_manual',
        'financials.currency': 'AED',
      },
    },
  );
  logger.info(
    { matched: result.matchedCount, modified: result.modifiedCount },
    'Legacy draft financial migration completed',
  );
  await disconnectDatabase();
}

migrateLegacyDrafts().catch(async (err) => {
  logger.error({ err }, 'Legacy draft migration failed');
  await disconnectDatabase();
  process.exit(1);
});
