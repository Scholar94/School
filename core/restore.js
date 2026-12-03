// Restore needs two different authorised people and a dry run. Never overwrites silently.
export function requestRestore(backup, school, actor, can) {
  if (!can(actor, 'school.manage')) throw new Error('Not authorised to request a restore');
  if (backup.tenantId !== school.id) throw new Error('Backup belongs to another school');
  return { status: 'pending-approval', requestedBy: actor.uid, backupId: backup.id, tenantId: school.id, mode: 'merge', at: Date.now() };
}
export function approveRestore(job, approver, can) {
  if (approver.uid === job.requestedBy) throw new Error('A different person must approve the restore');
  if (!can(approver, 'scores.reopen')) throw new Error('Approver lacks authority');
  return { ...job, status: 'approved', approvedBy: approver.uid };
}
export function dryRun(backup, current) { const cur = new Set(current.map(d => d.id)); return { wouldCreate: backup.docs.filter(d => !cur.has(d.id)).length, wouldOverwrite: backup.docs.filter(d => cur.has(d.id)).length, deletes: 0 }; }
export function retentionDue(records, days, now) { return records.filter(r => r.deletedAt != null && now - r.deletedAt > days * 86400000); }