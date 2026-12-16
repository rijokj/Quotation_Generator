import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import type { QuotationDocumentData } from '@phoenix/document-template';
import { isDatabaseReady } from '../config/database.js';
import { ASSETS_DIR } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  AuditLogModel,
  CompanySettingsModel,
  DocumentAssetModel,
  QuotationModel,
} from '../models/index.js';
import {
  canAccessQuotation,
  getEmployeeVisibilityScope,
} from '../services/permissions/quotationScope.js';
import { renderQuotationPdf, type SmartFitFloors } from '../services/pdf/smartFitEngine.js';
import { getStorageProvider, sha256Hex } from '../services/storage/index.js';

async function resolveAssetAsDataUri(
  assetType: 'letterhead' | 'seal',
  fallbackFilename: string,
  fallbackMime: string,
): Promise<{ dataUri?: string; aspectRatio?: number }> {
  if (isDatabaseReady()) {
    const asset = await DocumentAssetModel.findOne({ assetType, isActive: true })
      .sort({ version: -1 })
      .lean();
    if (asset) {
      const storage = getStorageProvider(asset.storageProvider);
      const buffer = await storage.getObjectBuffer(asset.storageKey);
      return {
        dataUri: `data:${asset.mimeType};base64,${buffer.toString('base64')}`,
        aspectRatio: asset.aspectRatio ?? undefined,
      };
    }
  }

  const localPath = path.join(ASSETS_DIR, fallbackFilename);
  if (fs.existsSync(localPath)) {
    const buffer = fs.readFileSync(localPath);
    return {
      dataUri: `data:${fallbackMime};base64,${buffer.toString('base64')}`,
      aspectRatio: assetType === 'seal' ? 1.4492 : undefined,
    };
  }
  return {};
}

function formatProposalDateLong(dateInput: Date | string): string {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) {
    return String(dateInput);
  }
  return d.toLocaleDateString('en-US', {
    month: 'long',
    day: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function buildQuotationDocumentData(
  quotation: Record<string, unknown>,
  letterheadUri?: string,
  sealUri?: string,
  sealRatio?: number,
): QuotationDocumentData {
  const client = (quotation.client ?? {}) as { name?: string; attention?: string };
  const property = (quotation.property ?? {}) as { location?: string };
  const features = (quotation.features ?? []) as Array<{
    label: string;
    value: string;
    order: number;
    isVisible: boolean;
  }>;
  const paragraphs = (quotation.paragraphs ?? {}) as {
    utilities?: string;
    availabilityLine?: string;
    closing?: string;
    amenitiesTitle?: string;
    amenitySubsections?: Array<{ heading: string; items: string[] }>;
    locations?: QuotationDocumentData['paragraphs']['locations'];
    orders?: QuotationDocumentData['paragraphs']['orders'];
    styles?: QuotationDocumentData['paragraphs']['styles'];
    customParagraphs?: QuotationDocumentData['paragraphs']['customParagraphs'];
  };
  const senders = (quotation.senders ?? []) as Array<{
    name: string;
    mobile: string;
    title?: string;
  }>;
  const layout = (quotation.layout ?? {}) as {
    smartFit?: boolean;
    layoutMode?: 'standard' | 'compact';
    fontScale?: number;
  };
  const headers = (quotation.table2Headers ?? ['Feature', 'Details']) as [string, string];

  return {
    referenceNumber: String(quotation.referenceNumber ?? 'PA-YYYY-MM-XXX'),
    revision: Number(quotation.revision ?? 0),
    type: quotation.type === 'sale' ? 'sale' : 'rental',
    titleBanner: String(quotation.titleBanner ?? 'Proposal'),
    dateFormatted: formatProposalDateLong((quotation.proposalDate as Date | string) ?? new Date()),
    client: {
      name: client.name ?? '',
      attention: client.attention ?? '',
    },
    property: {
      location: property.location ?? '',
    },
    subject: String(quotation.subject ?? ''),
    table2Title: quotation.table2Title ? String(quotation.table2Title) : undefined,
    table2Headers: [headers[0] || 'Feature', headers[1] || 'Details'],
    features: features.map((f) => ({
      label: f.label,
      value: f.value,
      order: f.order,
      isVisible: f.isVisible,
    })),
    paragraphs: {
      utilities: paragraphs.utilities ?? '',
      availabilityLine: paragraphs.availabilityLine ?? '',
      closing: paragraphs.closing ?? '',
      amenitiesTitle: paragraphs.amenitiesTitle ?? '',
      amenitySubsections: paragraphs.amenitySubsections ?? [],
      locations: paragraphs.locations,
      orders: paragraphs.orders,
      styles: paragraphs.styles,
      customParagraphs: paragraphs.customParagraphs ?? [],
    },
    senders: senders.map((s) => ({
      name: s.name,
      mobile: s.mobile,
      title: s.title,
    })),
    layout: {
      paperSize: 'A4',
      orientation: 'portrait',
      smartFit: layout.smartFit ?? true,
      layoutMode: layout.layoutMode === 'compact' ? 'compact' : 'standard',
      fontScale: typeof layout.fontScale === 'number' ? layout.fontScale : 1,
    },
    assets: {
      letterheadSrc: letterheadUri,
      sealSrc: sealUri,
      sealAspectRatio: sealRatio ?? 1.4492,
    },
  };
}

export async function generateQuotationPdfHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const quotation = await QuotationModel.findById(req.params.id);
    if (!quotation) {
      throw new AppError(404, 'QUOTATION_NOT_FOUND', 'Quotation not found');
    }

    const scope = await getEmployeeVisibilityScope();
    if (!canAccessQuotation(req.user, quotation, scope)) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to export this quotation');
    }

    const [settings, letterheadAsset, sealAsset] = await Promise.all([
      CompanySettingsModel.findOne({ singletonKey: 'default' })
        .select('smartFitFloors lockQuotationOnPdfGeneration')
        .lean(),
      resolveAssetAsDataUri(
        'letterhead',
        'Elegant Navy and Gold Corporate Letterhead (1).png',
        'image/png',
      ),
      resolveAssetAsDataUri('seal', 'Picture1.jpg', 'image/jpeg'),
    ]);

    const plainQuotation =
      typeof quotation.toObject === 'function'
        ? quotation.toObject()
        : (quotation as unknown as Record<string, unknown>);
    const docData = buildQuotationDocumentData(
      plainQuotation as Record<string, unknown>,
      letterheadAsset.dataUri,
      sealAsset.dataUri,
      sealAsset.aspectRatio,
    );

    const floors = settings?.smartFitFloors
      ? (settings.smartFitFloors as Partial<SmartFitFloors>)
      : undefined;

    const renderResult = await renderQuotationPdf({ data: docData, floors });

    if (!renderResult.inspection.isA4Portrait || !renderResult.inspection.hasTextContent) {
      throw new AppError(
        500,
        'PDF_VALIDATION_FAILED',
        'Generated PDF failed A4 dimension or text presence validation',
      );
    }

    const revTag = `Rev${String(quotation.revision).padStart(2, '0')}`;
    const filename = `${quotation.referenceNumber}-${revTag}.pdf`;
    const storage = getStorageProvider();
    const stored = await storage.putObject({
      keyHint: `quotations/${quotation.referenceNumber}/${filename}`,
      buffer: renderResult.pdfBuffer,
      contentType: 'application/pdf',
      metadata: {
        referenceNumber: quotation.referenceNumber,
        revision: String(quotation.revision),
      },
    });

    quotation.set('pdf', {
      storageProvider: stored.provider,
      storageKey: stored.storageKey,
      checksumSha256: stored.checksumSha256,
      pageCount: renderResult.inspection.pageCount,
      sizeBytes: stored.sizeBytes,
      overflowWarned: Boolean(renderResult.overflowWarning),
      generatedAt: new Date(),
    });

    const lockOnPdf = settings?.lockQuotationOnPdfGeneration ?? true;
    if (lockOnPdf && quotation.status === 'draft') {
      quotation.status = 'generated';
    }
    quotation.set('updatedBy', req.user.id);
    await quotation.save();

    await AuditLogModel.create({
      actorId: req.user.id,
      actorEmail: req.user.email,
      action: renderResult.overflowWarning ? 'pdf.overflow_warned' : 'pdf.generated',
      entityType: 'pdf',
      entityId: quotation._id.toString(),
      correlationId: req.id ? String(req.id) : '',
      metadata: {
        referenceNumber: quotation.referenceNumber,
        revision: quotation.revision,
        pageCount: renderResult.inspection.pageCount,
        checksumSha256: stored.checksumSha256,
        appliedSteps: renderResult.appliedSteps,
        durationMs: renderResult.durationMs,
      },
    });

    const updatedPlain =
      typeof quotation.toObject === 'function' ? quotation.toObject() : quotation;

    res.json({
      quotation: {
        ...(updatedPlain as Record<string, unknown>),
        id: quotation._id.toString(),
      },
      pdf: {
        filename,
        pageCount: renderResult.inspection.pageCount,
        isA4Portrait: renderResult.inspection.isA4Portrait,
        checksumSha256: stored.checksumSha256,
        sizeBytes: stored.sizeBytes,
        overflowWarned: Boolean(renderResult.overflowWarning),
        overflowWarning: renderResult.overflowWarning,
        appliedSteps: renderResult.appliedSteps,
        durationMs: renderResult.durationMs,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function downloadQuotationPdfHandler(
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
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to download this PDF');
    }

    const pdfMeta = quotation.pdf;
    if (!pdfMeta?.storageKey || !pdfMeta?.storageProvider) {
      throw new AppError(404, 'PDF_NOT_GENERATED', 'Generate the PDF before downloading');
    }

    const storage = getStorageProvider(pdfMeta.storageProvider);
    const pdfBuffer = await storage.getObjectBuffer(pdfMeta.storageKey);

    if (pdfMeta.checksumSha256 && sha256Hex(pdfBuffer) !== pdfMeta.checksumSha256) {
      throw new AppError(500, 'PDF_CHECKSUM_MISMATCH', 'Stored PDF failed integrity verification');
    }

    const revTag = `Rev${String(quotation.revision).padStart(2, '0')}`;
    const filename = `${quotation.referenceNumber}-${revTag}.pdf`;

    await AuditLogModel.create({
      actorId: req.user.id,
      actorEmail: req.user.email,
      action: 'pdf.downloaded',
      entityType: 'pdf',
      entityId: quotation._id.toString(),
      correlationId: req.id ? String(req.id) : '',
      metadata: {
        referenceNumber: quotation.referenceNumber,
        revision: quotation.revision,
        filename,
      },
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
}
