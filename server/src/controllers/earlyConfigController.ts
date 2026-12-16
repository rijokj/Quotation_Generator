import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../middleware/errorHandler.js';
import {
  AuditLogModel,
  CompanySettingsModel,
  QuotationTemplateModel,
  SenderProfileModel,
} from '../models/index.js';

const updateSettingsSchema = z.object({
  companyName: z.string().min(1).optional(),
  closingCompanyName: z.string().min(1).optional(),
  defaultVatRate: z.number().min(0).max(100).optional(),
  employeeVisibilityScope: z.enum(['all', 'own']).optional(),
  lockQuotationOnPdfGeneration: z.boolean().optional(),
  legacySequenceOffsets: z.record(z.string(), z.number().int().min(0)).optional(),
  smartFitFloors: z
    .object({
      calibriBodyMinPt: z.number().min(6).max(12).optional(),
      arialStrongMinPt: z.number().min(6).max(12).optional(),
      footerMinPt: z.number().min(5).max(10).optional(),
      marginTopMinMm: z.number().min(30).max(70).optional(),
      marginBottomMinMm: z.number().min(15).max(50).optional(),
      marginXMinMm: z.number().min(5).max(30).optional(),
    })
    .optional(),
});

const createSenderSchema = z.object({
  name: z.string().trim().min(1, 'Sender name is required'),
  mobile: z.string().trim().min(5, 'Mobile number is required'),
  title: z.string().trim().optional().default(''),
  isActive: z.boolean().optional().default(true),
});

const updateSenderSchema = z.object({
  name: z.string().trim().min(1).optional(),
  mobile: z.string().trim().min(5).optional(),
  title: z.string().trim().optional(),
  isActive: z.boolean().optional(),
});

const updateTemplateSchema = z.object({
  name: z.string().min(1).optional(),
  defaultTitleBannerPrefix: z.string().optional(),
  defaultSubjectPrefix: z.string().optional(),
  table2Title: z.string().optional(),
  table2Headers: z.tuple([z.string().min(1), z.string().min(1)]).optional(),
  defaultFeatures: z
    .array(
      z.object({
        label: z.string().min(1),
        value: z.string(),
        order: z.number().int(),
        isVisible: z.boolean(),
      }),
    )
    .optional(),
  defaultParagraphs: z
    .object({
      utilities: z.string().optional(),
      availabilityLine: z.string().optional(),
      closing: z.string().optional(),
      amenitiesTitle: z.string().optional(),
      amenitySubsections: z
        .array(
          z.object({
            heading: z.string().min(1),
            items: z.array(z.string()),
          }),
        )
        .optional(),
    })
    .optional(),
  defaultLayout: z
    .object({
      smartFit: z.boolean().optional(),
      layoutMode: z.enum(['standard', 'compact']).optional(),
      fontScale: z.number().min(0.7).max(1.3).optional(),
    })
    .optional(),
});

export async function getSettings(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const settings = await CompanySettingsModel.findOne({ singletonKey: 'default' }).lean();
    if (!settings) {
      throw new AppError(404, 'SETTINGS_NOT_FOUND', 'Company settings have not been seeded yet');
    }
    res.json({ settings });
  } catch (err) {
    next(err);
  }
}

export async function updateSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // Reject direct attempts to overwrite read-only brandTokens without templateVersion bump
    if (req.body && typeof req.body === 'object' && 'brandTokens' in req.body) {
      throw new AppError(
        400,
        'BRAND_TOKENS_READ_ONLY',
        'Brand colours and typography tokens are read-only; changing them requires a templateVersion bump.',
      );
    }

    const payload = updateSettingsSchema.parse(req.body);
    const settings = await CompanySettingsModel.findOne({ singletonKey: 'default' });
    if (!settings) {
      throw new AppError(404, 'SETTINGS_NOT_FOUND', 'Company settings have not been seeded yet');
    }

    if (payload.companyName !== undefined) settings.companyName = payload.companyName;
    if (payload.closingCompanyName !== undefined) settings.closingCompanyName = payload.closingCompanyName;
    if (payload.defaultVatRate !== undefined) settings.defaultVatRate = payload.defaultVatRate;
    if (payload.employeeVisibilityScope !== undefined) {
      settings.employeeVisibilityScope = payload.employeeVisibilityScope;
    }
    if (payload.lockQuotationOnPdfGeneration !== undefined) {
      settings.lockQuotationOnPdfGeneration = payload.lockQuotationOnPdfGeneration;
    }
    if (payload.legacySequenceOffsets) {
      settings.set('legacySequenceOffsets', payload.legacySequenceOffsets);
    }
    if (payload.smartFitFloors && settings.smartFitFloors) {
      const floors = payload.smartFitFloors;
      if (floors.calibriBodyMinPt !== undefined) {
        settings.smartFitFloors.calibriBodyMinPt = floors.calibriBodyMinPt;
      }
      if (floors.arialStrongMinPt !== undefined) {
        settings.smartFitFloors.arialStrongMinPt = floors.arialStrongMinPt;
      }
      if (floors.footerMinPt !== undefined) {
        settings.smartFitFloors.footerMinPt = floors.footerMinPt;
      }
      if (floors.marginTopMinMm !== undefined) {
        settings.smartFitFloors.marginTopMinMm = floors.marginTopMinMm;
      }
      if (floors.marginBottomMinMm !== undefined) {
        settings.smartFitFloors.marginBottomMinMm = floors.marginBottomMinMm;
      }
      if (floors.marginXMinMm !== undefined) {
        settings.smartFitFloors.marginXMinMm = floors.marginXMinMm;
      }
    }

    settings.version += 1;
    if (req.user) {
      settings.updatedBy = req.user.id as never;
    }
    await settings.save();

    await AuditLogModel.create({
      actorId: req.user?.id ?? null,
      actorEmail: req.user?.email ?? '',
      action: 'settings.updated',
      entityType: 'settings',
      entityId: settings._id.toString(),
      correlationId: req.id ? String(req.id) : '',
      metadata: { version: settings.version },
    });

    res.json({ settings });
  } catch (err) {
    next(err);
  }
}

export async function listSenders(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const includeInactive = req.query.includeInactive === 'true' && req.user?.role === 'admin';
    const filter = includeInactive ? {} : { isActive: true };
    const senders = await SenderProfileModel.find(filter).sort({ name: 1 }).lean();
    res.json({
      senders: senders.map((s) => ({
        ...s,
        id: s._id ? String(s._id) : undefined,
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function createSender(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const payload = createSenderSchema.parse(req.body);
    const sender = await SenderProfileModel.create(payload);

    await AuditLogModel.create({
      actorId: req.user?.id ?? null,
      actorEmail: req.user?.email ?? '',
      action: 'sender.created',
      entityType: 'sender',
      entityId: sender._id.toString(),
      correlationId: req.id ? String(req.id) : '',
      metadata: { name: sender.name, mobile: sender.mobile },
    });

    const plain = typeof sender.toObject === 'function' ? sender.toObject() : sender;
    res.status(201).json({
      sender: { ...(plain as Record<string, unknown>), id: sender._id.toString() },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateSender(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const payload = updateSenderSchema.parse(req.body);
    const sender = await SenderProfileModel.findById(req.params.id);
    if (!sender) {
      throw new AppError(404, 'SENDER_NOT_FOUND', 'Sender profile not found');
    }

    if (payload.name !== undefined) sender.name = payload.name;
    if (payload.mobile !== undefined) sender.mobile = payload.mobile;
    if (payload.title !== undefined) sender.title = payload.title;
    if (payload.isActive !== undefined) sender.isActive = payload.isActive;
    await sender.save();

    await AuditLogModel.create({
      actorId: req.user?.id ?? null,
      actorEmail: req.user?.email ?? '',
      action: 'sender.updated',
      entityType: 'sender',
      entityId: sender._id.toString(),
      correlationId: req.id ? String(req.id) : '',
      metadata: { name: sender.name, isActive: sender.isActive },
    });

    const plain = typeof sender.toObject === 'function' ? sender.toObject() : sender;
    res.json({
      sender: { ...(plain as Record<string, unknown>), id: sender._id.toString() },
    });
  } catch (err) {
    next(err);
  }
}

export async function listTemplates(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const templates = await QuotationTemplateModel.find({ isActive: true })
      .sort({ type: 1, version: -1 })
      .lean();
    res.json({
      templates: templates.map((t) => ({
        ...t,
        id: t._id ? String(t._id) : undefined,
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function updateTemplate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const payload = updateTemplateSchema.parse(req.body);
    const template = await QuotationTemplateModel.findById(req.params.id);
    if (!template) {
      throw new AppError(404, 'TEMPLATE_NOT_FOUND', 'Quotation template not found');
    }

    if (payload.name !== undefined) template.name = payload.name;
    if (payload.defaultTitleBannerPrefix !== undefined) {
      template.defaultTitleBannerPrefix = payload.defaultTitleBannerPrefix;
    }
    if (payload.defaultSubjectPrefix !== undefined) {
      template.defaultSubjectPrefix = payload.defaultSubjectPrefix;
    }
    if (payload.table2Title !== undefined) template.table2Title = payload.table2Title;
    if (payload.table2Headers !== undefined) template.table2Headers = [...payload.table2Headers];
    if (payload.defaultFeatures !== undefined) {
      template.set('defaultFeatures', payload.defaultFeatures);
    }
    if (payload.defaultParagraphs !== undefined) {
      template.set('defaultParagraphs', {
        ...template.defaultParagraphs,
        ...payload.defaultParagraphs,
      });
    }
    if (payload.defaultLayout !== undefined) {
      template.set('defaultLayout', {
        ...template.defaultLayout,
        ...payload.defaultLayout,
      });
    }

    template.version += 1;
    if (req.user) {
      template.updatedBy = req.user.id as never;
    }
    await template.save();

    await AuditLogModel.create({
      actorId: req.user?.id ?? null,
      actorEmail: req.user?.email ?? '',
      action: 'template.updated',
      entityType: 'template',
      entityId: template._id.toString(),
      correlationId: req.id ? String(req.id) : '',
      metadata: { type: template.type, version: template.version },
    });

    const plain = typeof template.toObject === 'function' ? template.toObject() : template;
    res.json({
      template: { ...(plain as Record<string, unknown>), id: template._id.toString() },
    });
  } catch (err) {
    next(err);
  }
}
