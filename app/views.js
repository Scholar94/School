import { S, esc, slug, docId, toast, field, statusPill, tableHTML, heading, download } from './state.js';
import { allowed, writeBlock, refresh, subState } from './main.js';
import { transitionSchool, validateSession } from '../core/school.js';
import { can } from '../core/permissions.js';
import { PACKAGES, canAdd, hasFeature, featuresFor } from '../core/subscription.js';
import { previewImport, toCSV } from '../core/csv.js';
import { validateScheme, validateScores, compute, DEFAULT_SCHEME } from '../core/assessment.js';
import { compileClass, gradeDistribution, reportCardHTML } from '../core/reportcard.js';
import { writeSafe } from './offline.js';
import { ROLES } from '../core/permissions.js';
import { uploadFileToDrive, driveGatewayUrl } from './upload.js';

export const NAV = [];
export const ORDER = ['dashboard', 'portal', 'exams', 'students', 'attendance', 'idcards', 'scores', 'remarks', 'results', 'cbt', 'notes', 'homework', 'timetable', 'finance', 'library', 'notices', 'documents', 'analytics', 'search', 'setup', 'lifecycle', 'academics', 'roles', 'people', 'backups', 'settings', 'schools', 'resellers', 'announce', 'support', 'reseller'];
const OWNER_IDS = ['dashboard', 'schools', 'resellers', 'announce', 'support', 'search'];
/** perm: permissions separated by "|" (any), or "*member*" for every active member. feat: package feature required. */
export function addNav(id, label, perm, feat = null) { if (!NAV.find(n => n.id === id)) NAV.push({ id, label, perm: perm.split('|')[0], alts: perm.split('|'), feat }); NAV.sort((x, y) => ORDER.indexOf(x.id) - ORDER.indexOf(y.id)); }
export const navAllowed = n => {
  if (S.reseller && !S.isOwner && !S.school) return n.id === 'reseller';
  if (S.isOwner) return OWNER_IDS.includes(n.id) && n.alts.some(p => p === '*member*' || allowed(p));
  if (n.id === 'reseller' || OWNER_IDS.slice(1, 5).includes(n.id)) return false;
  if (n.feat && !hasFeature(S.school?.subscription, n.feat)) return false;
  return n.alts.some(p => p === '*member*' ? !!S.member : allowed(p));
};

const sid = () => S.school.id, base = c => `schools/${sid()}/${c}`;
const guard = () => { const b = writeBlock(); if (b) throw new Error(b); };
const audit = (action, target, detail = {}) => S.api.set(`${base('auditLogs')}/${crypto.randomUUID()}`, { tenantId: sid(), by: S.user.uid, action, target, detail }, { serverTime: ['at'] }).catch(() => toast('Action saved, but the audit log entry failed.', 'err'));
const sch = () => `schools/${sid()}`;
const q = (coll, opts) => S.api.query(sch(), coll, opts);
const classList = async () => (await q('classes')).sort((a, b) => a.name.localeCompare(b.name));
const subjList = async () => (await q('subjects')).sort((a, b) => a.name.localeCompare(b.name));
const scoped = async () => { const all = await classList(); if (allowed('school.manage') || allowed('results.publish')) return all; const mine = new Set(S.member.assignedClasses || []); return all.filter(c => mine.has(c.id)); };
async function studentsFor(classId) { return q('students', { where: [['classId', '==', classId]] }); }
async function allStudents() {
  if (allowed('school.manage') || ['principal', 'vicePrincipal', 'proprietor', 'receptionist', 'bursar', 'accountant', 'librarian'].includes(S.member.role)) return q('students', { limit: 500 });
  const ids = (S.member.assignedClasses || []).slice(0, 10); return ids.length ? q('students', { where: [['classId', 'in', ids]] }) : [];
}


addNav('dashboard', 'Dashboard', '*member*|platform.manage');
addNav('students', 'Students', 'students.read');
addNav('scores', 'Score entry', 'scores.enter');
addNav('results', 'Results', 'reports.view');
addNav('setup', 'School setup', 'school.manage');
addNav('people', 'Staff & invitations', 'users.manage');
addNav('schools', 'Schools', 'platform.manage');

export const VIEWS = {
  async dashboard() {
    if (S.isOwner) { const s = await S.api.query('', 'schools'); return heading('Platform overview', 'All registered schools') + `<div class="stats-grid"><div class="stat-card"><div class="stat-label">Schools</div><div class="stat-value" id="k-schools">${s.length}</div></div><div class="stat-card"><div class="stat-label">Awaiting approval</div><div class="stat-value">${s.filter(x => x.status === 'pending').length}</div></div><div class="stat-card"><div class="stat-label">Active</div><div class="stat-value">${s.filter(x => x.status === 'active').length}</div></div></div>`; }
    const [stu, cls, sub] = allowed('students.read') ? await Promise.all([allStudents(), classList(), subjList()]) : [[], [], []];
    const sb = S.school.subscription, days = sb ? Math.ceil((sb.expiresAt - Date.now()) / 86400000) : null;
    return heading(`Welcome to ${S.school.name}`, `Session ${S.school.currentSession || 'not set'} · Term ${S.school.currentTerm}`) + `<div class="stats-grid"><div class="stat-card"><div class="stat-label">Students visible to you</div><div class="stat-value" id="k-students">${stu.length}</div></div><div class="stat-card"><div class="stat-label">Classes</div><div class="stat-value">${cls.length}</div></div><div class="stat-card"><div class="stat-label">Subjects</div><div class="stat-value">${sub.length}</div></div><div class="stat-card"><div class="stat-label">Plan</div><div class="stat-value">${esc(sb?.package || 'none')}</div><div class="stat-foot">${statusPill(subState())}${days != null ? ` ${days} day(s) left` : ''}</div></div></div>`;
  },

  async students() {
    const [list, classes] = await Promise.all([allStudents(), classList()]), cn = Object.fromEntries(classes.map(c => [c.id, c.name]));
    list.sort((a, b) => (a.lastName + a.firstName).localeCompare(b.lastName + b.firstName));
    const w = allowed('students.write');
    window.__students = list; window.__cn = cn;
    return heading('Students', `${list.length} record(s)`, `<button class="btn" data-act="export-students" type="button">Export CSV</button>`)
      + `<div class="panel"><div class="inline-form"><div class="field"><label for="f-search">Search</label><input id="f-search" type="search" placeholder="Name or admission number" data-search></div></div>`
      + `<div id="stu-table">${studentTable(list, cn)}</div></div>`
      + (w ? `<div class="panel"><h2>Add a student</h2><form data-form="student-add" class="inline-form" novalidate>${field('Admission no.', 'admissionNo')}${field('First name', 'firstName')}${field('Last name', 'lastName')}${field('Gender', 'gender', { options: ['F', 'M'] })}${field('Class', 'classId', { options: classes.length ? classes.map(c => [c.id, c.name]) : [['', 'Create a class first']] })}${field('Guardian email', 'guardianEmail', { type: 'email', required: false })}<button class="btn primary" type="submit">Add student</button></form></div>
      <div class="panel"><h2>Import from CSV</h2><p class="hint">Required columns: admissionNo, firstName, lastName, classId. <a href="templates/students.csv" download>Download template</a>. Nothing is saved until you confirm the preview.</p><input type="file" accept=".csv,text/csv" id="csv-file" aria-label="CSV file" data-import><div id="import-preview"></div></div>` : '');
  },

  async scores() {
    const [classes, subjects] = await Promise.all([scoped(), subjList()]);
    if (!classes.length) return heading('Score entry', '') + '<div class="panel"><div class="empty-state">No classes are assigned to you yet.</div></div>';
    return heading('Score entry', `Session ${S.school.currentSession || 'not set'} · Term ${S.school.currentTerm}`)
      + `<div class="panel"><form data-form="scores-load" class="inline-form" novalidate>${field('Class', 'classId', { options: classes.map(c => [c.id, c.name]) })}${field('Subject', 'subjectId', { options: subjects.length ? subjects.map(s => [s.id, s.name]) : [['', 'Create a subject first']] })}<button class="btn primary" type="submit">Load class</button></form><div id="score-sheet"></div></div>`;
  },

  async results() {
    const [classes, sessions] = await Promise.all([scoped(), q('sessions').catch(() => [])]);
    const sessOpts = [...new Set([S.school.currentSession, ...sessions.map(x => x.name || x.id)].filter(Boolean))];
    return heading('Results', 'Class positions use published (locked) results only', '<button class="btn" data-act="export-results" type="button">Export CSV</button>')
      + `<div class="panel"><form data-form="results-load" class="inline-form" novalidate>${field('Class', 'classId', { options: classes.length ? classes.map(c => [c.id, c.name]) : [['', 'No classes']] })}${field('Session', 'session', { options: sessOpts.length ? sessOpts : [['', S.school.currentSession || '']], value: S.school.currentSession || '', required: false })}${field('Term', 'term', { options: [1, 2, 3], value: S.school.currentTerm || 1 })}<button class="btn primary" type="submit">Compile</button></form><div id="result-sheet"></div></div>`;
  },

  async setup() {
    const [classes, subjects, sessions] = await Promise.all([classList(), subjList(), q('sessions').catch(() => [])]), sc = S.school.assessmentScheme || DEFAULT_SCHEME;
    const compRows = sc.components.map(c => `<tr><td><input type="hidden" name="ckey" value="${esc(c.key)}"><input class="grid-input" style="width:160px" name="clabel" value="${esc(c.label)}" aria-label="Component name"></td><td><input class="grid-input" name="cmax" type="number" min="1" value="${c.max}" aria-label="Maximum marks"></td></tr>`).join('');
    const gradeRows = sc.grades.map(g => `<tr><td><input class="grid-input" name="gmin" type="number" min="0" max="100" value="${g.min}" aria-label="Minimum percent"></td><td><input class="grid-input" name="ggrade" value="${esc(g.grade)}" aria-label="Grade"></td><td><input class="grid-input" style="width:140px" name="gremark" value="${esc(g.remark)}" aria-label="Remark"></td></tr>`).join('');
    return heading('School setup', 'Session, classes, arms/streams, subjects and assessment structure')
      + `<div class="panel"><h2>Academic session</h2><form data-form="session" class="inline-form" novalidate>${field('Session', 'session', { value: S.school.currentSession, hint: 'Format 2026/2027', attrs: 'pattern="\\d{4}/\\d{4}"' })}${field('Term', 'term', { options: [1, 2, 3], value: S.school.currentTerm })}<button class="btn primary" type="submit">Save</button></form>
      <details style="margin-top:10px"><summary>Manage session calendar &amp; term dates (${sessions.length})</summary>
      <form data-form="session-create" class="inline-form" novalidate>${field('Session name', 'name', { hint: 'e.g. 2026/2027', attrs: 'pattern="\\d{4}/\\d{4}"' })}${field('Term 1 start', 't1s', { type: 'date' })}${field('Term 1 end', 't1e', { type: 'date' })}${field('Term 2 start', 't2s', { type: 'date', required: false })}${field('Term 2 end', 't2e', { type: 'date', required: false })}${field('Term 3 start', 't3s', { type: 'date', required: false })}${field('Term 3 end', 't3e', { type: 'date', required: false })}<button class="btn" type="submit">Add session</button></form>
      ${tableHTML(['Session', 'Terms', 'Status', ''], sessions.map(s => `<tr><td>${esc(s.name)}</td><td>${(s.terms || []).map(t => esc(t.name)).join(', ')}</td><td>${statusPill(s.name === S.school.currentSession ? 'active' : 'draft')}</td><td>${s.name !== S.school.currentSession ? `<button class="btn" data-act="session-activate" data-name="${esc(s.name)}" type="button">Set current</button>` : ''}</td></tr>`), 'No saved sessions yet.')}</details></div>`
      + `<div class="two-col"><div class="panel"><h2>Classes &amp; arms</h2><form data-form="class-add" class="inline-form" novalidate>${field('Class name', 'name')}${field('Arm / stream', 'arm', { required: false, hint: 'e.g. A, Gold, Science' })}${field('Capacity', 'capacity', { type: 'number', required: false, attrs: 'min="1"' })}<button class="btn primary" type="submit">Add</button></form>${tableHTML(['ID', 'Name', 'Arm', 'Capacity'], classes.map(c => `<tr><td>${esc(c.id)}</td><td>${esc(c.name)}</td><td>${esc(c.arm || '–')}</td><td>${c.capacity || '–'}</td></tr>`), 'No classes yet.')}</div>`
      + `<div class="panel"><h2>Subjects</h2><form data-form="subject-add" class="inline-form" novalidate>${field('Subject name', 'name')}${field('Code', 'code', { required: false, hint: 'e.g. MTH101' })}<button class="btn primary" type="submit">Add</button></form>${tableHTML(['ID', 'Name', 'Code'], subjects.map(c => `<tr><td>${esc(c.id)}</td><td>${esc(c.name)}</td><td>${esc(c.code || '–')}</td></tr>`), 'No subjects yet.')}</div></div>`
      + `<div class="panel"><h2>Assessment structure</h2><p class="hint">Define your own components and grade bands. Totals must be positive; bands must start at 0.</p><form data-form="scheme" novalidate><table><thead><tr><th>Component</th><th>Max marks</th></tr></thead><tbody id="comp-rows">${compRows}</tbody></table><button class="btn" data-act="add-comp" type="button">Add component</button><table style="margin-top:14px"><thead><tr><th>Min %</th><th>Grade</th><th>Remark</th></tr></thead><tbody id="grade-rows">${gradeRows}</tbody></table><button class="btn" data-act="add-grade" type="button">Add grade band</button> <button class="btn primary" type="submit">Save structure</button></form></div>`;
  },

  async people() {
    const [inv, mem, classes, teachers, parents, pinv, stu] = await Promise.all([q('invites'), q('members'), classList(), q('teachers').catch(() => []), q('parents').catch(() => []), q('parentInvites').catch(() => []), allStudents().catch(() => [])]);
    const roles = Object.keys(ROLES).filter(r => !['platformOwner', 'superAdmin', 'reseller'].includes(r));
    const staffMem = mem.filter(m => !['student', 'parent'].includes(m.role));
    const linkableMem = mem.filter(m => ['parent', 'student'].includes(m.role));
    const tMap = Object.fromEntries(teachers.map(t => [t.id, t]));
    const gwReady = !!driveGatewayUrl();
    return heading('Staff, parents & invitations', 'Invite staff, parents and students by email, manage teacher profiles & photos, and link parents to children.')
      + `<div class="panel"><form data-form="invite" class="inline-form" novalidate>${field('Email', 'email', { type: 'email' })}${field('Role', 'role', { options: roles })}${field('Classes (comma-separated IDs)', 'classIds', { required: false, hint: classes.map(c => c.id).join(', ') || 'No classes yet' })}${field('Linked student admission nos. (students and parents)', 'studentIds', { required: false })}<button class="btn primary" type="submit">Create invitation</button></form><div id="invite-out"></div></div>`
      + `<div class="panel"><h2>Members</h2>${tableHTML(['Email', 'Role', 'Classes / Linked', 'Status'], mem.map(m => `<tr><td>${esc(m.email)}</td><td>${esc(m.role)}${m.customRole ? ` <span class="hint">(${esc(m.customRole)})</span>` : ''}</td><td>${esc([...(m.assignedClasses || []), ...(m.linkedStudentIds || [])].join(', '))}</td><td>${statusPill(m.active ? 'active' : 'inactive')}</td></tr>`))}</div>`
      + `<div class="panel"><h2>Teacher &amp; staff profiles</h2><form data-form="teacher-profile" class="inline-form" novalidate>${field('Staff member', 'teacherUid', { options: staffMem.map(m => [m.id, `${m.email} (${m.role})`]) })}${field('Full name', 'name')}${field('Qualification / specialization', 'qualification', { required: false })}${field('Phone', 'phone', { required: false })}<div class="field"><label for="f-teacherPhoto">Staff photo (Drive)</label><input id="f-teacherPhoto" name="photoFile" type="file" accept=".jpg,.jpeg,.png" ${gwReady ? '' : 'disabled'}></div><button class="btn primary" type="submit">Save teacher profile</button></form>${tableHTML(['Photo', 'Name', 'Email', 'Qualification', 'Phone'], staffMem.map(m => { const tp = tMap[m.id]; const ph = tp?.photoFileId ? `<img class="preview-thumb" data-drive-img="${esc(tp.photoFileId)}" alt="${esc(tp.name || m.email)}" hidden>` : (tp?.photoUrl && /^https:\/\//.test(tp.photoUrl) ? `<img class="preview-thumb" src="${esc(tp.photoUrl)}" alt="${esc(tp.name || m.email)}">` : '–'); return `<tr><td>${ph}</td><td>${esc(tp?.name || '–')}</td><td>${esc(m.email)}</td><td>${esc(tp?.qualification || '–')}</td><td>${esc(tp?.phone || '–')}</td></tr>`; }), 'No staff members yet.')}</div>`
      + `<div class="two-col"><div class="panel"><h2>Parent linking codes</h2><form data-form="parent-link-code" class="inline-form" novalidate>${field('Student', 'studentId', { options: stu.length ? stu.map(s => [s.id, `${s.admissionNo} · ${s.firstName} ${s.lastName}`]) : [['', 'Add students first']] })}${field('Parent email (optional)', 'email', { type: 'email', required: false })}<button class="btn primary" type="submit">Generate link code</button></form><div id="parent-code-out"></div>${tableHTML(['Code', 'Student', 'Email', 'Status'], pinv.map(p => `<tr><td><code>${esc(p.id)}</code></td><td>${esc(p.studentId)}</td><td>${esc(p.email || 'Any parent')}</td><td>${statusPill(p.used ? 'used' : 'open')}</td></tr>`), 'No parent link codes yet.')}</div>`
      + `<div class="panel"><h2>Link child to existing account</h2><form data-form="member-link-student" class="inline-form" novalidate>${field('Parent / student member', 'memberUid', { options: linkableMem.length ? linkableMem.map(m => [m.id, `${m.email} (${m.role})`]) : [['', 'No parent/student members yet']] })}${field('Student', 'studentId', { options: stu.length ? stu.map(s => [s.id, `${s.admissionNo} · ${s.firstName} ${s.lastName}`]) : [['', 'No students yet']] })}<button class="btn" type="submit">Link student</button></form>${tableHTML(['Parent', 'Phone', 'Linked students'], parents.map(p => `<tr><td>${esc(p.name || p.email)}</td><td>${esc(p.phone || '–')}</td><td>${esc((p.studentIds || []).join(', '))}</td></tr>`), 'No parent directory profiles yet.')}</div></div>`
      + `<div class="panel"><h2>Invitations</h2>${tableHTML(['Email', 'Role', 'Code', 'Status'], inv.map(i => `<tr><td>${esc(i.email)}</td><td>${esc(i.role)}</td><td><code>${esc(i.id)}</code></td><td>${statusPill(i.used ? 'used' : 'open')}</td></tr>`))}</div>`;
  },

  async schools() {
    const list = (await S.api.query('', 'schools')).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    const act = s => ({ pending: ['active'], active: ['suspended'], suspended: ['active'] }[s.status] || []).map(to => `<button class="btn ${to === 'active' ? 'primary' : ''}" data-act="school-${to}" data-id="${esc(s.id)}" type="button">${to === 'active' ? (s.status === 'pending' ? 'Approve' : 'Reactivate') : 'Suspend'}</button>`).join(' ');
    return heading('Schools', 'Approve, suspend and reactivate schools') + `<div class="panel"><div class="inline-form"><div class="field"><label for="f-pkg">Package for approvals</label><select id="f-pkg">${Object.keys(PACKAGES).map(p => `<option ${p === 'standard' ? 'selected' : ''}>${p}</option>`).join('')}</select></div></div>${tableHTML(['School', 'ID', 'Country', 'Status', 'Plan', ''], list.map(s => `<tr><td>${esc(s.name)}</td><td>${esc(s.id)}</td><td>${esc(s.country)}</td><td>${statusPill(s.status)}</td><td>${esc(s.subscription?.package || '–')}</td><td>${act(s)}</td></tr>`), 'No schools registered yet.')}</div>`;
  },
};
function studentTable(list, cn) { return tableHTML(['Admission no.', 'Name', 'Class', 'Status'], list.map(s => `<tr><td>${esc(s.admissionNo)}</td><td>${esc(s.firstName)} ${esc(s.lastName)}</td><td>${esc(cn[s.classId] || s.classId)}</td><td>${statusPill(s.status || 'active')}</td></tr>`), 'No students to show.'); }

// ---- search (client-side over the already-loaded page of records) ----
document.addEventListener('input', e => {
  if (!e.target.matches('[data-search]')) return; const t = e.target.value.toLowerCase();
  const rows = (window.__students || []).filter(s => `${s.admissionNo} ${s.firstName} ${s.lastName}`.toLowerCase().includes(t));
  document.querySelector('#stu-table').innerHTML = studentTable(rows, window.__cn || {});
});
document.addEventListener('change', async e => {
  if (!e.target.matches('[data-import]')) return; const file = e.target.files[0], out = document.querySelector('#import-preview'); if (!file) return;
  try {
    if (file.size > 2e6) throw new Error('CSV is larger than 2 MB.');
    const [existing, classes] = await Promise.all([allStudents(), classList()]), ids = new Set(classes.map(c => c.id));
    const p = previewImport(await file.text(), { required: ['admissionNo', 'firstName', 'lastName', 'classId'], unique: 'admissionNo', existing: new Set(existing.map(s => s.admissionNo)), rules: { classId: v => ids.has(v), guardianEmail: v => /^\S+@\S+\.\S+$/.test(v) } });
    if (p.fatal) { out.innerHTML = `<div class="err" role="alert">${esc(p.fatal)}</div>`; return; }
    window.__import = p.valid;
    out.innerHTML = `<p id="import-summary"><strong>${p.valid.length}</strong> valid row(s), <strong>${p.errors.length}</strong> row(s) with errors.</p>${p.errors.length ? tableHTML(['Line', 'Problems'], p.errors.map(x => `<tr><td>${x.line}</td><td>${esc(x.errors.join('; '))}</td></tr>`)) : ''}${p.valid.length ? `<button class="btn primary" data-act="import-commit" type="button">Import ${p.valid.length} student(s)</button>` : ''}`;
  } catch (er) { out.innerHTML = `<div class="err" role="alert">${esc(er.message)}</div>`; }
});

export const FORM = {
  async 'student-add'(f) {
    guard(); const v = n => f.elements[n].value.trim();
    if (!v('classId')) throw new Error('Create a class first.');
    const count = (await q('students', { limit: 5000 })).length;
    if (!canAdd(S.school.subscription, 'students', count)) throw new Error('Your plan’s student limit has been reached.');
    const id = docId(v('admissionNo'));
    try { await S.api.create(`${base('students')}/${id}`, { tenantId: sid(), admissionNo: v('admissionNo'), firstName: v('firstName'), lastName: v('lastName'), gender: v('gender'), classId: v('classId'), guardianEmail: v('guardianEmail'), status: 'active' }, { serverTime: ['createdAt'] }); }
    catch (e) { throw new Error(e.status === 409 ? 'A student with that admission number already exists.' : e.message); }
    await audit('student.create', id); toast('Student added.'); refresh();
  },
  async session(f) { guard(); const s = f.elements.session.value.trim(), [a, b] = s.split('/').map(Number); if (!/^\d{4}\/\d{4}$/.test(s) || b !== a + 1) throw new Error('Session must look like 2026/2027 with consecutive years.'); await S.api.update(sch(), { currentSession: s, currentTerm: Number(f.elements.term.value) }); S.school.currentSession = s; S.school.currentTerm = Number(f.elements.term.value); toast('Session saved.'); refresh(); },
  async 'session-create'(f) {
    guard(); const v = n => f.elements[n].value.trim();
    const existing = await q('sessions').catch(() => []);
    const terms = [[1, 't1s', 't1e'], [2, 't2s', 't2e'], [3, 't3s', 't3e']].filter(([, s, e]) => v(s) && v(e)).map(([i, s, e]) => ({ name: 'Term ' + i, term: i, start: Date.parse(v(s)), end: Date.parse(v(e)) }));
    const valid = validateSession({ name: v('name'), terms }, existing);
    const id = docId(valid.name);
    await S.api.create(`${base('sessions')}/${id}`, { tenantId: sid(), ...valid }, { serverTime: ['createdAt'] });
    await audit('session.create', id); toast('Academic session added.'); refresh();
  },
  async 'class-add'(f) { guard(); const name = f.elements.name.value.trim(), arm = f.elements.arm?.value.trim() || '', cap = f.elements.capacity?.value ? Number(f.elements.capacity.value) : null, id = slug(arm ? `${name}-${arm}` : name); if (!id) throw new Error('Enter a class name.'); try { await S.api.create(`${base('classes')}/${id}`, { tenantId: sid(), name: arm ? `${name} (${arm})` : name, arm, ...(cap ? { capacity: cap } : {}) }); } catch (e) { throw new Error(e.status === 409 ? 'That class already exists.' : e.message); } toast('Class added.'); refresh(); },
  async 'subject-add'(f) { guard(); const name = f.elements.name.value.trim(), code = f.elements.code?.value.trim() || '', id = slug(name); if (!id) throw new Error('Enter a subject name.'); try { await S.api.create(`${base('subjects')}/${id}`, { tenantId: sid(), name, ...(code ? { code } : {}) }); } catch (e) { throw new Error(e.status === 409 ? 'That subject already exists.' : e.message); } toast('Subject added.'); refresh(); },
  async scheme(f) {
    guard(); const all = n => [...f.querySelectorAll(`[name=${n}]`)].map(x => x.value.trim());
    // Keys are immutable once created, so renaming a label never orphans saved scores.
    const taken = new Set(all('ckey').filter(Boolean));
    const components = all('clabel').map((label, i) => { let key = all('ckey')[i]; if (!key) { const b = slug(label) || 'component'; key = b; for (let n = 2; taken.has(key); n++) key = `${b}-${n}`; taken.add(key); } return { key, label, max: Number(all('cmax')[i]) }; }).filter(c => c.label);
    const grades = all('gmin').map((m, i) => ({ min: Number(m), grade: all('ggrade')[i], remark: all('gremark')[i] })).filter(g => g.grade);
    const scheme = { components, grades }; const total = validateScheme(scheme);
    await S.api.update(sch(), { assessmentScheme: scheme }); S.school.assessmentScheme = scheme; await audit('scheme.update', sid(), { total }); toast(`Assessment structure saved (total ${total} marks).`);
  },
  async invite(f) {
    guard(); const email = f.elements.email.value.trim().toLowerCase(), role = f.elements.role.value, classIds = f.elements.classIds.value.split(',').map(s => s.trim()).filter(Boolean);
    const code = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    await S.api.create(`${base('invites')}/${code}`, { tenantId: sid(), email, role, classIds, studentIds: f.elements.studentIds.value.split(',').map(s => docId(s)).filter(Boolean), used: false, createdBy: S.user.uid }, { serverTime: ['createdAt'] });
    await audit('invite.create', code, { role });
    document.querySelector('#invite-out').innerHTML = `<div class="okmsg" role="status">Invitation created. Give <strong>${esc(email)}</strong> the school ID <code id="inv-school">${esc(sid())}</code> and code <code id="inv-code">${esc(code)}</code>.</div>`; toast('Invitation created.');
  },
  async 'teacher-profile'(f) {
    guard(); const v = n => f.elements[n].value.trim(), mUid = v('teacherUid'); if (!mUid) throw new Error('Choose a staff member.');
    const existing = await S.api.get(`${base('teachers')}/${mUid}`).catch(() => null);
    let photoFileId = existing?.photoFileId || '';
    const photoFile = f.elements.photoFile?.files?.[0];
    if (photoFile) {
      const up = await uploadFileToDrive(photoFile, { category: 'teacher-photo', module: 'teachers', entityId: mUid, teacherUid: mUid, audience: ['all'] }, { dedupe: 'reuse' });
      photoFileId = up.id;
    }
    const mem = (await q('members')).find(m => m.id === mUid);
    const data = { tenantId: sid(), authUid: mUid, email: mem?.email || '', name: v('name'), qualification: v('qualification'), phone: v('phone'), photoFileId };
    await S.api.set(`${base('teachers')}/${mUid}`, data, { serverTime: ['updatedAt'] });
    await audit('teacher.profile', mUid); toast('Teacher profile saved.'); refresh();
  },
  async 'parent-link-code'(f) {
    guard(); const studentId = f.elements.studentId.value, email = f.elements.email.value.trim().toLowerCase();
    if (!studentId) throw new Error('Select a student.');
    const code = 'PAR-' + crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
    await S.api.create(`${base('parentInvites')}/${code}`, { tenantId: sid(), studentId, email, used: false, createdBy: S.user.uid }, { serverTime: ['createdAt'] });
    await audit('parentInvite.create', code, { studentId });
    document.querySelector('#parent-code-out').innerHTML = `<div class="okmsg" role="status">Parent link code: <code>${esc(code)}</code> for <strong>${esc(studentId)}</strong>.</div>`;
    toast('Parent link code generated.');
  },
  async 'member-link-student'(f) {
    guard(); const mUid = f.elements.memberUid.value, stId = f.elements.studentId.value;
    if (!mUid || !stId) throw new Error('Choose both a member and a student.');
    const m = await S.api.get(`${base('members')}/${mUid}`); if (!m) throw new Error('Member not found.');
    const linked = [...new Set([...(m.linkedStudentIds || []), stId])];
    await S.api.update(`${base('members')}/${mUid}`, { linkedStudentIds: linked });
    if (m.role === 'parent') {
      await S.api.set(`${base('parents')}/${mUid}`, { tenantId: sid(), authUid: mUid, email: m.email, name: m.email, studentIds: linked }, { serverTime: ['updatedAt'] });
    }
    await audit('member.link-student', mUid, { studentId: stId }); toast('Student linked to account.'); refresh();
  },
  async 'scores-load'(f) {
    const classId = f.elements.classId.value, subjectId = f.elements.subjectId.value; if (!subjectId) throw new Error('Create a subject first.');
    const sc = S.school.assessmentScheme || DEFAULT_SCHEME, term = S.school.currentTerm, session = S.school.currentSession;
    if (!session) throw new Error('Ask an administrator to set the academic session first.');
    const [stu, ex] = await Promise.all([studentsFor(classId), q('scores', { where: [['classId', '==', classId], ['subjectId', '==', subjectId], ['term', '==', term], ['session', '==', session]] })]);
    const by = Object.fromEntries(ex.map(x => [x.studentId, x])); window.__sheet = { classId, subjectId, term, session, by, stu };
    const canLock = allowed('results.publish'), canReopen = allowed('scores.reopen');
    document.querySelector('#score-sheet').innerHTML = `<form data-form="scores-save" data-custom-validation novalidate><div class="table-wrap"><table><thead><tr><th scope="col">Student</th>${sc.components.map(c => `<th scope="col">${esc(c.label)} /${c.max}</th>`).join('')}<th scope="col">Total</th><th scope="col">Grade</th><th scope="col">State</th></tr></thead><tbody>${stu.map(s => { const r = by[s.id], lk = r?.locked; return `<tr data-sid="${esc(s.id)}"><td>${esc(s.firstName)} ${esc(s.lastName)}</td>${sc.components.map(c => `<td><input class="grid-input" type="number" step="any" min="0" max="${c.max}" name="${esc(c.key)}" value="${r?.scores?.[c.key] ?? ''}" ${lk ? 'disabled' : ''} aria-label="${esc(c.label)} for ${esc(s.firstName)} ${esc(s.lastName)}"></td>`).join('')}<td data-total>${r?.total ?? '–'}</td><td data-grade>${esc(r?.grade ?? '–')}</td><td>${r ? statusPill(lk ? 'locked' : 'draft') : '–'}${lk && canReopen ? ` <button class="btn" type="button" data-act="reopen" data-sid="${esc(s.id)}">Reopen</button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="9"><div class="empty-state">No students in this class.</div></td></tr>'}</tbody></table></div><div class="inline-form"><button class="btn primary" type="submit">Save scores</button>${canLock ? '<button class="btn" type="button" data-act="lock-all">Publish and lock complete results</button>' : ''}</div></form>`;
  },
  async 'scores-save'(f) {
    guard(); const sh = window.__sheet, sc = S.school.assessmentScheme || DEFAULT_SCHEME, problems = []; let saved = 0, queued = 0;
    for (const tr of f.querySelectorAll('tbody tr[data-sid]')) {
      const id = tr.dataset.sid, ex = sh.by[id]; if (ex?.locked) continue;
      const scores = {}; for (const c of sc.components) { const v = tr.querySelector(`[name="${c.key}"]`).value; if (v !== '') scores[c.key] = Number(v); }
      if (!Object.keys(scores).length) continue;
      const chk = validateScores(sc, scores); const name = tr.firstElementChild.textContent;
      if (!chk.ok) { problems.push(`${name}: ${chk.errors.join(', ')}`); continue; }
      const full = chk.missing.length === 0, calc = full ? compute(sc, scores) : null;
      const wr = await writeSafe(S.api, `${base('scores')}/${docId(`${sh.session}_${sh.term}_${sh.classId}_${sh.subjectId}_${id}`)}`, { tenantId: sid(), studentId: id, classId: sh.classId, subjectId: sh.subjectId, session: sh.session, term: sh.term, scores, total: calc?.total ?? null, percent: calc?.percent ?? null, grade: calc?.grade ?? null, remark: calc?.remark ?? null, complete: full, locked: false, enteredBy: ex?.enteredBy || S.user.uid, lastEditedBy: S.user.uid, history: ex?.history || [] }, { serverTime: ['updatedAt'] });
      if (wr.queued) queued++; saved++;
    }
    if (problems.length) throw new Error(`Not saved: ${problems.join(' | ')}`);
    if (queued) { toast(`${queued} score sheet(s) saved offline and will sync when you reconnect.`); return; }
    await audit('scores.save', `${sh.classId}/${sh.subjectId}`, { saved }); toast(`${saved} score sheet(s) saved.`);
    await FORM['scores-load'](document.querySelector('form[data-form=scores-load]'));
  },
  async 'results-load'(f) {
    const classId = f.elements.classId.value; if (!classId) throw new Error('No class selected.');
    const session = (f.elements.session?.value || S.school.currentSession || '').trim(), term = Number(f.elements.term?.value || S.school.currentTerm || 1);
    const sc = S.school.assessmentScheme || DEFAULT_SCHEME, [stu, rs, subjects] = await Promise.all([studentsFor(classId), q('scores', { where: [['classId', '==', classId], ['term', '==', term], ['session', '==', session]] }), subjList()]);
    const out = compileClass(sc, rs.filter(r => r.complete && r.locked).map(r => ({ studentId: r.studentId, subjectId: r.subjectId, scores: r.scores, locked: r.locked })), stu.map(s => ({ id: s.id, name: `${s.firstName} ${s.lastName}` })));
    const sn = Object.fromEntries(subjects.map(s => [s.id, s.name])), dist = gradeDistribution(out.rows);
    window.__compiled = { ...out, session, term, classId, sn };
    document.querySelector('#result-sheet').innerHTML = out.rows.length
      ? `<p id="res-stats">Class average ${out.stats.average} · highest ${out.stats.highest} · lowest ${out.stats.lowest} · Grades: ${Object.entries(dist).map(([g, n]) => `${esc(g)}=${n}`).join(', ') || '–'}</p>`
      + tableHTML(['Position', 'Student', 'Subjects', 'Total', 'Average', 'Passed', ''], out.rows.sort((a, b) => a.position - b.position).map(r => `<tr><td>${r.position}/${r.outOf}</td><td>${esc(r.student.name)}</td><td>${r.subjects.length}</td><td>${r.total}</td><td>${r.average}</td><td>${r.passed}</td><td><button class="btn" data-act="print-card" data-sid="${esc(r.student.id)}" data-cls="${esc(classId)}" type="button">Print report card</button></td></tr>`))
      + `<details style="margin-top:10px"><summary>Subject positions &amp; breakdown</summary>${tableHTML(['Student', 'Subject', 'Total', 'Grade', 'Subject pos.'], out.rows.flatMap(r => r.subjects.map(x => `<tr><td>${esc(r.student.name)}</td><td>${esc(sn[x.subjectId] || x.subjectId)}</td><td>${x.total}</td><td>${esc(x.grade)}</td><td>${esc(r.subjectPositions?.[x.subjectId] ?? '')}</td></tr>`)))}</details>`
      : '<div class="empty-state">No published results for this class yet. Results appear after scores are complete and locked.</div>';
  },
};

export const ACT = {
  'export-students'() { const rows = [['admissionNo', 'firstName', 'lastName', 'gender', 'classId', 'guardianEmail', 'status'], ...(window.__students || []).map(s => [s.admissionNo, s.firstName, s.lastName, s.gender, s.classId, s.guardianEmail, s.status])]; download('students.csv', toCSV(rows)); },
  async 'import-commit'() {
    guard(); const rows = window.__import || []; const classes = await q('students', { limit: 5000 });
    if (!canAdd(S.school.subscription, 'students', classes.length + rows.length - 1)) throw new Error('Importing these rows would exceed your plan’s student limit.');
    for (let i = 0; i < rows.length; i += 400) await S.api.commit(rows.slice(i, i + 400).map(r => S.api.write(`${base('students')}/${docId(r.admissionNo)}`, { tenantId: sid(), admissionNo: r.admissionNo, firstName: r.firstName, lastName: r.lastName, gender: r.gender || '', classId: r.classId, guardianEmail: r.guardianEmail || '', status: 'active' }, { mustNotExist: true, serverTime: ['createdAt'] })));
    await audit('students.import', 'csv', { count: rows.length }); toast(`${rows.length} student(s) imported.`); window.__import = []; refresh();
  },
  'add-comp'() { document.querySelector('#comp-rows').insertAdjacentHTML('beforeend', '<tr><td><input type="hidden" name="ckey" value=""><input class="grid-input" style="width:160px" name="clabel" aria-label="Component name"></td><td><input class="grid-input" name="cmax" type="number" min="1" value="10" aria-label="Maximum marks"></td></tr>'); },
  'add-grade'() { document.querySelector('#grade-rows').insertAdjacentHTML('beforeend', '<tr><td><input class="grid-input" name="gmin" type="number" min="0" max="100" aria-label="Minimum percent"></td><td><input class="grid-input" name="ggrade" aria-label="Grade"></td><td><input class="grid-input" style="width:140px" name="gremark" aria-label="Remark"></td></tr>'); },
  async 'lock-all'() {
    guard(); const sh = window.__sheet, ids = Object.values(sh.by).filter(r => r.complete && !r.locked); if (!ids.length) throw new Error('There are no complete, unlocked results to publish. Save complete scores first.');
    await S.api.commit(ids.map(r => S.api.write(`${base('scores')}/${r.id}`, { locked: true, lockedBy: S.user.uid }, { mask: ['locked', 'lockedBy', 'lockedAt'], serverTime: ['lockedAt'] })));
    await audit('scores.lock', `${sh.classId}/${sh.subjectId}`, { count: ids.length }); toast(`${ids.length} result(s) published and locked.`); await FORM['scores-load'](document.querySelector('form[data-form=scores-load]'));
  },
  async reopen(el) {
    guard(); const sh = window.__sheet, r = sh.by[el.dataset.sid], reason = prompt('Reason for reopening this result (recorded in the history):'); if (!reason?.trim()) throw new Error('A reason is required to reopen a published result.');
    await S.api.commit([S.api.write(`${base('scores')}/${r.id}`, { locked: false, history: [...(r.history || []), { at: Date.now(), by: S.user.uid, action: 'reopened', reason: reason.trim() }] }, { mask: ['locked', 'history'] })]);
    await audit('scores.reopen', r.id, { reason }); toast('Result reopened.'); await FORM['scores-load'](document.querySelector('form[data-form=scores-load]'));
  },
  'print-card'(el) { const row = window.__compiled.rows.find(r => r.student.id === el.dataset.sid); document.querySelector('#printArea').innerHTML = reportCardHTML(S.school, row, { classTeacher: '', principal: '' }); window.print(); },
  'export-results'() {
    const c = window.__compiled; if (!c?.rows?.length) throw new Error('Compile results first.');
    download(`results-${c.classId}-${c.session}-T${c.term}.csv`, toCSV([['position', 'outOf', 'student', 'total', 'average', 'passed'], ...c.rows.map(r => [r.position, r.outOf, r.student.name, r.total, r.average, r.passed])]));
  },
  async 'session-activate'(el) {
    guard(); const name = el.dataset.name;
    await S.api.update(sch(), { currentSession: name, currentTerm: 1 }); S.school.currentSession = name; S.school.currentTerm = 1;
    toast(`Active session set to ${name}.`); refresh();
  },
  async 'school-active'(el) { await setStatus(el.dataset.id, 'active'); },
  async 'school-suspended'(el) { if (!confirm('Suspend this school? Its users will lose access until reactivated.')) return; await setStatus(el.dataset.id, 'suspended'); },
};
async function setStatus(id, to) {
  const s = await S.api.get(`schools/${id}`), actor = { uid: S.user.uid, role: 'platformOwner', active: true };
  const { school, audit: a } = transitionSchool(s, to, actor, can);
  const patch = { status: school.status, statusChangedAt: school.statusChangedAt };
  if (to === 'active' && !s.subscription) { const pkg = document.querySelector('#f-pkg')?.value || 'standard'; patch.subscription = { package: pkg, status: 'trial', expiresAt: Date.now() + 30 * 864e5, graceDays: 7, features: featuresFor({ package: pkg }) }; }
  await S.api.commit([S.api.write(`schools/${id}`, patch, { mask: Object.keys(patch) }), S.api.write(`platformAudit/${crypto.randomUUID()}`, a)]);
  toast(`School ${to === 'active' ? 'approved' : to}.`); refresh();
}

export { q, base, sid, guard, audit, sch, classList, subjList, studentsFor, allStudents, scoped };
