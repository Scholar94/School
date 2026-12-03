export class TenantError extends Error {}
export function stamp(record, tenantId) {
  if (!tenantId) throw new TenantError('tenantId is required');
  if (record.tenantId && record.tenantId !== tenantId) throw new TenantError('Record belongs to another school');
  return { ...record, tenantId };
}
export function assertSameTenant(record, tenantId) {
  if (!record || record.tenantId !== tenantId) throw new TenantError('Cross-school access denied');
  return record;
}
export const scopeCollection = (tenantId, name) => `schools/${tenantId}/${name}`;