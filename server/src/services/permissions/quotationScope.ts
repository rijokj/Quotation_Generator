import mongoose from 'mongoose';
import type { AuthenticatedUser } from '../../middleware/auth.js';
import { CompanySettingsModel } from '../../models/index.js';

export type EmployeeVisibilityScope = 'all' | 'own';

export async function getEmployeeVisibilityScope(): Promise<EmployeeVisibilityScope> {
  const settings = await CompanySettingsModel.findOne({ singletonKey: 'default' })
    .select('employeeVisibilityScope')
    .lean();
  return settings?.employeeVisibilityScope === 'own' ? 'own' : 'all';
}

export function buildQuotationVisibilityFilter(
  user: AuthenticatedUser,
  scope: EmployeeVisibilityScope,
): Record<string, unknown> {
  if (user.role === 'admin' || scope === 'all') {
    return {};
  }
  return {
    createdBy: new mongoose.Types.ObjectId(user.id),
  };
}

export function canAccessQuotation(
  user: AuthenticatedUser,
  quotation: { createdBy?: mongoose.Types.ObjectId | string | null },
  scope: EmployeeVisibilityScope,
): boolean {
  if (user.role === 'admin' || scope === 'all') {
    return true;
  }
  if (!quotation.createdBy) {
    return false;
  }
  return quotation.createdBy.toString() === user.id;
}
