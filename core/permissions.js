// Permission-based access control. Roles are bundles of permissions; checks use permissions, not role names.
export const PERMISSIONS = ['school.manage','users.manage','students.read','students.write','teachers.manage','scores.enter','scores.approve','scores.reopen','results.publish','notes.write','notes.approve','cbt.manage','cbt.take','finance.read','finance.write','library.manage','attendance.write','reports.view','files.upload','platform.manage','reseller.view','own.read'];
const T = ['students.read','scores.enter','notes.write','cbt.manage','attendance.write','files.upload','reports.view'];
export const ROLES = {
  platformOwner: ['*'], superAdmin: PERMISSIONS.filter(p => p !== 'platform.manage'), reseller: ['reseller.view'],
  proprietor: ['reports.view','finance.read','students.read'],
  schoolAdmin: PERMISSIONS.filter(p => !['platform.manage','reseller.view','cbt.take','own.read'].includes(p)),
  principal: ['students.read','scores.approve','scores.reopen','results.publish','notes.approve','reports.view','finance.read'],
  vicePrincipal: ['students.read','scores.approve','notes.approve','reports.view'],
  headOfDepartment: [...T, 'notes.approve'], classTeacher: T, subjectTeacher: T,
  examOfficer: ['students.read','cbt.manage','scores.approve','results.publish','reports.view'],
  bursar: ['finance.read','finance.write','reports.view'], accountant: ['finance.read','finance.write'],
  librarian: ['library.manage','files.upload'], receptionist: ['students.read','attendance.write'],
  parent: ['own.read'], student: ['own.read','cbt.take'],
};
const TENANT_FREE = new Set(['platformOwner','reseller']);
export function permissionsOf(member, customRoles = {}) {
  if (!member || member.active !== true) return new Set();
  const base = customRoles[member.role] ?? ROLES[member.role];
  if (!base) return new Set();
  return new Set([...base, ...(member.extraPermissions || [])]);
}
export function can(member, permission, { tenantId, customRoles } = {}) {
  if (!member || member.active !== true) return false;
  if (tenantId !== undefined && !TENANT_FREE.has(member.role) && member.tenantId !== tenantId) return false;
  const set = permissionsOf(member, customRoles);
  return set.has('*') || set.has(permission);
}
export function defineCustomRole(name, permissions) {
  if (ROLES[name]) throw new Error('Role name is reserved');
  const bad = permissions.filter(p => !PERMISSIONS.includes(p));
  if (bad.length) throw new Error('Unknown permissions: ' + bad.join(', '));
  return { [name]: [...new Set(permissions)] };
}