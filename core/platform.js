// Owner/reseller logic. Commission uses BigInt integer maths; basis points avoid floating point.
export function commissionMinor(saleMinor, rateBps) {
  if (!Number.isSafeInteger(saleMinor) || saleMinor < 0) throw new Error('Sale must be a non-negative integer');
  if (!Number.isInteger(rateBps) || rateBps < 0 || rateBps > 10000) throw new Error('Rate must be 0-10000 basis points');
  const v = (BigInt(saleMinor) * BigInt(rateBps)) / 10000n;
  if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Commission out of range');
  return Number(v);
}
export function createReseller(input, existingCodes = new Set()) {
  if (!input.businessName?.trim() || !/^\S+@\S+\.\S+$/.test(input.email || '')) throw new Error('Business name and valid email are required');
  let code; do code = 'RS' + Math.random().toString(36).slice(2, 8).toUpperCase(); while (existingCodes.has(code));
  return { ...input, referralCode: code, status: 'pending', commissionBps: 0, createdAt: Date.now() };
}
export function recordSale(reseller, school, saleMinor, ref, sales, can, actor) {
  if (!can(actor, 'platform.manage')) throw new Error('Only the platform owner can record verified sales');
  if (reseller.status !== 'active') throw new Error('Reseller is not active');
  if (school.resellerId !== reseller.id) throw new Error('School is not assigned to this reseller');
  if (sales.some(s => s.ref === ref)) throw new Error('Duplicate sale reference');
  return { ref, resellerId: reseller.id, schoolId: school.id, saleMinor, commissionMinor: commissionMinor(saleMinor, reseller.commissionBps), at: Date.now(), by: actor.uid };
}
export const earnings = (sales, resellerId) => sales.filter(s => s.resellerId === resellerId).reduce((a, s) => a + s.commissionMinor, 0);
export function auditEntry(actor, action, target, detail = {}) { return Object.freeze({ at: Date.now(), by: actor.uid, role: actor.role, action, target, detail }); }
// Resellers see only their own schools' summary, never school data.
export const resellerView = (schools, resellerId) => schools.filter(s => s.resellerId === resellerId).map(({ id, name, status, subscription }) => ({ id, name, status, plan: subscription?.package }));