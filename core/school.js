const SLUG = /^[a-z0-9][a-z0-9-]{2,39}$/;
const REQUIRED = ['name', 'country', 'currency', 'timezone', 'type', 'adminEmail'];
export const SCHOOL_STATUS = ['pending', 'active', 'suspended', 'deleted'];
export function registerSchool(input, existingIds = new Set()) {
  const missing = REQUIRED.filter(k => !String(input[k] ?? '').trim());
  if (missing.length) throw new Error('Missing: ' + missing.join(', '));
  if (!/^\S+@\S+\.\S+$/.test(input.adminEmail)) throw new Error('Admin email is invalid');
  const id = (input.id || input.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  if (!SLUG.test(id)) throw new Error('School ID must be 3-40 letters, numbers or hyphens');
  if (existingIds.has(id)) throw new Error('School ID is already taken');
  return { id, tenantId: id, ...input, status: 'pending', createdAt: Date.now(), branding: { primary: '#102a56', motto: input.motto || '' } };
}
const NEXT = { pending: ['active', 'deleted'], active: ['suspended'], suspended: ['active', 'deleted'], deleted: [] };
export function transitionSchool(school, to, actor, can, reason = '') {
  if (!can(actor, 'platform.manage')) throw new Error('Only the platform owner can change school status');
  if (!NEXT[school.status].includes(to)) throw new Error(`Cannot change a ${school.status} school to ${to}`);
  if (to === 'deleted' && school.status !== 'suspended' && school.status !== 'pending') throw new Error('Suspend a school before deleting it');
  return { school: { ...school, status: to, statusChangedAt: Date.now() }, audit: { at: Date.now(), by: actor.uid, action: 'school.' + to, target: school.id, reason } };
}
export function confirmDelete(school, typedName) { if (typedName !== school.name) throw new Error('Type the exact school name to confirm deletion'); return true; }
// Academic structure
export function validateSession(s, existing = []) {
  if (!/^\d{4}\/\d{4}$/.test(s.name)) throw new Error('Session must look like 2026/2027');
  const [a, b] = s.name.split('/').map(Number); if (b !== a + 1) throw new Error('Session years must be consecutive');
  if (existing.some(x => x.name === s.name)) throw new Error('Session already exists');
  const terms = [...s.terms].sort((x, y) => x.start - y.start);
  if (!terms.length) throw new Error('A session needs at least one term');
  terms.forEach((t, i) => { if (t.end <= t.start) throw new Error(`${t.name}: end must be after start`); if (i && t.start <= terms[i - 1].end) throw new Error(`${t.name} overlaps ${terms[i - 1].name}`); });
  return { ...s, terms };
}
export function assignSubjectTeacher(assign, { teacherId, classId, subjectId }, classes, subjects) {
  if (!classes.has(classId) || !subjects.has(subjectId)) throw new Error('Class or subject does not exist in this school');
  if (assign.some(a => a.classId === classId && a.subjectId === subjectId)) throw new Error('This subject already has a teacher in this class');
  return [...assign, { teacherId, classId, subjectId }];
}
export function teacherScope(assign, teacherId) { const m = assign.filter(a => a.teacherId === teacherId); return { classes: new Set(m.map(a => a.classId)), subjects: new Set(m.map(a => a.subjectId)) }; }
// Timetable: entry {day, start, end (minutes), classId, teacherId, room}
export function timetableConflicts(entries, e) {
  const clash = x => x.day === e.day && x.start < e.end && e.start < x.end;
  const tid = o => o.teacherId || o.teacherUid || '';
  const etid = tid(e);
  const out = []; for (const x of entries.filter(clash)) {
    if (etid && tid(x) === etid) out.push('Teacher is already teaching at that time');
    if (x.classId === e.classId) out.push('Class already has a lesson at that time');
    if (e.room && x.room === e.room) out.push('Room is already booked');
  } return [...new Set(out)];
}
export function promote(students, rule) {
  return students.map(s => { const eligible = s.average >= rule.minAverage && s.subjectsPassed >= rule.minPassed;
    return { id: s.id, from: s.classId, to: eligible ? (s.classId === rule.finalClass ? 'graduated' : rule.next[s.classId]) : s.classId, promoted: eligible }; });
}