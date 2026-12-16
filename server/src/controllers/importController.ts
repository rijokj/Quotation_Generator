import crypto from 'node:crypto';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { BRAND_TOKEN_VERSION } from '@phoenix/document-template/tokens';
import { AppError } from '../middleware/errorHandler.js';
import {
  AuditLogModel,
  ClientModel,
  CompanySettingsModel,
  ImportSessionModel,
  PropertyModel,
  QuotationModel,
  ReferenceCounterModel,
  SenderProfileModel,
} from '../models/index.js';
import {
  analyzeAndDeduplicateSession,
  type ClientCluster,
  type PropertyCluster,
  type StagedImportItem,
} from '../services/importer/deduplicator.js';
import {
  extractPropertyAttributesFromFeatures,
  parseDocProposal,
  parseDocxProposal,
  parsePdfProposal,
  type ParsedProposalResult,
} from '../services/importer/documentParser.js';
import { extractStructuredFinancialsFromFeatures } from '../services/importer/financialExtractor.js';
import { inspectPdfBuffer } from '../services/pdf/pdfInspector.js';
import { getStorageProvider } from '../services/storage/index.js';

function buildPairKey(filename: string): string {
  const base = path.basename(filename, path.extname(filename));
  return base
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function toPlainSessionLists(session: unknown): {
  items: StagedImportItem[];
  clientClusters: ClientCluster[];
  propertyClusters: PropertyCluster[];
} {
  const obj =
    session && typeof (session as { toObject?: () => Record<string, unknown> }).toObject === 'function'
      ? (session as { toObject: () => Record<string, unknown> }).toObject()
      : (session as Record<string, unknown>);
  return {
    items: ((obj.items ?? []) as StagedImportItem[]).map((it) => ({ ...it })),
    clientClusters: ((obj.clientClusters ?? []) as ClientCluster[]).map((c) => ({ ...c })),
    propertyClusters: ((obj.propertyClusters ?? []) as PropertyCluster[]).map((p) => ({ ...p })),
  };
}

function getFileExt(filename: string): '.docx' | '.doc' | '.pdf' | '' {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.docx' || ext === '.doc' || ext === '.pdf') return ext;
  return '';
}

function serializeSession(session: Record<string, unknown>) {
  const items = (session.items ?? []) as StagedImportItem[];
  const clientClusters = (session.clientClusters ?? []) as ClientCluster[];
  const propertyClusters = (session.propertyClusters ?? []) as PropertyCluster[];

  const highCount = items.filter((i) => i.confidence === 'high').length;
  const mediumCount = items.filter((i) => i.confidence === 'medium').length;
  const lowCount = items.filter((i) => i.confidence === 'low').length;
  const pairedCount = items.filter((i) => Boolean(i.wordFilename && i.pdfFilename)).length;

  return {
    id: String(session._id),
    status: session.status,
    stats: {
      totalItems: items.length,
      includedItems: items.filter((i) => i.include).length,
      pairedWordAndPdf: pairedCount,
      highConfidence: highCount,
      mediumConfidence: mediumCount,
      lowConfidence: lowCount,
      totalClientClusters: clientClusters.length,
      newClientsToCreate: clientClusters.filter((c) => !c.matchedExistingClientId).length,
      existingClientsMatched: clientClusters.filter((c) => Boolean(c.matchedExistingClientId)).length,
      totalPropertyClusters: propertyClusters.length,
      newPropertiesToCreate: propertyClusters.filter((p) => !p.matchedExistingPropertyId).length,
      existingPropertiesMatched: propertyClusters.filter((p) => Boolean(p.matchedExistingPropertyId)).length,
    },
    items,
    clientClusters,
    propertyClusters,
    commitSummary: session.commitSummary ?? null,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
  };
}

export async function createImportSession(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const session = await ImportSessionModel.create({
      createdBy: req.user.id,
      status: 'staging',
      items: [],
      clientClusters: [],
      propertyClusters: [],
    });

    res.status(201).json({ session: serializeSession(session.toObject() as Record<string, unknown>) });
  } catch (err) {
    next(err);
  }
}

export async function getImportSession(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const session = await ImportSessionModel.findById(req.params.id).lean();
    if (!session) {
      throw new AppError(404, 'IMPORT_SESSION_NOT_FOUND', 'Import session not found');
    }

    if (String(session.createdBy) !== req.user.id && req.user.role !== 'admin') {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this import session');
    }

    res.json({ session: serializeSession(session as Record<string, unknown>) });
  } catch (err) {
    next(err);
  }
}

export async function uploadImportChunk(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const session = await ImportSessionModel.findById(req.params.id);
    if (!session) {
      throw new AppError(404, 'IMPORT_SESSION_NOT_FOUND', 'Import session not found');
    }
    if (String(session.createdBy) !== req.user.id && req.user.role !== 'admin') {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this import session');
    }
    if (session.status !== 'staging') {
      throw new AppError(409, 'IMPORT_ALREADY_COMMITTED', 'This import session has already been committed');
    }

    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (files.length === 0) {
      throw new AppError(400, 'NO_FILES_UPLOADED', 'Upload at least one .doc, .docx, or .pdf file');
    }

    // Group uploaded files in this chunk by normalized basename
    const chunkGroups = new Map<
      string,
      {
        pairKey: string;
        wordFile?: Express.Multer.File;
        pdfFile?: Express.Multer.File;
      }
    >();

    for (const file of files) {
      const baseName = path.basename(file.originalname);
      // Skip Word temporary lock files (~$...), ~WRL*, and dotfiles
      if (baseName.startsWith('~$') || baseName.startsWith('~WRL') || baseName.startsWith('.')) {
        continue;
      }
      const ext = getFileExt(file.originalname);
      if (!ext) continue;
      const pairKey = buildPairKey(file.originalname);
      const group = chunkGroups.get(pairKey) ?? { pairKey };
      if (ext === '.docx' || (ext === '.doc' && !group.wordFile)) {
        group.wordFile = file;
      } else if (ext === '.pdf') {
        group.pdfFile = file;
      }
      chunkGroups.set(pairKey, group);
    }

    const { items: existingItems } = toPlainSessionLists(session);
    const storage = getStorageProvider();

    for (const group of chunkGroups.values()) {
      let stagedPdf: StagedImportItem['stagedPdf'] = null;
      let pdfFilename = '';

      if (group.pdfFile) {
        pdfFilename = path.basename(group.pdfFile.originalname);
        const inspection = inspectPdfBuffer(group.pdfFile.buffer);
        const stored = await storage.putObject({
          keyHint: `imports/${session._id.toString()}/${crypto.randomUUID()}-${pdfFilename}`,
          buffer: group.pdfFile.buffer,
          contentType: 'application/pdf',
          metadata: {
            importSessionId: session._id.toString(),
            originalFilename: pdfFilename,
          },
        });
        stagedPdf = {
          storageProvider: stored.provider,
          storageKey: stored.storageKey,
          checksumSha256: stored.checksumSha256,
          pageCount: Math.max(1, inspection.pageCount),
          sizeBytes: stored.sizeBytes,
        };
      }

      const wordFilename = group.wordFile ? path.basename(group.wordFile.originalname) : '';

      // Check if an item with the same pairKey was already uploaded in an earlier chunk
      const existingIdx = existingItems.findIndex((it) => it.pairKey === group.pairKey);

      let parsed: ParsedProposalResult | null = null;
      const parseErrors: string[] = [];

      if (group.wordFile) {
        const ext = getFileExt(group.wordFile.originalname);
        try {
          parsed =
            ext === '.docx'
              ? await parseDocxProposal(group.wordFile.buffer, wordFilename)
              : await parseDocProposal(group.wordFile.buffer, wordFilename);
        } catch (err) {
          parseErrors.push(
            `Word parse error (${wordFilename}): ${err instanceof Error ? err.message : 'failed'}`,
          );
        }
      }

      // If no Word file or Word parse returned low-quality empty fields, try PDF extraction
      if ((!parsed || (parsed.features.length === 0 && parsed.confidence === 'low')) && group.pdfFile) {
        try {
          const pdfParsed = await parsePdfProposal(group.pdfFile.buffer, pdfFilename);
          if (!parsed || pdfParsed.features.length > parsed.features.length) {
            parsed = pdfParsed;
          }
        } catch (err) {
          parseErrors.push(
            `PDF parse error (${pdfFilename}): ${err instanceof Error ? err.message : 'failed'}`,
          );
        }
      }

      if (!parsed) {
        const fallbackName = wordFilename || pdfFilename || group.pairKey;
        parsed = {
          parseSource: group.wordFile ? 'doc' : 'pdf',
          confidence: 'low',
          warnings: [...parseErrors, 'Could not automatically parse document structure; review manually.'],
          type: /sale/i.test(fallbackName) ? 'sale' : 'rental',
          referenceNumber: '',
          revision: 0,
          proposalDateIso: new Date().toISOString().slice(0, 10),
          titleBanner: 'Proposal',
          subject: fallbackName.replace(/\.[^.]+$/, ''),
          client: { name: 'Unknown Client', attention: '' },
          property: {
            location: 'Dubai, UAE',
            meta: extractPropertyAttributesFromFeatures([], '', ''),
          },
          table2Title: '',
          table2Headers: ['Feature', 'Details'],
          features: [],
          paragraphs: {
            utilities: '',
            availabilityLine: '',
            closing: '',
            amenitiesTitle: '',
            amenitySubsections: [],
          },
          senders: [],
        };
      } else if (parseErrors.length > 0) {
        parsed.warnings.push(...parseErrors);
      }

      if (existingIdx !== -1) {
        const prev = existingItems[existingIdx];
        if (stagedPdf) {
          prev.stagedPdf = stagedPdf;
          prev.pdfFilename = pdfFilename;
        }
        if (wordFilename) {
          prev.wordFilename = wordFilename;
          prev.parsed = parsed;
          prev.parseSource = parsed.parseSource;
          prev.confidence = parsed.confidence;
          prev.warnings = parsed.warnings;
        }
      } else {
        existingItems.push({
          itemId: crypto.randomUUID(),
          pairKey: group.pairKey,
          wordFilename,
          pdfFilename,
          parseSource: parsed.parseSource,
          confidence: parsed.confidence,
          warnings: parsed.warnings,
          include: true,
          clientGroupId: 'pending',
          propertyGroupId: 'pending',
          stagedPdf,
          parsed,
        });
      }
    }

    const analyzed = await analyzeAndDeduplicateSession(existingItems);
    session.set('items', analyzed.items);
    session.set('clientClusters', analyzed.clientClusters);
    session.set('propertyClusters', analyzed.propertyClusters);
    await session.save();

    res.json({ session: serializeSession(session.toObject() as Record<string, unknown>) });
  } catch (err) {
    next(err);
  }
}

const patchSessionSchema = z.object({
  itemUpdates: z
    .array(
      z.object({
        itemId: z.string(),
        include: z.boolean().optional(),
        referenceNumber: z.string().trim().optional(),
        revision: z.number().int().min(0).optional(),
        type: z.enum(['rental', 'sale']).optional(),
        clientName: z.string().trim().optional(),
        propertyLocation: z.string().trim().optional(),
        clientGroupId: z.string().optional(),
        propertyGroupId: z.string().optional(),
      }),
    )
    .optional(),
  mergeClientGroups: z
    .object({
      sourceGroupId: z.string(),
      targetGroupId: z.string(),
    })
    .optional(),
  linkClientToExisting: z
    .object({
      groupId: z.string(),
      existingClientId: z.string().nullable(),
    })
    .optional(),
  mergePropertyGroups: z
    .object({
      sourceGroupId: z.string(),
      targetGroupId: z.string(),
    })
    .optional(),
  linkPropertyToExisting: z
    .object({
      groupId: z.string(),
      existingPropertyId: z.string().nullable(),
    })
    .optional(),
  updatePropertyCluster: z
    .object({
      groupId: z.string(),
      suggestedInternalRef: z.string().trim().min(1),
    })
    .optional(),
  reanalyze: z.boolean().optional(),
});

function recomputeClusterCounts(
  items: StagedImportItem[],
  clientClusters: ClientCluster[],
  propertyClusters: PropertyCluster[],
) {
  const cCounts = new Map<string, number>();
  const pCounts = new Map<string, number>();
  for (const it of items) {
    cCounts.set(it.clientGroupId, (cCounts.get(it.clientGroupId) ?? 0) + 1);
    pCounts.set(it.propertyGroupId, (pCounts.get(it.propertyGroupId) ?? 0) + 1);
  }
  return {
    clientClusters: clientClusters
      .map((c) => ({ ...c, quotationCount: cCounts.get(c.groupId) ?? 0 }))
      .filter((c) => c.quotationCount > 0),
    propertyClusters: propertyClusters
      .map((p) => ({ ...p, quotationCount: pCounts.get(p.groupId) ?? 0 }))
      .filter((p) => p.quotationCount > 0),
  };
}

export async function updateImportSession(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const session = await ImportSessionModel.findById(req.params.id);
    if (!session) {
      throw new AppError(404, 'IMPORT_SESSION_NOT_FOUND', 'Import session not found');
    }
    if (String(session.createdBy) !== req.user.id && req.user.role !== 'admin') {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this import session');
    }
    if (session.status !== 'staging') {
      throw new AppError(409, 'IMPORT_ALREADY_COMMITTED', 'Committed import sessions cannot be modified');
    }

    const payload = patchSessionSchema.parse(req.body);
    let { items, clientClusters, propertyClusters } = toPlainSessionLists(session);

    if (payload.itemUpdates) {
      for (const upd of payload.itemUpdates) {
        const target = items.find((i) => i.itemId === upd.itemId);
        if (!target) continue;
        if (upd.include !== undefined) target.include = upd.include;
        if (upd.referenceNumber !== undefined) target.parsed.referenceNumber = upd.referenceNumber;
        if (upd.revision !== undefined) target.parsed.revision = upd.revision;
        if (upd.type !== undefined) target.parsed.type = upd.type;
        if (upd.clientName !== undefined) target.parsed.client.name = upd.clientName;
        if (upd.propertyLocation !== undefined) {
          target.parsed.property.location = upd.propertyLocation;
        }
        if (upd.clientGroupId !== undefined) target.clientGroupId = upd.clientGroupId;
        if (upd.propertyGroupId !== undefined) target.propertyGroupId = upd.propertyGroupId;
      }
    }

    if (payload.mergeClientGroups) {
      const { sourceGroupId, targetGroupId } = payload.mergeClientGroups;
      if (sourceGroupId !== targetGroupId) {
        const sourceCluster = clientClusters.find((c) => c.groupId === sourceGroupId);
        const targetCluster = clientClusters.find((c) => c.groupId === targetGroupId);
        if (sourceCluster && targetCluster) {
          for (const it of items) {
            if (it.clientGroupId === sourceGroupId) it.clientGroupId = targetGroupId;
          }
          for (const cp of sourceCluster.contactPersons) {
            if (!targetCluster.contactPersons.includes(cp)) {
              targetCluster.contactPersons.push(cp);
            }
          }
        }
      }
    }

    if (payload.linkClientToExisting) {
      const cluster = clientClusters.find((c) => c.groupId === payload.linkClientToExisting!.groupId);
      if (cluster) {
        if (payload.linkClientToExisting.existingClientId) {
          const existing = await ClientModel.findById(
            payload.linkClientToExisting.existingClientId,
          ).lean();
          if (!existing) {
            throw new AppError(404, 'CLIENT_NOT_FOUND', 'Selected existing client not found');
          }
          cluster.matchedExistingClientId = String(existing._id);
          cluster.matchedExistingCompanyName = existing.companyName;
          cluster.companyName = existing.companyName;
        } else {
          cluster.matchedExistingClientId = null;
          cluster.matchedExistingCompanyName = '';
        }
      }
    }

    if (payload.mergePropertyGroups) {
      const { sourceGroupId, targetGroupId } = payload.mergePropertyGroups;
      if (sourceGroupId !== targetGroupId) {
        for (const it of items) {
          if (it.propertyGroupId === sourceGroupId) it.propertyGroupId = targetGroupId;
        }
      }
    }

    if (payload.linkPropertyToExisting) {
      const cluster = propertyClusters.find(
        (p) => p.groupId === payload.linkPropertyToExisting!.groupId,
      );
      if (cluster) {
        if (payload.linkPropertyToExisting.existingPropertyId) {
          const existing = await PropertyModel.findById(
            payload.linkPropertyToExisting.existingPropertyId,
          ).lean();
          if (!existing) {
            throw new AppError(404, 'PROPERTY_NOT_FOUND', 'Selected existing property not found');
          }
          cluster.matchedExistingPropertyId = String(existing._id);
          cluster.matchedExistingInternalRef = existing.internalReference;
          cluster.location = existing.location;
        } else {
          cluster.matchedExistingPropertyId = null;
          cluster.matchedExistingInternalRef = '';
        }
      }
    }

    if (payload.updatePropertyCluster) {
      const cluster = propertyClusters.find(
        (p) => p.groupId === payload.updatePropertyCluster!.groupId,
      );
      if (cluster) {
        cluster.suggestedInternalRef = payload.updatePropertyCluster.suggestedInternalRef;
      }
    }

    if (payload.reanalyze) {
      const analyzed = await analyzeAndDeduplicateSession(items);
      items = analyzed.items;
      clientClusters = analyzed.clientClusters;
      propertyClusters = analyzed.propertyClusters;
    } else {
      const counts = recomputeClusterCounts(items, clientClusters, propertyClusters);
      clientClusters = counts.clientClusters;
      propertyClusters = counts.propertyClusters;
    }

    session.set('items', items);
    session.set('clientClusters', clientClusters);
    session.set('propertyClusters', propertyClusters);
    await session.save();

    res.json({ session: serializeSession(session.toObject() as Record<string, unknown>) });
  } catch (err) {
    next(err);
  }
}

const commitSessionSchema = z.object({
  importedStatus: z.enum(['draft', 'generated', 'sent', 'archived']).default('generated'),
});

export async function commitImportSession(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const session = await ImportSessionModel.findById(req.params.id);
    if (!session) {
      throw new AppError(404, 'IMPORT_SESSION_NOT_FOUND', 'Import session not found');
    }
    if (String(session.createdBy) !== req.user.id && req.user.role !== 'admin') {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this import session');
    }
    if (session.status !== 'staging') {
      throw new AppError(409, 'IMPORT_ALREADY_COMMITTED', 'This import session has already been committed');
    }

    const payload = commitSessionSchema.parse(req.body ?? {});
    const plain = toPlainSessionLists(session);
    const items = plain.items.filter((i) => i.include);
    if (items.length === 0) {
      throw new AppError(400, 'NO_ITEMS_SELECTED', 'Select at least one quotation to import');
    }

    const clientClusters = plain.clientClusters;
    const propertyClusters = plain.propertyClusters;

    const [settings, defaultSenders] = await Promise.all([
      CompanySettingsModel.findOne({ singletonKey: 'default' })
        .select('brandTokens defaultVatRate')
        .lean(),
      SenderProfileModel.find({ isActive: true }).limit(2).lean(),
    ]);

    // 1. Create or link Client documents
    const resolvedClientMap = new Map<string, { id: string; companyName: string }>();
    let clientsCreated = 0;
    let clientsLinked = 0;

    for (const cluster of clientClusters) {
      const used = items.some((i) => i.clientGroupId === cluster.groupId);
      if (!used) continue;

      if (cluster.matchedExistingClientId) {
        resolvedClientMap.set(cluster.groupId, {
          id: cluster.matchedExistingClientId,
          companyName: cluster.matchedExistingCompanyName || cluster.companyName,
        });
        clientsLinked += 1;
      } else {
        const created = await ClientModel.create({
          companyName: cluster.companyName || 'Imported Client',
          contactPerson: cluster.contactPersons.join(' / '),
          internalNotes: 'Created automatically via Bulk Quotation Import',
          createdBy: req.user.id,
          updatedBy: req.user.id,
        });
        resolvedClientMap.set(cluster.groupId, {
          id: created._id.toString(),
          companyName: created.companyName,
        });
        clientsCreated += 1;
      }
    }

    // 2. Create or link Property documents
    const resolvedPropertyMap = new Map<
      string,
      { id: string; internalReference: string; location: string }
    >();
    let propertiesCreated = 0;
    let propertiesLinked = 0;

    for (const cluster of propertyClusters) {
      const used = items.some((i) => i.propertyGroupId === cluster.groupId);
      if (!used) continue;

      if (cluster.matchedExistingPropertyId) {
        resolvedPropertyMap.set(cluster.groupId, {
          id: cluster.matchedExistingPropertyId,
          internalReference: cluster.matchedExistingInternalRef || cluster.suggestedInternalRef,
          location: cluster.location,
        });
        propertiesLinked += 1;
      } else {
        let internalRef = cluster.suggestedInternalRef;
        // Ensure unique internalReference
        const dup = await PropertyModel.findOne({ internalReference: internalRef }).select('_id').lean();
        if (dup) {
          internalRef = `${internalRef}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        }

        const facilitiesNotes = cluster.plotNumber ? `Plot Number: ${cluster.plotNumber}` : '';
        const created = await PropertyModel.create({
          internalReference: internalRef,
          location: cluster.location || 'Dubai, UAE',
          type: cluster.type || '',
          rooms: cluster.rooms || '',
          capacity: cluster.capacity || '',
          mohreRegistration: cluster.mohreRegistration || '',
          facilities: facilitiesNotes,
          washrooms: cluster.washrooms || '',
          kitchenDining: cluster.kitchenDining || '',
          ac: cluster.ac || '',
          laundry: cluster.laundry || '',
          elevators: cluster.elevators || '',
          includedServices: cluster.includedServices || '',
          commercialTerms: cluster.commercialTerms || '',
          availability: cluster.availability || '',
          createdBy: req.user.id,
          updatedBy: req.user.id,
        });
        resolvedPropertyMap.set(cluster.groupId, {
          id: created._id.toString(),
          internalReference: created.internalReference,
          location: created.location,
        });
        propertiesCreated += 1;
      }
    }

    // 3. Create Quotation records and track max sequence per PA-YYYY-MM prefix
    const maxSeqByPrefix = new Map<string, number>();
    let quotationsCreated = 0;
    let pdfsAttached = 0;

    const existingSet = new Set(
      (await QuotationModel.find({}).select('referenceNumber revision').lean()).map(
        (q) => `${q.referenceNumber}::${q.revision}`,
      ),
    );

    const fallbackSender =
      defaultSenders.length > 0
        ? [{ senderId: defaultSenders[0]._id, name: defaultSenders[0].name, mobile: defaultSenders[0].mobile, title: defaultSenders[0].title ?? '' }]
        : [{ name: 'Phoenix Aura Properties LLC', mobile: '+971 55 651 2163', title: '' }];

    for (const item of items) {
      const clientLink = resolvedClientMap.get(item.clientGroupId);
      const propertyLink = resolvedPropertyMap.get(item.propertyGroupId);
      const p = item.parsed;

      let ref = p.referenceNumber.trim() || `PA-IMP-${quotationsCreated + 1}`;
      let rev = Math.max(0, Number(p.revision) || 0);
      while (existingSet.has(`${ref}::${rev}`)) {
        rev += 1;
      }
      existingSet.add(`${ref}::${rev}`);

      const seqMatch = ref.match(/^(PA-\d{4}-\d{2})-(\d+)$/i);
      if (seqMatch) {
        const prefix = seqMatch[1].toUpperCase();
        const num = Number(seqMatch[2]);
        if (Number.isFinite(num)) {
          maxSeqByPrefix.set(prefix, Math.max(maxSeqByPrefix.get(prefix) ?? 0, num));
        }
      }

      const status =
        item.stagedPdf !== null
          ? payload.importedStatus
          : payload.importedStatus === 'generated'
            ? 'draft'
            : payload.importedStatus;

      const senders =
        p.senders && p.senders.length > 0
          ? p.senders.map((s) => ({
              senderId: null,
              name: s.name,
              mobile: s.mobile || '+971 55 651 2163',
              title: s.title ?? '',
            }))
          : fallbackSender;

      await QuotationModel.create({
        referenceNumber: ref,
        revision: rev,
        type: p.type,
        status,
        templateVersion: 1,
        brandTokenVersion: settings?.brandTokens?.version ?? BRAND_TOKEN_VERSION,
        sourceClientId: clientLink?.id ?? null,
        client: {
          name: p.client.name || clientLink?.companyName || 'Imported Client',
          attention: p.client.attention || '',
        },
        sourcePropertyId: propertyLink?.id ?? null,
        property: {
          internalReference: propertyLink?.internalReference ?? '',
          location: p.property.location || propertyLink?.location || 'Dubai, UAE',
        },
        proposalDate: new Date(`${p.proposalDateIso}T00:00:00Z`),
        titleBanner: p.titleBanner,
        subject: p.subject,
        table2Title: p.table2Title || '',
        table2Headers: p.table2Headers,
        features:
          p.features.length > 0
            ? p.features
            : [{ label: 'Property Location', value: p.property.location, order: 1, isVisible: true }],
        paragraphs: {
          utilities: p.paragraphs.utilities || '',
          availabilityLine: p.paragraphs.availabilityLine || '',
          closing: p.paragraphs.closing || '',
          amenitiesTitle: p.paragraphs.amenitiesTitle || '',
          amenitySubsections: p.paragraphs.amenitySubsections ?? [],
        },
        financials: extractStructuredFinancialsFromFeatures(
          p.type,
          p.features,
          settings?.defaultVatRate ?? 5,
        ),
        senders,
        layout: {
          paperSize: 'A4',
          orientation: 'portrait',
          smartFit: true,
          layoutMode: 'standard',
          fontScale: 1.0,
        },
        ...(item.stagedPdf
          ? {
              pdf: {
                storageProvider: item.stagedPdf.storageProvider,
                storageKey: item.stagedPdf.storageKey,
                checksumSha256: item.stagedPdf.checksumSha256,
                pageCount: item.stagedPdf.pageCount,
                sizeBytes: item.stagedPdf.sizeBytes,
                overflowWarned: false,
                generatedAt: new Date(),
              },
            }
          : {}),
        createdBy: req.user.id,
        updatedBy: req.user.id,
      });

      quotationsCreated += 1;
      if (item.stagedPdf) pdfsAttached += 1;
    }

    // 4. Advance ReferenceCounter prefixes to prevent future collisions
    for (const [prefix, maxSeq] of maxSeqByPrefix.entries()) {
      await ReferenceCounterModel.findOneAndUpdate(
        { _id: prefix },
        { $max: { seq: maxSeq } },
        { upsert: true },
      );
    }

    const commitSummary = {
      quotationsCreated,
      pdfsAttached,
      clientsCreated,
      clientsLinked,
      propertiesCreated,
      propertiesLinked,
      committedAt: new Date().toISOString(),
    };

    session.status = 'committed';
    session.set('commitSummary', commitSummary);
    await session.save();

    await AuditLogModel.create({
      actorId: req.user.id,
      actorEmail: req.user.email,
      action: 'bulk_import.committed',
      entityType: 'quotation',
      entityId: session._id.toString(),
      correlationId: req.id ? String(req.id) : '',
      metadata: commitSummary,
    });

    res.json({
      summary: commitSummary,
      session: serializeSession(session.toObject() as Record<string, unknown>),
    });
  } catch (err) {
    next(err);
  }
}
