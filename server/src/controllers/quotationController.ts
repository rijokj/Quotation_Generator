import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { sanitizeRichTextHtml } from '@phoenix/document-template';
import { BRAND_TOKEN_VERSION } from '@phoenix/document-template/tokens';
import { AppError } from '../middleware/errorHandler.js';
import {
  AuditLogModel,
  CompanySettingsModel,
  DocumentAssetModel,
  QuotationModel,
  QuotationTemplateModel,
} from '../models/index.js';
import {
  canAccessQuotation,
  buildQuotationVisibilityFilter,
  getEmployeeVisibilityScope,
} from '../services/permissions/quotationScope.js';
import {
  computeAuthoritativeFinancials,
  financialsPayloadSchema,
  serializeFinancialsForJson,
} from '../services/calculations/index.js';
import { generateUniqueReferenceNumber } from '../services/referenceNumber/index.js';

const featureRowInputSchema = z.object({
  label: z.string().trim().min(1, 'Feature label is required'),
  value: z.string().trim().default(''),
  order: z.number().int().min(0).optional(),
  isVisible: z.boolean().default(true),
});

const amenitySubsectionInputSchema = z.object({
  heading: z.string().trim().min(1, 'Subsection heading is required'),
  items: z.array(z.string().trim().min(1)).default([]),
});

const paragraphLocationSchema = z.enum([
  'after_table1',
  'after_table2',
  'before_signature',
  'after_signature',
]);

const paragraphAlignSchema = z.enum(['left', 'center', 'right', 'justify']);

const paragraphStyleInputSchema = z.object({
  visible: z.boolean().optional(),
  align: paragraphAlignSchema.optional(),
  fontFamily: z.enum(['body', 'strong']).optional(),
  fontSizePt: z.number().min(6).max(20).optional().nullable(),
  lineHeight: z.number().min(1).max(2.5).optional(),
  indentLeftPt: z.number().min(0).max(72).optional(),
  marginTopPt: z.number().min(0).max(48).optional().nullable(),
  marginBottomPt: z.number().min(0).max(48).optional().nullable(),
  boxStyle: z.enum(['none', 'tint', 'accent_left', 'bordered']).optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
});

const customParagraphInputSchema = z.object({
  id: z.string().trim().min(1),
  title: z.string().optional().default(''),
  content: z.string().optional().default(''),
  location: paragraphLocationSchema.default('after_table2'),
  align: paragraphAlignSchema.default('left'),
  order: z.number().default(50),
  style: paragraphStyleInputSchema.optional(),
});

const senderInputSchema = z.object({
  senderId: z.string().optional().nullable(),
  name: z.string().trim().min(1, 'Signatory name is required'),
  mobile: z.string().trim().min(5, 'Signatory mobile is required'),
  title: z.string().trim().optional().default(''),
});

const baseQuotationPayloadSchema = z.object({
  referenceNumber: z.string().trim().max(64).optional(),
  type: z.enum(['rental', 'sale']),
  proposalDate: z.coerce.date().default(() => new Date()),
  sourceClientId: z.string().optional().nullable(),
  client: z.object({
    name: z.string().trim().min(1, 'Client name is required'),
    attention: z.string().trim().default(''),
    email: z.string().trim().optional().default(''),
    phone: z.string().trim().optional().default(''),
    address: z.string().trim().optional().default(''),
  }),
  sourcePropertyId: z.string().optional().nullable(),
  property: z.object({
    internalReference: z.string().trim().optional().default(''),
    location: z.string().trim().min(1, 'Property location is required'),
  }),
  titleBanner: z.string().trim().min(1, 'Proposal banner title is required'),
  subject: z.string().trim().min(1, 'Subject is required'),
  table2Title: z.string().trim().optional().default(''),
  table2Headers: z
    .tuple([z.string().trim().min(1), z.string().trim().min(1)])
    .default(['Feature', 'Details']),
  features: z.array(featureRowInputSchema).min(1, 'At least one feature row is required'),
  paragraphs: z
    .object({
      utilities: z.string().optional().default(''),
      availabilityLine: z.string().optional().default(''),
      closing: z.string().optional().default(''),
      amenitiesTitle: z.string().optional().default(''),
      amenitySubsections: z.array(amenitySubsectionInputSchema).optional().default([]),
      locations: z
        .object({
          utilities: paragraphLocationSchema.optional(),
          amenities: paragraphLocationSchema.optional(),
          availabilityLine: paragraphLocationSchema.optional(),
          closing: paragraphLocationSchema.optional(),
        })
        .optional(),
      orders: z
        .object({
          utilities: z.number().optional(),
          amenities: z.number().optional(),
          availabilityLine: z.number().optional(),
          closing: z.number().optional(),
        })
        .optional(),
      styles: z
        .object({
          utilities: paragraphStyleInputSchema.optional(),
          amenities: paragraphStyleInputSchema.optional(),
          availabilityLine: paragraphStyleInputSchema.optional(),
          closing: paragraphStyleInputSchema.optional(),
        })
        .optional(),
      customParagraphs: z.array(customParagraphInputSchema).optional().default([]),
    })
    .default({}),
  senders: z.array(senderInputSchema).min(1, 'Select at least one sender signatory'),
  financials: financialsPayloadSchema.optional(),
  layout: z
    .object({
      paperSize: z.literal('A4').default('A4'),
      orientation: z.literal('portrait').default('portrait'),
      smartFit: z.boolean().default(true),
      layoutMode: z.enum(['standard', 'compact']).default('standard'),
      fontScale: z.number().min(0.6).max(1.5).default(1.0),
    })
    .default({}),
});

const createQuotationSchema = baseQuotationPayloadSchema;

const updateQuotationSchema = baseQuotationPayloadSchema.extend({
  version: z.number().int().min(0, 'Optimistic lock version is required'),
});

function normalizeOrderedFeatures(features: Array<z.infer<typeof featureRowInputSchema>>) {
  return features.map((row, idx) => ({
    label: row.label,
    value: row.value,
    order: typeof row.order === 'number' ? row.order : idx + 1,
    isVisible: row.isVisible,
  }));
}

function cleanStyleConfig(
  style: z.infer<typeof paragraphStyleInputSchema> | undefined,
) {
  if (!style) return undefined;
  return {
    ...(style.visible !== undefined ? { visible: style.visible } : {}),
    ...(style.align !== undefined ? { align: style.align } : {}),
    ...(style.fontFamily !== undefined ? { fontFamily: style.fontFamily } : {}),
    ...(typeof style.fontSizePt === 'number' ? { fontSizePt: style.fontSizePt } : {}),
    ...(typeof style.lineHeight === 'number' ? { lineHeight: style.lineHeight } : {}),
    ...(typeof style.indentLeftPt === 'number' ? { indentLeftPt: style.indentLeftPt } : {}),
    ...(typeof style.marginTopPt === 'number' ? { marginTopPt: style.marginTopPt } : {}),
    ...(typeof style.marginBottomPt === 'number' ? { marginBottomPt: style.marginBottomPt } : {}),
    ...(style.boxStyle !== undefined ? { boxStyle: style.boxStyle } : {}),
    ...(style.bold !== undefined ? { bold: style.bold } : {}),
    ...(style.italic !== undefined ? { italic: style.italic } : {}),
    ...(style.underline !== undefined ? { underline: style.underline } : {}),
  };
}

function sanitizeParagraphsPayload(
  paragraphs: z.infer<typeof baseQuotationPayloadSchema>['paragraphs'],
) {
  const styles = paragraphs.styles
    ? {
        ...(paragraphs.styles.utilities
          ? { utilities: cleanStyleConfig(paragraphs.styles.utilities) }
          : {}),
        ...(paragraphs.styles.amenities
          ? { amenities: cleanStyleConfig(paragraphs.styles.amenities) }
          : {}),
        ...(paragraphs.styles.availabilityLine
          ? { availabilityLine: cleanStyleConfig(paragraphs.styles.availabilityLine) }
          : {}),
        ...(paragraphs.styles.closing
          ? { closing: cleanStyleConfig(paragraphs.styles.closing) }
          : {}),
      }
    : undefined;

  return {
    utilities: sanitizeRichTextHtml(paragraphs.utilities ?? ''),
    availabilityLine: sanitizeRichTextHtml(paragraphs.availabilityLine ?? ''),
    closing: sanitizeRichTextHtml(paragraphs.closing ?? ''),
    amenitiesTitle: sanitizeRichTextHtml(paragraphs.amenitiesTitle ?? ''),
    amenitySubsections: (paragraphs.amenitySubsections ?? []).map((sub) => ({
      heading: sanitizeRichTextHtml(sub.heading),
      items: sub.items.map((item) => sanitizeRichTextHtml(item)),
    })),
    ...(paragraphs.locations ? { locations: paragraphs.locations } : {}),
    ...(paragraphs.orders ? { orders: paragraphs.orders } : {}),
    ...(styles ? { styles } : {}),
    customParagraphs: (paragraphs.customParagraphs ?? []).map((cp, idx) => ({
      id: cp.id,
      title: sanitizeRichTextHtml(cp.title ?? ''),
      content: sanitizeRichTextHtml(cp.content ?? ''),
      location: cp.location ?? 'after_table2',
      align: cp.align ?? 'left',
      order: typeof cp.order === 'number' ? cp.order : 50 + idx,
      ...(cp.style ? { style: cleanStyleConfig(cp.style) } : {}),
    })),
  };
}

function serializeQuotation(doc: Record<string, unknown>) {
  const id = doc._id ? String(doc._id) : undefined;
  return {
    ...doc,
    id,
    financials: serializeFinancialsForJson(doc.financials as Record<string, unknown> | undefined),
  };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const ALLOWED_STATUS_TRANSITIONS: Record<string, string[]> = {
  draft: ['generated', 'sent', 'archived'],
  generated: ['sent', 'revised', 'archived'],
  sent: ['revised', 'archived'],
  revised: ['archived'],
  archived: ['draft'],
};

const updateStatusSchema = z.object({
  status: z.enum(['draft', 'generated', 'sent', 'revised', 'archived']),
  version: z.number().int().min(0, 'Optimistic lock version is required'),
});

export async function listQuotations(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const scope = await getEmployeeVisibilityScope();
    const visibilityFilter = buildQuotationVisibilityFilter(req.user, scope);
    const clauses: Record<string, unknown>[] = [];
    if (Object.keys(visibilityFilter).length > 0) {
      clauses.push(visibilityFilter);
    }

    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q) {
      const rx = escapeRegex(q);
      clauses.push({
        $or: [
          { referenceNumber: { $regex: rx, $options: 'i' } },
          { 'client.name': { $regex: rx, $options: 'i' } },
          { 'property.location': { $regex: rx, $options: 'i' } },
          { 'property.internalReference': { $regex: rx, $options: 'i' } },
          { subject: { $regex: rx, $options: 'i' } },
        ],
      });
    }

    if (req.query.type === 'rental' || req.query.type === 'sale') {
      clauses.push({ type: req.query.type });
    }

    if (
      typeof req.query.status === 'string' &&
      ['draft', 'generated', 'sent', 'revised', 'archived'].includes(req.query.status)
    ) {
      clauses.push({ status: req.query.status });
    }

    if (typeof req.query.fromDate === 'string' || typeof req.query.toDate === 'string') {
      const dateFilter: Record<string, Date> = {};
      if (typeof req.query.fromDate === 'string' && req.query.fromDate) {
        const d = new Date(req.query.fromDate);
        if (!Number.isNaN(d.getTime())) dateFilter.$gte = d;
      }
      if (typeof req.query.toDate === 'string' && req.query.toDate) {
        const d = new Date(req.query.toDate);
        if (!Number.isNaN(d.getTime())) {
          d.setUTCHours(23, 59, 59, 999);
          dateFilter.$lte = d;
        }
      }
      if (Object.keys(dateFilter).length > 0) {
        clauses.push({ proposalDate: dateFilter });
      }
    }

    const filter = clauses.length > 0 ? { $and: clauses } : {};
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const skip = (page - 1) * limit;

    const [quotations, total] = await Promise.all([
      QuotationModel.find(filter)
        .sort({ createdAt: -1, revision: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      QuotationModel.countDocuments(filter),
    ]);

    res.json({
      quotations: quotations.map((doc) => serializeQuotation(doc as Record<string, unknown>)),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getQuotationSummary(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const scope = await getEmployeeVisibilityScope();
    const filter = buildQuotationVisibilityFilter(req.user, scope);

    const all = await QuotationModel.find(filter)
      .sort({ createdAt: -1, revision: -1 })
      .limit(200)
      .lean();

    const counts = {
      total: all.length,
      draft: 0,
      generated: 0,
      sent: 0,
      revised: 0,
      archived: 0,
    };

    for (const q of all) {
      const st = q.status as keyof typeof counts;
      if (st in counts) {
        counts[st] += 1;
      }
    }

    res.json({
      counts,
      recent: all.slice(0, 6).map((doc) => serializeQuotation(doc as Record<string, unknown>)),
    });
  } catch (err) {
    next(err);
  }
}

export async function updateQuotationStatus(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const payload = updateStatusSchema.parse(req.body);
    const quotation = await QuotationModel.findById(req.params.id);
    if (!quotation) {
      throw new AppError(404, 'QUOTATION_NOT_FOUND', 'Quotation not found');
    }

    const scope = await getEmployeeVisibilityScope();
    if (!canAccessQuotation(req.user, quotation, scope)) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to update this quotation');
    }

    if (quotation.version !== payload.version) {
      throw new AppError(
        409,
        'VERSION_CONFLICT',
        'Quotation was modified by another user. Reload and try again.',
      );
    }

    if (quotation.status === payload.status) {
      const plain = typeof quotation.toObject === 'function' ? quotation.toObject() : quotation;
      res.json({ quotation: serializeQuotation(plain as Record<string, unknown>) });
      return;
    }

    const allowedNext = ALLOWED_STATUS_TRANSITIONS[quotation.status] ?? [];
    if (!allowedNext.includes(payload.status)) {
      throw new AppError(
        409,
        'INVALID_STATUS_TRANSITION',
        `Cannot transition quotation from '${quotation.status}' to '${payload.status}'.`,
      );
    }

    const previousStatus = quotation.status;
    quotation.status = payload.status;
    quotation.set('updatedBy', req.user.id);
    await quotation.save();

    await AuditLogModel.create({
      actorId: req.user.id,
      actorEmail: req.user.email,
      action: 'quotation.status_changed',
      entityType: 'quotation',
      entityId: quotation._id.toString(),
      correlationId: req.id ? String(req.id) : '',
      metadata: {
        referenceNumber: quotation.referenceNumber,
        revision: quotation.revision,
        fromStatus: previousStatus,
        toStatus: payload.status,
      },
    });

    const plain = typeof quotation.toObject === 'function' ? quotation.toObject() : quotation;
    res.json({ quotation: serializeQuotation(plain as Record<string, unknown>) });
  } catch (err) {
    next(err);
  }
}

export async function duplicateQuotation(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const source = await QuotationModel.findById(req.params.id).lean();
    if (!source) {
      throw new AppError(404, 'QUOTATION_NOT_FOUND', 'Source quotation not found');
    }

    const scope = await getEmployeeVisibilityScope();
    if (!canAccessQuotation(req.user, source, scope)) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to duplicate this quotation');
    }

    const today = new Date();
    const referenceNumber = await generateUniqueReferenceNumber(today);
    const [activeTemplate, settings, activeLetterhead, activeSeal] = await Promise.all([
      QuotationTemplateModel.findOne({ type: source.type, isActive: true })
        .sort({ version: -1 })
        .select('version')
        .lean(),
      CompanySettingsModel.findOne({ singletonKey: 'default' })
        .select('brandTokens')
        .lean(),
      DocumentAssetModel.findOne({ assetType: 'letterhead', isActive: true })
        .sort({ version: -1 })
        .select('version')
        .lean(),
      DocumentAssetModel.findOne({ assetType: 'seal', isActive: true })
        .sort({ version: -1 })
        .select('version')
        .lean(),
    ]);

    const cloned = await QuotationModel.create({
      referenceNumber,
      revision: 0,
      parentQuotationId: null,
      type: source.type,
      status: 'draft',
      templateVersion: activeTemplate?.version ?? source.templateVersion ?? 1,
      brandTokenVersion: settings?.brandTokens?.version ?? BRAND_TOKEN_VERSION,
      assetVersions: {
        letterhead: activeLetterhead?.version ?? 1,
        seal: activeSeal?.version ?? 1,
      },
      sourceClientId: source.sourceClientId ?? null,
      client: source.client,
      sourcePropertyId: source.sourcePropertyId ?? null,
      property: source.property,
      proposalDate: today,
      titleBanner: source.titleBanner,
      subject: source.subject,
      table2Title: source.table2Title ?? '',
      table2Headers: source.table2Headers ?? ['Feature', 'Details'],
      features: source.features ?? [],
      paragraphs: source.paragraphs ?? {},
      financials: source.financials ?? { schemaMode: 'legacy_manual', currency: 'AED' },
      senders: source.senders ?? [],
      layout: source.layout ?? {
        paperSize: 'A4',
        orientation: 'portrait',
        smartFit: true,
        layoutMode: 'standard',
        fontScale: 1,
      },
      createdBy: req.user.id,
      updatedBy: req.user.id,
    });

    await AuditLogModel.create({
      actorId: req.user.id,
      actorEmail: req.user.email,
      action: 'quotation.duplicated',
      entityType: 'quotation',
      entityId: cloned._id.toString(),
      correlationId: req.id ? String(req.id) : '',
      metadata: {
        sourceId: String(source._id),
        sourceReferenceNumber: source.referenceNumber,
        newReferenceNumber: cloned.referenceNumber,
      },
    });

    const plain = typeof cloned.toObject === 'function' ? cloned.toObject() : cloned;
    res.status(201).json({ quotation: serializeQuotation(plain as Record<string, unknown>) });
  } catch (err) {
    next(err);
  }
}

export async function createQuotationRevision(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const source = await QuotationModel.findById(req.params.id);
    if (!source) {
      throw new AppError(404, 'QUOTATION_NOT_FOUND', 'Source quotation not found');
    }

    const scope = await getEmployeeVisibilityScope();
    if (!canAccessQuotation(req.user, source, scope)) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to revise this quotation');
    }

    const latestSibling = await QuotationModel.findOne({
      referenceNumber: source.referenceNumber,
    })
      .sort({ revision: -1 })
      .select('revision')
      .lean();

    const nextRevision = (latestSibling?.revision ?? source.revision) + 1;
    const now = new Date();
    const sourcePlain =
      typeof source.toObject === 'function'
        ? source.toObject()
        : (source as unknown as Record<string, unknown>);

    const revisedDoc = await QuotationModel.create({
      referenceNumber: source.referenceNumber,
      revision: nextRevision,
      parentQuotationId: source._id,
      type: source.type,
      status: 'draft',
      templateVersion: source.templateVersion,
      brandTokenVersion: source.brandTokenVersion,
      assetVersions: sourcePlain.assetVersions ?? { letterhead: 1, seal: 1 },
      sourceClientId: sourcePlain.sourceClientId ?? null,
      client: sourcePlain.client,
      sourcePropertyId: sourcePlain.sourcePropertyId ?? null,
      property: sourcePlain.property,
      proposalDate: now,
      titleBanner: source.titleBanner,
      subject: source.subject,
      table2Title: source.table2Title ?? '',
      table2Headers: sourcePlain.table2Headers ?? ['Feature', 'Details'],
      features: sourcePlain.features ?? [],
      paragraphs: sourcePlain.paragraphs ?? {},
      financials: sourcePlain.financials ?? { schemaMode: 'legacy_manual', currency: 'AED' },
      senders: sourcePlain.senders ?? [],
      layout: sourcePlain.layout ?? {
        paperSize: 'A4',
        orientation: 'portrait',
        smartFit: true,
        layoutMode: 'standard',
        fontScale: 1,
      },
      createdBy: req.user.id,
      updatedBy: req.user.id,
      revisedBy: req.user.id,
      revisedAt: now,
    });

    // Mark superseded generated/sent source status as 'revised' while preserving its snapshot & PDF intact
    if (source.status === 'generated' || source.status === 'sent') {
      source.status = 'revised';
      source.set('updatedBy', req.user.id);
      await source.save();
    }

    await AuditLogModel.create({
      actorId: req.user.id,
      actorEmail: req.user.email,
      action: 'quotation.revised',
      entityType: 'quotation',
      entityId: revisedDoc._id.toString(),
      correlationId: req.id ? String(req.id) : '',
      metadata: {
        referenceNumber: source.referenceNumber,
        fromRevision: source.revision,
        toRevision: nextRevision,
        sourceId: source._id.toString(),
      },
    });

    const plain = typeof revisedDoc.toObject === 'function' ? revisedDoc.toObject() : revisedDoc;
    res.status(201).json({ quotation: serializeQuotation(plain as Record<string, unknown>) });
  } catch (err) {
    next(err);
  }
}

export async function createQuotation(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const payload = createQuotationSchema.parse(req.body);
    let referenceNumber = payload.referenceNumber?.trim();
    if (referenceNumber) {
      const existingRef = await QuotationModel.findOne({
        referenceNumber,
        revision: 0,
      })
        .select('_id')
        .lean();
      if (existingRef) {
        throw new AppError(
          409,
          'REFERENCE_NUMBER_EXISTS',
          `Reference number '${referenceNumber}' already exists. Choose a different reference number.`,
        );
      }
    } else {
      referenceNumber = await generateUniqueReferenceNumber(payload.proposalDate);
    }

    const [activeTemplate, settings, activeLetterhead, activeSeal] = await Promise.all([
      QuotationTemplateModel.findOne({ type: payload.type, isActive: true })
        .sort({ version: -1 })
        .select('version brandTokenVersion')
        .lean(),
      CompanySettingsModel.findOne({ singletonKey: 'default' })
        .select('brandTokens defaultVatRate')
        .lean(),
      DocumentAssetModel.findOne({ assetType: 'letterhead', isActive: true })
        .sort({ version: -1 })
        .select('version')
        .lean(),
      DocumentAssetModel.findOne({ assetType: 'seal', isActive: true })
        .sort({ version: -1 })
        .select('version')
        .lean(),
    ]);

    const authoritativeFinancials = computeAuthoritativeFinancials(
      payload.type,
      payload.financials,
      settings?.defaultVatRate ?? 5,
    );

    const quotation = await QuotationModel.create({
      referenceNumber,
      revision: 0,
      parentQuotationId: null,
      type: payload.type,
      status: 'draft',
      templateVersion: activeTemplate?.version ?? 1,
      brandTokenVersion: settings?.brandTokens?.version ?? BRAND_TOKEN_VERSION,
      assetVersions: {
        letterhead: activeLetterhead?.version ?? 1,
        seal: activeSeal?.version ?? 1,
      },
      sourceClientId: payload.sourceClientId || null,
      client: payload.client,
      sourcePropertyId: payload.sourcePropertyId || null,
      property: payload.property,
      proposalDate: payload.proposalDate,
      titleBanner: payload.titleBanner,
      subject: payload.subject,
      table2Title: payload.table2Title,
      table2Headers: [...payload.table2Headers],
      features: normalizeOrderedFeatures(payload.features),
      paragraphs: sanitizeParagraphsPayload(payload.paragraphs),
      financials: authoritativeFinancials.dbDoc,
      senders: payload.senders.map((s) => ({
        senderId: s.senderId || null,
        name: s.name,
        mobile: s.mobile,
        title: s.title || '',
      })),
      layout: payload.layout,
      createdBy: req.user.id,
      updatedBy: req.user.id,
    });

    await AuditLogModel.create({
      actorId: req.user.id,
      actorEmail: req.user.email,
      action: 'quotation.created',
      entityType: 'quotation',
      entityId: quotation._id.toString(),
      correlationId: req.id ? String(req.id) : '',
      metadata: {
        referenceNumber: quotation.referenceNumber,
        revision: quotation.revision,
        type: quotation.type,
      },
    });

    if (authoritativeFinancials.overriddenFees.length > 0) {
      await AuditLogModel.create({
        actorId: req.user.id,
        actorEmail: req.user.email,
        action: 'financial.manual_override',
        entityType: 'quotation',
        entityId: quotation._id.toString(),
        correlationId: req.id ? String(req.id) : '',
        metadata: {
          referenceNumber: quotation.referenceNumber,
          overrides: authoritativeFinancials.overriddenFees,
        },
      });
    }

    const plain = typeof quotation.toObject === 'function' ? quotation.toObject() : quotation;
    res.status(201).json({ quotation: serializeQuotation(plain as Record<string, unknown>) });
  } catch (err) {
    next(err);
  }
}

export async function getQuotationById(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const quotation = await QuotationModel.findById(req.params.id).lean();
    if (!quotation) {
      throw new AppError(404, 'QUOTATION_NOT_FOUND', 'Quotation not found');
    }

    const scope = await getEmployeeVisibilityScope();
    if (!canAccessQuotation(req.user, quotation, scope)) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to view this quotation');
    }

    res.json({ quotation: serializeQuotation(quotation as Record<string, unknown>) });
  } catch (err) {
    next(err);
  }
}

export async function updateQuotation(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const payload = updateQuotationSchema.parse(req.body);
    const quotation = await QuotationModel.findById(req.params.id);
    if (!quotation) {
      throw new AppError(404, 'QUOTATION_NOT_FOUND', 'Quotation not found');
    }

    const scope = await getEmployeeVisibilityScope();
    if (!canAccessQuotation(req.user, quotation, scope)) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to edit this quotation');
    }

    const settings = await CompanySettingsModel.findOne({ singletonKey: 'default' })
      .select('lockQuotationOnPdfGeneration defaultVatRate')
      .lean();
    const lockOnPdf = settings?.lockQuotationOnPdfGeneration ?? true;

    const editableStatuses = lockOnPdf ? ['draft'] : ['draft', 'generated'];
    if (!editableStatuses.includes(quotation.status)) {
      throw new AppError(
        409,
        'QUOTATION_LOCKED',
        `Quotation in '${quotation.status}' status cannot be edited directly. Create a revision instead.`,
      );
    }

    if (quotation.version !== payload.version) {
      throw new AppError(
        409,
        'VERSION_CONFLICT',
        'Quotation was modified by another user. Reload and try again.',
        { expectedVersion: payload.version, currentVersion: quotation.version },
      );
    }

    const authoritativeFinancials = payload.financials
      ? computeAuthoritativeFinancials(
          payload.type,
          payload.financials,
          settings?.defaultVatRate ?? 5,
        )
      : null;

    const nextRef = payload.referenceNumber?.trim();
    if (nextRef && nextRef !== quotation.referenceNumber) {
      const duplicateRef = await QuotationModel.findOne({
        referenceNumber: nextRef,
        revision: quotation.revision,
        _id: { $ne: quotation._id },
      })
        .select('_id')
        .lean();
      if (duplicateRef) {
        throw new AppError(
          409,
          'REFERENCE_NUMBER_EXISTS',
          `Reference number '${nextRef}' already exists. Choose a different reference number.`,
        );
      }
      quotation.referenceNumber = nextRef;
    }

    quotation.type = payload.type;
    quotation.proposalDate = payload.proposalDate;
    quotation.set('sourceClientId', payload.sourceClientId || null);
    quotation.set('client', payload.client);
    quotation.set('sourcePropertyId', payload.sourcePropertyId || null);
    quotation.set('property', payload.property);
    quotation.titleBanner = payload.titleBanner;
    quotation.subject = payload.subject;
    quotation.table2Title = payload.table2Title;
    quotation.table2Headers = [...payload.table2Headers];
    quotation.set('features', normalizeOrderedFeatures(payload.features));
    quotation.set('paragraphs', sanitizeParagraphsPayload(payload.paragraphs));
    if (authoritativeFinancials) {
      quotation.set('financials', authoritativeFinancials.dbDoc);
    }
    quotation.set(
      'senders',
      payload.senders.map((s) => ({
        senderId: s.senderId || null,
        name: s.name,
        mobile: s.mobile,
        title: s.title || '',
      })),
    );
    quotation.set('layout', payload.layout);
    quotation.set('updatedBy', req.user.id);

    await quotation.save();

    await AuditLogModel.create({
      actorId: req.user.id,
      actorEmail: req.user.email,
      action: 'quotation.updated',
      entityType: 'quotation',
      entityId: quotation._id.toString(),
      correlationId: req.id ? String(req.id) : '',
      metadata: {
        referenceNumber: quotation.referenceNumber,
        revision: quotation.revision,
        version: quotation.version,
      },
    });

    if (authoritativeFinancials && authoritativeFinancials.overriddenFees.length > 0) {
      await AuditLogModel.create({
        actorId: req.user.id,
        actorEmail: req.user.email,
        action: 'financial.manual_override',
        entityType: 'quotation',
        entityId: quotation._id.toString(),
        correlationId: req.id ? String(req.id) : '',
        metadata: {
          referenceNumber: quotation.referenceNumber,
          overrides: authoritativeFinancials.overriddenFees,
        },
      });
    }

    const plain = typeof quotation.toObject === 'function' ? quotation.toObject() : quotation;
    res.json({ quotation: serializeQuotation(plain as Record<string, unknown>) });
  } catch (err) {
    next(err);
  }
}
