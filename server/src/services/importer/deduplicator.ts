import { ClientModel, PropertyModel, QuotationModel } from '../../models/index.js';
import type { ParsedProposalResult } from './documentParser.js';

export interface StagedImportItem {
  itemId: string;
  pairKey: string;
  wordFilename: string;
  pdfFilename: string;
  parseSource: 'docx' | 'doc' | 'pdf';
  confidence: 'high' | 'medium' | 'low';
  warnings: string[];
  include: boolean;
  clientGroupId: string;
  propertyGroupId: string;
  stagedPdf: {
    storageProvider: 'gridfs' | 'r2' | 's3';
    storageKey: string;
    checksumSha256: string;
    pageCount: number;
    sizeBytes: number;
  } | null;
  parsed: ParsedProposalResult;
}

export interface ClientCluster {
  groupId: string;
  companyName: string;
  contactPersons: string[];
  matchedExistingClientId: string | null;
  matchedExistingCompanyName: string;
  quotationCount: number;
}

export interface PropertyCluster {
  groupId: string;
  suggestedInternalRef: string;
  location: string;
  plotNumber: string;
  type: string;
  rooms: string;
  capacity: string;
  mohreRegistration: string;
  washrooms: string;
  kitchenDining: string;
  ac: string;
  laundry: string;
  elevators: string;
  includedServices: string;
  commercialTerms: string;
  availability: string;
  matchedExistingPropertyId: string | null;
  matchedExistingInternalRef: string;
  quotationCount: number;
}

const LEGAL_SUFFIXES_RX =
  /\b(?:l\.?\s*l\.?\s*c\.?|fzco|fze|ltd\.?|limited|inc\.?|corp\.?|pjsc|est\.?|co\.?)\b/gi;

export function normalizeClientNameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(LEGAL_SUFFIXES_RX, ' ')
    .replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function compactKey(s: string): string {
  return s.replace(/\s+/g, '');
}

export function levenshteinSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;

  const dp: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return 1 - dp[b.length] / maxLen;
}

function isClientNameMatch(nameA: string, nameB: string): boolean {
  const normA = normalizeClientNameKey(nameA);
  const normB = normalizeClientNameKey(nameB);
  if (!normA || !normB) return false;
  if (compactKey(normA) === compactKey(normB)) return true;
  if (normA.length >= 5 && normB.length >= 5) {
    return levenshteinSimilarity(compactKey(normA), compactKey(normB)) >= 0.87;
  }
  return false;
}

function extractNumericCount(raw: string): string {
  const match = raw.replace(/,/g, '').match(/\b(\d+)\b/);
  return match ? match[1] : '';
}

function extractRoomsCount(roomsText: string, clusterItems: StagedImportItem[]): string {
  const fromField = extractNumericCount(roomsText);
  if (fromField && Number(fromField) > 0) return fromField;
  for (const it of clusterItems) {
    const texts = [
      it.parsed.titleBanner,
      it.parsed.subject,
      it.wordFilename,
      it.pdfFilename,
    ];
    for (const t of texts) {
      const m = (t ?? '').replace(/,/g, '').match(/\b(\d+)\s*rooms?\b/i);
      if (m && Number(m[1]) > 0) return m[1];
    }
  }
  return '';
}

function extractPaxCount(
  capacityText: string,
  roomsNumStr: string,
  clusterItems: StagedImportItem[],
): string {
  const cleanCap = capacityText.replace(/,/g, '').trim();
  if (cleanCap) {
    const perRoomMatch = cleanCap.match(/(\d+)\s*(?:persons?|pax|head)?\s*(?:per|\/)\s*room/i);
    if (perRoomMatch) {
      const perRoom = Number(perRoomMatch[1]);
      const roomsNum = Number(roomsNumStr);
      if (perRoom > 0 && roomsNum > 0) {
        return String(perRoom * roomsNum);
      }
    }
    const direct = extractNumericCount(cleanCap);
    if (direct && Number(direct) > 0) return direct;
  }

  for (const it of clusterItems) {
    const texts = [
      it.parsed.titleBanner,
      it.parsed.subject,
      it.wordFilename,
      it.pdfFilename,
    ];
    for (const t of texts) {
      const m = (t ?? '')
        .replace(/,/g, '')
        .match(/\b(\d+)\s*(?:pax|persons?|labou?rs?|people|head)\b/i);
      if (m && Number(m[1]) > 0) return m[1];
    }
  }
  return '';
}

function normalizeLocationKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b(?:dubai|uae|u\.a\.e|united arab emirates|freehold area)\b/gi, ' ')
    .replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizePlotKey(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function isPropertyMatch(
  a: { location: string; plotNumber: string; rooms: string; propertyType: string },
  b: { location: string; plotNumber: string; rooms: string; propertyType: string },
): boolean {
  const plotA = normalizePlotKey(a.plotNumber);
  const plotB = normalizePlotKey(b.plotNumber);
  if (plotA && plotB && plotA === plotB) return true;

  const locA = normalizeLocationKey(a.location);
  const locB = normalizeLocationKey(b.location);
  const roomsA = extractNumericCount(a.rooms);
  const roomsB = extractNumericCount(b.rooms);

  const locSimilar =
    compactKey(locA) === compactKey(locB) ||
    (locA.length >= 4 && locB.length >= 4 && levenshteinSimilarity(locA, locB) >= 0.84);

  if (!locSimilar) return false;

  // Same location AND same rooms count -> strong match!
  if (roomsA && roomsB) {
    return roomsA === roomsB;
  }
  // If both lack room counts, check property type similarity
  if (!roomsA && !roomsB) {
    return (
      !a.propertyType ||
      !b.propertyType ||
      normalizeClientNameKey(a.propertyType) === normalizeClientNameKey(b.propertyType)
    );
  }
  return false;
}

function splitAttentionNames(raw: string): string[] {
  return raw
    .split(/[/\n,;]+/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 2);
}

/**
 * Rebuilds Client clusters, Property clusters, and resolves duplicate Reference Numbers + Revisions
 * across all staged import items and existing MongoDB records.
 */
export async function analyzeAndDeduplicateSession(items: StagedImportItem[]): Promise<{
  items: StagedImportItem[];
  clientClusters: ClientCluster[];
  propertyClusters: PropertyCluster[];
}> {
  const [existingClients, existingProperties, existingQuotations] = await Promise.all([
    ClientModel.find({}).lean(),
    PropertyModel.find({}).lean(),
    QuotationModel.find({}).select('referenceNumber revision').lean(),
  ]);

  // 1. Deduplicate Clients
  const clientClusters: ClientCluster[] = [];
  const clientMap = new Map<string, ClientCluster>();

  for (const item of items) {
    const rawName = (item.parsed.client.name || 'Unknown Client').trim();
    const matchedDb = existingClients.find((c) => isClientNameMatch(rawName, c.companyName));

    let cluster: ClientCluster | undefined;
    if (matchedDb) {
      cluster = Array.from(clientMap.values()).find(
        (cl) => cl.matchedExistingClientId === String(matchedDb._id),
      );
      if (!cluster) {
        cluster = {
          groupId: `cli-db-${String(matchedDb._id)}`,
          companyName: matchedDb.companyName,
          contactPersons: matchedDb.contactPerson ? [matchedDb.contactPerson] : [],
          matchedExistingClientId: String(matchedDb._id),
          matchedExistingCompanyName: matchedDb.companyName,
          quotationCount: 0,
        };
        clientMap.set(cluster.groupId, cluster);
        clientClusters.push(cluster);
      }
    } else {
      cluster = clientClusters.find(
        (cl) => !cl.matchedExistingClientId && isClientNameMatch(rawName, cl.companyName),
      );
      if (!cluster) {
        cluster = {
          groupId: `cli-new-${clientClusters.length + 1}`,
          companyName: rawName,
          contactPersons: [],
          matchedExistingClientId: null,
          matchedExistingCompanyName: '',
          quotationCount: 0,
        };
        clientMap.set(cluster.groupId, cluster);
        clientClusters.push(cluster);
      }
    }

    cluster.quotationCount += 1;
    for (const contact of splitAttentionNames(item.parsed.client.attention)) {
      if (!cluster.contactPersons.some((p) => p.toLowerCase() === contact.toLowerCase())) {
        cluster.contactPersons.push(contact);
      }
    }
    item.clientGroupId = cluster.groupId;
  }

  // 2. Deduplicate Properties
  const propertyClusters: PropertyCluster[] = [];
  const usedInternalRefs = new Set(
    existingProperties.map((p) => p.internalReference.toUpperCase()),
  );
  let nextPropSeq = existingProperties.length + 1;

  const allocBasePropCode = () => {
    const code = `PA-PROP-${String(nextPropSeq++).padStart(3, '0')}`;
    return code;
  };

  for (const item of items) {
    const meta = item.parsed.property.meta;
    const itemSig = {
      location: item.parsed.property.location,
      plotNumber: meta.plotNumber,
      rooms: meta.rooms,
      propertyType: meta.propertyType,
    };

    const matchedDb = existingProperties.find((p) => {
      const dbPlot = (p.facilities ?? '').match(/plot\s*(?:no|number|#)?[:\s]*([a-z0-9-]+)/i)?.[1] ?? '';
      return isPropertyMatch(itemSig, {
        location: p.location ?? '',
        plotNumber: dbPlot,
        rooms: p.rooms ?? '',
        propertyType: p.type ?? '',
      });
    });

    let cluster: PropertyCluster | undefined;
    if (matchedDb) {
      cluster = propertyClusters.find(
        (pc) => pc.matchedExistingPropertyId === String(matchedDb._id),
      );
      if (!cluster) {
        cluster = {
          groupId: `prop-db-${String(matchedDb._id)}`,
          suggestedInternalRef: matchedDb.internalReference,
          location: matchedDb.location,
          plotNumber: meta.plotNumber,
          type: matchedDb.type || meta.propertyType,
          rooms: matchedDb.rooms || meta.rooms,
          capacity: matchedDb.capacity || meta.capacity,
          mohreRegistration: matchedDb.mohreRegistration || meta.mohreRegistration,
          washrooms: matchedDb.washrooms || meta.washrooms,
          kitchenDining: matchedDb.kitchenDining || meta.kitchenDining,
          ac: matchedDb.ac || meta.ac,
          laundry: matchedDb.laundry || meta.laundry,
          elevators: matchedDb.elevators || meta.elevators,
          includedServices: matchedDb.includedServices || meta.includedServices,
          commercialTerms: matchedDb.commercialTerms || meta.commercialTerms,
          availability: matchedDb.availability || meta.availability,
          matchedExistingPropertyId: String(matchedDb._id),
          matchedExistingInternalRef: matchedDb.internalReference,
          quotationCount: 0,
        };
        propertyClusters.push(cluster);
      }
    } else {
      cluster = propertyClusters.find(
        (pc) =>
          !pc.matchedExistingPropertyId &&
          isPropertyMatch(itemSig, {
            location: pc.location,
            plotNumber: pc.plotNumber,
            rooms: pc.rooms,
            propertyType: pc.type,
          }),
      );
      if (!cluster) {
        cluster = {
          groupId: `prop-new-${propertyClusters.length + 1}`,
          suggestedInternalRef: allocBasePropCode(),
          location: item.parsed.property.location,
          plotNumber: meta.plotNumber,
          type: meta.propertyType,
          rooms: meta.rooms,
          capacity: meta.capacity,
          mohreRegistration: meta.mohreRegistration,
          washrooms: meta.washrooms,
          kitchenDining: meta.kitchenDining,
          ac: meta.ac,
          laundry: meta.laundry,
          elevators: meta.elevators,
          includedServices: meta.includedServices,
          commercialTerms: meta.commercialTerms,
          availability: meta.availability,
          matchedExistingPropertyId: null,
          matchedExistingInternalRef: '',
          quotationCount: 0,
        };
        propertyClusters.push(cluster);
      } else {
        // Fill any missing details from another proposal for the same property
        if (!cluster.plotNumber && meta.plotNumber) cluster.plotNumber = meta.plotNumber;
        if (!cluster.type && meta.propertyType) cluster.type = meta.propertyType;
        if (!cluster.rooms && meta.rooms) cluster.rooms = meta.rooms;
        if (!cluster.capacity && meta.capacity) cluster.capacity = meta.capacity;
        if (!cluster.mohreRegistration && meta.mohreRegistration) {
          cluster.mohreRegistration = meta.mohreRegistration;
        }
        if (!cluster.washrooms && meta.washrooms) cluster.washrooms = meta.washrooms;
        if (!cluster.kitchenDining && meta.kitchenDining) cluster.kitchenDining = meta.kitchenDining;
        if (!cluster.ac && meta.ac) cluster.ac = meta.ac;
        if (!cluster.laundry && meta.laundry) cluster.laundry = meta.laundry;
        if (!cluster.elevators && meta.elevators) cluster.elevators = meta.elevators;
        if (!cluster.includedServices && meta.includedServices) {
          cluster.includedServices = meta.includedServices;
        }
        if (!cluster.commercialTerms && meta.commercialTerms) {
          cluster.commercialTerms = meta.commercialTerms;
        }
        if (!cluster.availability && meta.availability) cluster.availability = meta.availability;
      }
    }

    cluster.quotationCount += 1;
    item.propertyGroupId = cluster.groupId;
  }

  // Enrich new property internal references with room count and PAX/person count
  for (const cluster of propertyClusters) {
    if (cluster.matchedExistingPropertyId) continue;
    const clusterItems = items.filter((it) => it.propertyGroupId === cluster.groupId);
    const roomsNum = extractRoomsCount(cluster.rooms, clusterItems);
    const paxNum = extractPaxCount(cluster.capacity, roomsNum, clusterItems);

    const parts: string[] = [];
    if (roomsNum) parts.push(`${roomsNum} Rooms`);
    if (paxNum) parts.push(`${paxNum} PAX`);

    const baseCode = cluster.suggestedInternalRef;
    const preferred = parts.length > 0 ? `${baseCode} - ${parts.join(' / ')}` : baseCode;
    let candidate = preferred;
    let suffix = 2;
    while (usedInternalRefs.has(candidate.toUpperCase())) {
      candidate = `${preferred} (${suffix++})`;
    }
    usedInternalRefs.add(candidate.toUpperCase());
    cluster.suggestedInternalRef = candidate;
  }

  // 3. Resolve Reference Numbers & Revisions across DB + Batch
  const seenRefRevs = new Set(
    existingQuotations.map((q) => `${q.referenceNumber}::${q.revision}`),
  );
  let fallbackImpSeq = 1;

  for (const item of items) {
    let ref = item.parsed.referenceNumber.trim();
    if (!ref) {
      ref = `PA-IMP-${String(fallbackImpSeq++).padStart(3, '0')}`;
      item.parsed.referenceNumber = ref;
    }

    let rev = Math.max(0, Number(item.parsed.revision) || 0);
    while (seenRefRevs.has(`${ref}::${rev}`)) {
      rev += 1;
    }
    if (rev !== item.parsed.revision) {
      item.parsed.revision = rev;
      if (!item.warnings.some((w) => w.includes('Revision auto-incremented'))) {
        item.warnings.push(
          `Reference ${ref} already existed; assigned Revision Rev.${String(rev).padStart(2, '0')}`,
        );
      }
    }
    seenRefRevs.add(`${ref}::${rev}`);
  }

  return { items, clientClusters, propertyClusters };
}
