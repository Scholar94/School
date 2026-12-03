export const PACKAGES = {
  micro: { features: ['students.basic','teachers.basic','attendance.basic','cbt','reports.basic'], limits: { students: 100, teachers: 10, storageMB: 200 } },
  affordable: { features: ['students','teachers','attendance','ca','exams','results','parents.basic','homework'], limits: { students: 500, teachers: 40, storageMB: 1000 } },
  standard: { features: ['students','teachers','attendance','ca','exams','results','parents','homework','cbt','finance','qr','idcards','analytics','documents','library','timetable'], limits: { students: 2000, teachers: 150, storageMB: 5000 } },
  premium: { features: ['*'], limits: { students: 10000, teachers: 500, storageMB: 20000 } },
};
const DAY = 86400000;
export function subscriptionState(sub, now = Date.now()) {
  if (!sub || sub.status === 'suspended') return 'suspended';
  if (now <= sub.expiresAt) return sub.status === 'trial' ? 'trial' : 'active';
  return now <= sub.expiresAt + (sub.graceDays ?? 7) * DAY ? 'grace' : 'expired';
}
export function hasFeature(sub, feature, now = Date.now()) {
  const st = subscriptionState(sub, now);
  if (st === 'suspended' || st === 'expired') return false;
  const feats = sub.custom?.features ?? PACKAGES[sub.package]?.features ?? [];
  return feats.includes('*') || feats.includes(feature);
}
export function canAdd(sub, resource, currentCount, now = Date.now()) {
  const st = subscriptionState(sub, now);
  if (st !== 'active' && st !== 'trial') return false;
  const lim = (sub.custom?.limits ?? PACKAGES[sub.package]?.limits ?? {})[resource];
  return lim === undefined || currentCount < lim;
}
export const renew = (sub, days, now = Date.now()) => ({ ...sub, status: 'active', expiresAt: Math.max(sub.expiresAt, now) + days * DAY });
export const featuresFor = sub => sub.custom?.features ?? PACKAGES[sub.package]?.features ?? [];