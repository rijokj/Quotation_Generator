import mongoose, { type InferSchemaType } from 'mongoose';

const auditLogSchema = new mongoose.Schema(
  {
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    actorEmail: { type: String, default: '' },
    action: { type: String, required: true, index: true },
    entityType: {
      type: String,
      enum: ['user', 'client', 'property', 'quotation', 'template', 'sender', 'settings', 'asset', 'pdf'],
      required: true,
      index: true,
    },
    entityId: { type: String, default: '', index: true },
    correlationId: { type: String, default: '' },
    ipAddress: { type: String, default: '' },
    userAgent: { type: String, default: '' },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

auditLogSchema.index({ createdAt: -1 });

export type AuditLogDocument = InferSchemaType<typeof auditLogSchema> & {
  _id: mongoose.Types.ObjectId;
};
export const AuditLogModel = mongoose.model('AuditLog', auditLogSchema, 'auditLogs');
