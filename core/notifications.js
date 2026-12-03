export const KINDS = ['announcement', 'assignment', 'exam', 'fee', 'attendance', 'message', 'result'];
export function notify({ tenantId, kind, title, body, audience }) {
  if (!KINDS.includes(kind)) throw new Error('Unknown notification kind');
  if (!title?.trim() || title.length > 120) throw new Error('Title is required (max 120 characters)');
  if (!audience || !(audience.roles?.length || audience.userIds?.length || audience.classIds?.length)) throw new Error('Choose who receives this');
  return { tenantId, kind, title: title.trim(), body: String(body ?? '').slice(0, 2000), audience, createdAt: Date.now(), channel: 'in-app' };
}
export function visibleTo(n, user) {
  if (n.tenantId !== user.tenantId) return false;
  const a = n.audience; return !!(a.userIds?.includes(user.uid) || a.roles?.includes(user.role) || a.classIds?.some(c => user.classIds?.includes(c)));
}
export const unreadCount = (list, user, readIds) => list.filter(n => visibleTo(n, user) && !readIds.has(n.id)).length;
export const feeReminders = (bills, balances, now, dueBefore) => bills.filter(b => balances[b.studentId] > 0 && b.dueAt <= dueBefore).map(b => ({ studentId: b.studentId, balanceMinor: balances[b.studentId] }));
export function attendanceAlerts(records, threshold = 3) {
  const by = {}; for (const r of [...records].sort((a, b) => a.date.localeCompare(b.date))) { by[r.studentId] = r.status === 'absent' ? (by[r.studentId] || 0) + 1 : 0; }
  return Object.entries(by).filter(([, n]) => n >= threshold).map(([studentId, consecutive]) => ({ studentId, consecutive }));
}