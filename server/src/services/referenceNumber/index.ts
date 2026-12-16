import { env } from '../../config/env.js';
import {
  CompanySettingsModel,
  allocateNextReferenceNumber,
  formatReferencePrefix,
} from '../../models/index.js';

export async function generateUniqueReferenceNumber(
  proposalDate: Date = new Date(),
): Promise<string> {
  const prefix = formatReferencePrefix(proposalDate);
  let offset = prefix === 'PA-2026-12' ? env.DEFAULT_DEC2026_SEQUENCE_OFFSET : 0;

  const settings = await CompanySettingsModel.findOne({ singletonKey: 'default' })
    .select('legacySequenceOffsets')
    .lean();

  const offsets = settings?.legacySequenceOffsets as Record<string, number> | Map<string, number> | undefined;
  if (offsets) {
    const configured =
      offsets instanceof Map ? offsets.get(prefix) : offsets[prefix];
    if (typeof configured === 'number' && configured >= 0) {
      offset = configured;
    }
  }

  return allocateNextReferenceNumber(proposalDate, offset);
}
