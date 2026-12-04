import { S, esc, slug, docId, toast, field, statusPill, tableHTML, heading, download } from './state.js';
import { VIEWS, FORM, ACT, addNav, q, base, sid, guard, audit, sch, classList, subjList, studentsFor, allStudents } from './views.js';
import { allowed, refresh } from './main.js';
import { fmtDate } from './views2.js';
import { previewImport, parseCSV, toCSV } from '../core/csv.js';
import { promote, assignSubjectTeacher } from '../core/school.js';
import { validateScores, DEFAULT_SCHEME } from '../core/assessment.js';
import { ROLES, PERMISSIONS, defineCustomRole } from '../core/permissions.js';
import { reportCardHTML } from '../core/reportcard.js';
import { uploadFileToDrive, driveGatewayUrl, getProtectedFileBlobUrl } from './upload.js';

addNav('lifecycle', 'Promotion & records', 'school.manage');
addNav('academics', 'Departments & allocation', 'school.manage');
addNav('roles', 'Custom roles', 'school.manage');
const uid = () => S.user.uid, rid = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16);
const EMAIL = /^\S+@\S+\.\S+$/;
const entry = (action, from, to, reason = '') => ({ at: Date.now(), by: uid(), action, from, to, reason });

// ===================== Promotion, transfers, graduation, withdrawal, history, admission forms =====================
VIEWS.lifecycle = async () => {
  const classes = await classList(), opts = classes.map(c => [c.id, c.name]), gwReady = !!driveGatewayUrl();
  return heading('Promotion & student records', 'Students are never deleted: every change is kept in their history.')
    + `<div class="panel"><h2>End-of-session promotion</h2><form data-form="promo-load" class="inline-form" novalidate>${field('From class', 'from', { options: opts })}${field('Promote to', 'to', { options: [['__graduate', 'Graduate (final class)'], ...opts] })}${field('Minimum average %', 'minAvg', { type: 'number', value: S.school.promotionRule?.minAverage ?? 40, attrs: 'min="0" max="100"' })}${field('Subjects passed (at least)', 'minPassed', { type: 'number', value: S.school.promotionRule?.minPassed ?? 1, attrs: 'min="0"' })}${field('Pass mark %', 'passMark', { type: 'number', value: 40, attrs: 'min="0" max="100"' })}<button class="btn primary" type="submit">Preview</button></form><div id="promo-out"></div></div>`
    + `<div class="panel"><h2>Individual change</h2><form data-form="student-action" class="inline-form" novalidate>${field('Admission no.', 'adm')}${field('Action', 'action', { options: [['transfer-class', 'Move to another class'], ['transfer-out', 'Transfer out of the school'], ['withdraw', 'Withdraw'], ['graduate', 'Graduate'], ['reinstate', 'Reinstate (active)']] })}${field('New class (for class moves)', 'target', { options: [['', '–'], ...opts], required: false })}${field('Reason', 'reason', { required: false })}<button class="btn primary" type="submit">Apply</button></form></div>`
    + `<div class="panel"><h2>Student history</h2><form data-form="student-history" class="inline-form" novalidate>${field('Admission no.', 'adm')}<button class="btn" type="submit">Show history</button></form><div id="hist-out"></div></div>`
    + `<div class="panel"><h2>Profile &amp; photograph</h2><form data-form="student-profile" class="inline-form" novalidate>${field('Admission no.', 'adm')}${field('Photo URL (https)', 'photoUrl', { required: false })}<div class="field"><label for="f-stuPhotoFile">Or upload student photo (Drive)</label><input id="f-stuPhotoFile" name="photoFile" type="file" accept=".jpg,.jpeg,.png" ${gwReady ? '' : 'disabled'}></div>${field('Date of birth', 'dob', { type: 'date', required: false })}${field('Guardian name', 'guardianName', { required: false })}${field('Guardian phone', 'guardianPhone', { required: false })}${field('Address', 'address', { required: false })}<button class="btn primary" type="submit">Save profile</button></form></div>`
    + `<div class="panel"><h2>Admission form</h2><form data-form="admission-print" class="inline-form" novalidate>${field('Admission no. (leave blank for an empty form)', 'adm', { required: false })}<button class="btn" type="submit">Print admission form</button></form></div>`;
};
const findStudent = async adm => { const s = await S.api.get(`${sch()}/students/${docId(adm.trim())}`); if (!s) throw new Error('No student has that admission number.'); return s; };
FORM['promo-load'] = async f => {
  const v = n => f.elements[n].value, from = v('from'), to = v('to'), sc = S.school; if (!from) throw new Error('Create a class first.'); if (to === from) throw new Error('Choose a different class to promote into.'); if (!sc.currentSession) throw new Error('Set the academic session first.');
  const [stu, scores] = await Promise.all([studentsFor(from), q('scores', { where: [['classId', '==', from], ['session', '==', sc.currentSession], ['term', '==', sc.currentTerm]] })]), pass = Number(v('passMark'));
  const rows = stu.filter(s => (s.status || 'active') === 'active').map(s => { const r = scores.filter(x => x.studentId === s.id && x.locked && x.complete); return { id: s.id, classId: from, average: r.length ? r.reduce((a, x) => a + x.percent, 0) / r.length : 0, subjectsPassed: r.filter(x => x.percent >= pass).length, n: r.length, student: s }; });
  const out = promote(rows, { minAverage: Number(v('minAvg')), minPassed: Number(v('minPassed')), next: { [from]: to }, finalClass: to === '__graduate' ? from : null });
  window.__promo = { from, to, rows: rows.map((r, i) => ({ ...r, outcome: out[i] })) };
  document.querySelector('#promo-out').innerHTML = `${rows.every(r => !r.n) ? '<div class="banner">No published results were found for this class and term, so nobody qualifies automatically. Tick students manually if you want to promote them.</div>' : ''}${tableHTML(['Include', 'Student', 'Subjects', 'Average', 'Passed', 'Outcome'], window.__promo.rows.map((r, i) => `<tr><td><input type="checkbox" data-pick="${i}" ${r.outcome.promoted ? 'checked' : ''} aria-label="Include ${esc(r.student.firstName)} ${esc(r.student.lastName)}"></td><td>${esc(r.student.firstName)} ${esc(r.student.lastName)}</td><td>${r.n}</td><td>${r.average.toFixed(1)}</td><td>${r.subjectsPassed}</td><td>${r.outcome.promoted ? (to === '__graduate' ? 'Graduate' : 'Promote') : 'Repeat'}</td></tr>`), 'No active students in this class.')}${rows.length ? '<button class="btn primary" data-act="promo-apply" type="button">Apply to ticked students</button>' : ''}`;
};
ACT['promo-apply'] = async () => {
  guard(); const p = window.__promo, picks = [...document.querySelectorAll('[data-pick]:checked')].map(x => p.rows[Number(x.dataset.pick)]); if (!picks.length) throw new Error('Tick at least one student.');
  const grad = p.to === '__graduate', writes = picks.map(r => { const patch = grad ? { status: 'graduated', history: [...(r.student.history || []), entry('graduated', p.from, '')] } : { classId: p.to, history: [...(r.student.history || []), entry('promoted', p.from, p.to)] }; return S.api.write(`${base('students')}/${r.id}`, patch, { mask: Object.keys(patch) }); });
  for (let i = 0; i < writes.length; i += 400) await S.api.commit(writes.slice(i, i + 400)); await audit(grad ? 'students.graduate' : 'students.promote', `${p.from}->${p.to}`, { n: picks.length }); toast(`${picks.length} student(s) ${grad ? 'graduated' : 'promoted'}.`); document.querySelector('#promo-out').innerHTML = '';
};
FORM['student-action'] = async f => {
  guard(); const v = n => f.elements[n].value.trim(), s = await findStudent(v('adm')), a = v('action'), st = s.status || 'active'; let patch;
  if (a === 'reinstate') { if (st === 'active') throw new Error('That student is already active.'); patch = { status: 'active', history: [...(s.history || []), entry('reinstated', s.classId, s.classId, v('reason'))] }; }
  else { if (st !== 'active') throw new Error(`That student is ${st}. Reinstate them first.`);
    if (a === 'transfer-class') { if (!v('target') || v('target') === s.classId) throw new Error('Choose a different class.'); patch = { classId: v('target'), history: [...(s.history || []), entry('class-change', s.classId, v('target'), v('reason'))] }; }
    else patch = { status: { 'transfer-out': 'transferred', withdraw: 'withdrawn', graduate: 'graduated' }[a], history: [...(s.history || []), entry(a === 'transfer-out' ? 'transferred-out' : a === 'withdraw' ? 'withdrawn' : 'graduated', s.classId, '', v('reason'))] }; }
  await S.api.update(`${base('students')}/${s.id}`, patch); await audit('student.' + a, s.id); toast('Student record updated.'); f.reset();
};
FORM['student-history'] = async f => { const s = await findStudent(f.elements.adm.value); document.querySelector('#hist-out').innerHTML = `<p><strong>${esc(s.firstName)} ${esc(s.lastName)}</strong> · ${statusPill(s.status || 'active')} · class ${esc(s.classId)}</p>${tableHTML(['When', 'Change', 'From', 'To', 'Reason'], (s.history || []).slice().reverse().map(h => `<tr><td>${esc(fmtDate(h.at))}</td><td>${esc(h.action)}</td><td>${esc(h.from)}</td><td>${esc(h.to)}</td><td>${esc(h.reason)}</td></tr>`), 'No changes recorded yet.')}`; };
FORM['student-profile'] = async f => {
  guard(); const v = n => f.elements[n].value.trim(), s = await findStudent(v('adm')), patch = {};
  if (v('photoUrl')) { if (!/^https:\/\//.test(v('photoUrl'))) throw new Error('The photo URL must start with https://'); patch.photoUrl = v('photoUrl'); }
  const photoFile = f.elements.photoFile?.files?.[0];
  if (photoFile) {
    const up = await uploadFileToDrive(photoFile, { category: 'student-photo', module: 'students', studentId: s.id, entityId: s.id, audience: ['all'] }, { dedupe: 'reuse' });
    patch.photoFileId = up.id;
  }
  for (const k of ['dob', 'guardianName', 'guardianPhone', 'address']) if (v(k)) patch[k] = v(k); if (!Object.keys(patch).length) throw new Error('Enter at least one field to update.');
  await S.api.update(`${base('students')}/${s.id}`, patch); await audit('student.profile', s.id); toast('Profile saved.');
};
FORM['admission-print'] = async f => {
  const s = f.elements.adm.value.trim() ? await findStudent(f.elements.adm.value) : null, val = k => esc(s?.[k] || ''), row = (l, v = '') => `<tr><th style="width:34%">${l}</th><td style="height:30px">${v}</td></tr>`;
  document.querySelector('#printArea').innerHTML = `<article class="report-card"><h1>${esc(S.school.name)}</h1><h2>Admission form</h2><table>${row('Admission no.', val('admissionNo'))}${row('Surname', val('lastName'))}${row('First name(s)', val('firstName'))}${row('Date of birth', val('dob'))}${row('Gender', val('gender'))}${row('Class admitted to', val('classId'))}${row('Previous school')}${row('Parent / guardian name', val('guardianName'))}${row('Phone', val('guardianPhone'))}${row('Email', val('guardianEmail'))}${row('Home address', val('address'))}${row('Medical conditions / allergies')}${row('Parent / guardian signature')}${row('Date')}</table><p style="font-size:11px">Personal data on this form is processed by the school under applicable data protection law.</p></article>`; window.print();
};

// ===================== Departments, subject allocation, class teachers =====================
VIEWS.academics = async () => {
  const [classes, subjects, depts, alloc, mem] = await Promise.all([classList(), subjList(), q('departments'), q('assignments'), q('members')]), staff = mem.filter(m => !['student', 'parent'].includes(m.role));
  window.__acad = { classes, subjects, alloc, staff };
  const to = staff.map(m => [m.id, m.email]), cn = Object.fromEntries(classes.map(c => [c.id, c])), sn = Object.fromEntries(subjects.map(s => [s.id, s.name]));
  return heading('Departments & teaching allocation', 'Teachers see only the classes and subjects allocated to them.')
    + `<div class="two-col"><div class="panel"><h2>Departments</h2><form data-form="dept-add" class="inline-form" novalidate>${field('Name', 'name')}${field('Head of department', 'head', { options: [['', '–'], ...to], required: false })}<button class="btn primary" type="submit">Add</button></form>${tableHTML(['Department', 'Head'], depts.map(d => `<tr><td>${esc(d.name)}</td><td>${esc(d.headName || '')}</td></tr>`), 'No departments yet.')}</div>`
    + `<div class="panel"><h2>Class teachers</h2><form data-form="class-teacher" class="inline-form" novalidate>${field('Class', 'classId', { options: classes.map(c => [c.id, c.name]) })}${field('Class teacher', 'teacher', { options: to })}<button class="btn primary" type="submit">Assign</button></form>${tableHTML(['Class', 'Class teacher'], classes.map(c => `<tr><td>${esc(c.name)}</td><td>${esc(c.classTeacherName || '–')}</td></tr>`), 'No classes yet.')}</div></div>`
    + `<div class="panel"><h2>Subject teachers</h2><form data-form="alloc-add" class="inline-form" novalidate>${field('Class', 'classId', { options: classes.map(c => [c.id, c.name]) })}${field('Subject', 'subjectId', { options: subjects.map(s => [s.id, s.name]) })}${field('Teacher', 'teacher', { options: to })}<button class="btn primary" type="submit">Allocate</button></form>${tableHTML(['Class', 'Subject', 'Teacher', ''], alloc.map(a => `<tr><td>${esc(cn[a.classId]?.name || a.classId)}</td><td>${esc(sn[a.subjectId] || a.subjectId)}</td><td>${esc(a.teacherName)}</td><td><button class="btn" data-act="alloc-del" data-id="${esc(a.id)}" type="button">Remove</button></td></tr>`), 'No allocations yet.')}</div>`
    + `<div class="panel"><h2>Bulk allocation (CSV)</h2><p class="hint">Columns: classId, subjectId, teacherEmail. Preview first.</p><input type="file" accept=".csv" data-allocimport aria-label="Allocation CSV"><div id="alloc-preview"></div></div>`;
};
const unionClasses = (m, c) => [...new Set([...(m.assignedClasses || []), c])];
FORM['dept-add'] = async f => { guard(); const name = f.elements.name.value.trim(), head = window.__acad.staff.find(m => m.id === f.elements.head.value); try { await S.api.create(`${base('departments')}/${slug(name)}`, { tenantId: sid(), name, headUid: head?.id || '', headName: head?.email || '' }); } catch (e) { throw new Error(e.status === 409 ? 'That department already exists.' : e.message); } toast('Department added.'); refresh(); };
FORM['class-teacher'] = async f => { guard(); const { classes, staff } = window.__acad, t = staff.find(m => m.id === f.elements.teacher.value), c = classes.find(x => x.id === f.elements.classId.value); if (!t || !c) throw new Error('Choose a class and a teacher.'); await S.api.commit([S.api.write(`${base('classes')}/${c.id}`, { classTeacherUid: t.id, classTeacherName: t.email }, { mask: ['classTeacherUid', 'classTeacherName'] }), S.api.write(`${base('members')}/${t.id}`, { assignedClasses: unionClasses(t, c.id) }, { mask: ['assignedClasses'] })]); await audit('class.teacher', c.id); toast('Class teacher assigned.'); refresh(); };
FORM['alloc-add'] = async f => {
  guard(); const { classes, subjects, alloc, staff } = window.__acad, t = staff.find(m => m.id === f.elements.teacher.value), classId = f.elements.classId.value, subjectId = f.elements.subjectId.value; if (!t) throw new Error('Choose a teacher.');
  assignSubjectTeacher(alloc, { teacherId: t.id, classId, subjectId }, new Set(classes.map(c => c.id)), new Set(subjects.map(s => s.id)));
  try { await S.api.commit([S.api.write(`${base('assignments')}/${classId}__${subjectId}`, { tenantId: sid(), classId, subjectId, teacherUid: t.id, teacherName: t.email, kind: 'subject' }, { mustNotExist: true }), S.api.write(`${base('members')}/${t.id}`, { assignedClasses: unionClasses(t, classId) }, { mask: ['assignedClasses'] })]); } catch (e) { throw new Error(e.status === 409 ? 'This subject already has a teacher in this class.' : e.message); } await audit('subject.allocate', `${classId}/${subjectId}`); toast('Subject allocated.'); refresh();
};
ACT['alloc-del'] = async el => { guard(); await S.api.remove(`${base('assignments')}/${el.dataset.id}`); await audit('subject.deallocate', el.dataset.id); toast('Allocation removed.'); refresh(); };
document.addEventListener('change', async e => {
  if (!e.target.matches('[data-allocimport]')) return; const out = document.querySelector('#alloc-preview'), file = e.target.files[0]; if (!file) return;
  try { const [head, ...body] = parseCSV(await file.text()), h = head.map(x => x.trim()), miss = ['classId', 'subjectId', 'teacherEmail'].filter(c => !h.includes(c)); if (miss.length) throw new Error('Missing columns: ' + miss.join(', '));
    const { classes, subjects, alloc, staff } = window.__acad, have = new Set(alloc.map(a => `${a.classId}__${a.subjectId}`)), seen = new Set(), valid = [], errors = [];
    body.forEach((r, i) => { const o = Object.fromEntries(h.map((k, j) => [k, (r[j] || '').trim()])), errs = [], t = staff.find(m => m.email.toLowerCase() === o.teacherEmail.toLowerCase()), key = `${o.classId}__${o.subjectId}`;
      if (!classes.some(c => c.id === o.classId)) errs.push('unknown class'); if (!subjects.some(s => s.id === o.subjectId)) errs.push('unknown subject'); if (!t) errs.push('teacher is not a staff member'); if (have.has(key) || seen.has(key)) errs.push('subject already has a teacher in this class'); seen.add(key);
      errs.length ? errors.push({ line: i + 2, errors: errs }) : valid.push({ ...o, t }); });
    window.__allocimport = valid; out.innerHTML = `<p id="alloc-summary"><strong>${valid.length}</strong> valid, <strong>${errors.length}</strong> with errors.</p>${errors.length ? tableHTML(['Line', 'Problems'], errors.map(x => `<tr><td>${x.line}</td><td>${esc(x.errors.join('; '))}</td></tr>`)) : ''}${valid.length ? `<button class="btn primary" data-act="alloc-import-commit" type="button">Allocate ${valid.length}</button>` : ''}`; } catch (er) { out.innerHTML = `<div class="err" role="alert">${esc(er.message)}</div>`; }
});
ACT['alloc-import-commit'] = async () => { guard(); const rows = window.__allocimport || [], mem = {}; const writes = rows.map(r => { const t = mem[r.t.id] || (mem[r.t.id] = { ...r.t }); t.assignedClasses = unionClasses(t, r.classId); return S.api.write(`${base('assignments')}/${r.classId}__${r.subjectId}`, { tenantId: sid(), classId: r.classId, subjectId: r.subjectId, teacherUid: r.t.id, teacherName: r.t.email, kind: 'subject' }, { mustNotExist: true }); }); Object.values(mem).forEach(t => writes.push(S.api.write(`${base('members')}/${t.id}`, { assignedClasses: t.assignedClasses }, { mask: ['assignedClasses'] }))); await S.api.commit(writes); await audit('subject.allocate-bulk', 'csv', { n: rows.length }); toast(`${rows.length} allocation(s) saved.`); refresh(); };

// Subject-level scope for teachers who have allocations (class-level scope is also enforced by Firestore rules).
async function checkAssigned(classId, subjectId) { if (allowed('school.manage') || allowed('results.publish')) return; const mine = await q('assignments', { where: [['teacherUid', '==', uid()]] }); if (mine.length && !mine.some(a => a.classId === classId && a.subjectId === subjectId)) throw new Error('You are not assigned to teach this subject in this class.'); }
const origLoad = FORM['scores-load'], origSave = FORM['scores-save'];
FORM['scores-load'] = async f => { await checkAssigned(f.elements.classId.value, f.elements.subjectId.value); return origLoad(f); };
FORM['scores-save'] = async f => { await checkAssigned(window.__sheet.classId, window.__sheet.subjectId); return origSave(f); };

// ===================== Bulk score upload (fills the loaded sheet for review) & bulk invitations =====================
const origScores = VIEWS.scores;
VIEWS.scores = async () => (await origScores()) + `<div class="panel"><h2>Bulk upload</h2><p class="hint">Load the class sheet first, then choose a CSV: admissionNo plus one column per component (use the component names shown in the sheet’s keys). Values fill the sheet for you to review; nothing is saved until you press Save scores.</p><button class="btn" data-act="score-template" type="button">Download template for the loaded sheet</button> <input type="file" accept=".csv" data-scoreimport aria-label="Scores CSV"><div id="score-import-out"></div></div>`;
ACT['score-template'] = () => { const sh = window.__sheet; if (!sh) throw new Error('Load the class sheet first.'); const sc = S.school.assessmentScheme || DEFAULT_SCHEME; download('scores-template.csv', toCSV([['admissionNo', ...sc.components.map(c => c.key)], ...sh.stu.map(s => [s.admissionNo, ...sc.components.map(() => '')])])); };
document.addEventListener('change', async e => {
  if (!e.target.matches('[data-scoreimport]')) return; const out = document.querySelector('#score-import-out'), file = e.target.files[0]; if (!file) return;
  try { const sh = window.__sheet; if (!sh || !document.querySelector('#score-sheet form')) throw new Error('Load the class sheet first.'); const sc = S.school.assessmentScheme || DEFAULT_SCHEME, [head, ...body] = parseCSV(await file.text()), h = head.map(x => x.trim());
    if (!h.includes('admissionNo')) throw new Error('Missing column: admissionNo'); const keys = sc.components.map(c => c.key), unknown = h.filter(c => c !== 'admissionNo' && !keys.includes(c)); if (unknown.length) throw new Error('Unknown column(s): ' + unknown.join(', ') + '. Expected: ' + keys.join(', '));
    let filled = 0; const errors = [];
    body.forEach((r, i) => { const o = Object.fromEntries(h.map((k, j) => [k, (r[j] || '').trim()])), s = sh.stu.find(x => x.admissionNo === o.admissionNo), tr = s && document.querySelector(`#score-sheet tr[data-sid="${CSS.escape(s.id)}"]`);
      if (!s) { errors.push(`Line ${i + 2}: unknown admission number ${o.admissionNo}`); return; } if (!tr || tr.querySelector('input:disabled')) { errors.push(`Line ${i + 2}: ${o.admissionNo} is locked or not on this sheet`); return; }
      const scores = {}; keys.forEach(k => { if (o[k] !== '' && o[k] !== undefined) scores[k] = Number(o[k]); }); const bad = validateScores(sc, scores); const probs = bad.errors; if (probs.length) { errors.push(`Line ${i + 2}: ${probs.join(', ')}`); return; }
      keys.forEach(k => { if (scores[k] !== undefined) tr.querySelector(`[name="${CSS.escape(k)}"]`).value = scores[k]; }); filled++; });
    out.innerHTML = `<p id="score-import-summary"><strong>${filled}</strong> row(s) filled into the sheet${errors.length ? `, <strong>${errors.length}</strong> skipped` : ''}. Review, then press Save scores.</p>${errors.length ? `<ul>${errors.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`; } catch (er) { out.innerHTML = `<div class="err" role="alert">${esc(er.message)}</div>`; }
});
const origPeople = VIEWS.people;
VIEWS.people = async () => (await origPeople()) + `<div class="panel"><h2>Bulk invitations (CSV)</h2><p class="hint">Columns: email, role, classes, students (separate several values with ;). <a href="templates/teachers.csv" download>Teacher template</a>. You receive a CSV of codes to distribute; nothing is emailed automatically.</p><input type="file" accept=".csv" data-inviteimport aria-label="Invitation CSV"><div id="invite-preview"></div></div>`;
document.addEventListener('change', async e => {
  if (!e.target.matches('[data-inviteimport]')) return; const out = document.querySelector('#invite-preview'), file = e.target.files[0]; if (!file) return; const roles = Object.keys(ROLES).filter(r => !['platformOwner', 'superAdmin', 'reseller'].includes(r));
  try { const p = previewImport(await file.text(), { required: ['email', 'role'], unique: 'email', rules: { email: v => EMAIL.test(v), role: v => roles.includes(v) } }); if (p.fatal) throw new Error(p.fatal); window.__invimport = p.valid;
    out.innerHTML = `<p id="invite-summary"><strong>${p.valid.length}</strong> valid, <strong>${p.errors.length}</strong> with errors.</p>${p.errors.length ? tableHTML(['Line', 'Problems'], p.errors.map(x => `<tr><td>${x.line}</td><td>${esc(x.errors.join('; '))}</td></tr>`)) : ''}${p.valid.length ? `<button class="btn primary" data-act="invite-import-commit" type="button">Create ${p.valid.length} invitation(s)</button>` : ''}`; } catch (er) { out.innerHTML = `<div class="err" role="alert">${esc(er.message)}</div>`; }
});
ACT['invite-import-commit'] = async () => { guard(); const rows = window.__invimport || [], list = rows.map(r => ({ ...r, code: rid().slice(0, 12) })), split = s => (s || '').split(';').map(x => x.trim()).filter(Boolean);
  for (let i = 0; i < list.length; i += 400) await S.api.commit(list.slice(i, i + 400).map(r => S.api.write(`${base('invites')}/${r.code}`, { tenantId: sid(), email: r.email.toLowerCase(), role: r.role, classIds: split(r.classes), studentIds: split(r.students).map(docId), used: false, createdBy: uid() }, { mustNotExist: true, serverTime: ['createdAt'] })));
  await audit('invites.bulk', 'csv', { n: list.length }); download('invitations.csv', toCSV([['email', 'role', 'schoolId', 'code'], ...list.map(r => [r.email, r.role, sid(), r.code])])); toast(`${list.length} invitation(s) created. The code list was downloaded.`); refresh(); };

// ===================== Custom roles (narrow a built-in role; Firestore rules remain the ceiling) =====================
const basePerms = b => (ROLES[b] || []).filter(p => PERMISSIONS.includes(p));
const permBoxes = b => basePerms(b).map(p => `<label style="display:inline-block;margin:0 12px 6px 0"><input type="checkbox" name="perm" value="${esc(p)}" checked> ${esc(p)}</label>`).join('');
VIEWS.roles = async () => {
  const [roles, mem] = await Promise.all([q('roles'), q('members')]), staff = mem.filter(m => !['student', 'parent'].includes(m.role) && m.id !== uid()), bases = Object.keys(ROLES).filter(r => !['platformOwner', 'superAdmin', 'reseller', 'student', 'parent', 'schoolAdmin'].includes(r));
  window.__roles = roles; window.__rmem = staff;
  return heading('Custom roles', 'A custom role takes a built-in role and removes permissions you do not want it to have. It can never grant more than the built-in role (the database rules are the ceiling).')
    + `<div class="panel"><h2>Create a role</h2><form data-form="role-add" novalidate><div class="inline-form">${field('Role name', 'name')}${field('Based on', 'base', { options: bases, attrs: 'data-rolebase' })}</div><fieldset class="field"><legend>Permissions to keep</legend><div id="perm-boxes">${permBoxes(bases[0])}</div></fieldset><button class="btn primary" type="submit">Save role</button></form></div>`
    + `<div class="panel"><h2>Assign to a staff member</h2><form data-form="role-assign" class="inline-form" novalidate>${field('Staff member', 'member', { options: staff.map(m => [m.id, `${m.email} (${m.role})`]) })}${field('Custom role', 'role', { options: [['', '– none (built-in role)'], ...roles.map(r => [r.id, `${r.id} (based on ${r.base})`])], required: false })}<button class="btn primary" type="submit">Assign</button></form></div>`
    + `<div class="panel"><h2>Roles</h2>${tableHTML(['Role', 'Based on', 'Permissions', 'Assigned to'], roles.map(r => `<tr><td>${esc(r.id)}</td><td>${esc(r.base)}</td><td>${esc((r.permissions || []).join(', '))}</td><td>${esc(mem.filter(m => m.customRole === r.id).map(m => m.email).join(', '))}</td></tr>`), 'No custom roles yet.')}</div>`;
};
document.addEventListener('change', e => { if (e.target.matches('[data-rolebase]')) document.querySelector('#perm-boxes').innerHTML = permBoxes(e.target.value); });
FORM['role-add'] = async f => {
  guard(); const name = slug(f.elements.name.value), b = f.elements.base.value, perms = [...f.querySelectorAll('[name=perm]:checked')].map(x => x.value); if (!name) throw new Error('Enter a role name.'); if (perms.some(p => !basePerms(b).includes(p))) throw new Error('A custom role cannot have permissions its base role lacks.');
  if (!perms.length) throw new Error('Keep at least one permission.'); const def = defineCustomRole(name, perms);
  try { await S.api.create(`${base('roles')}/${name}`, { tenantId: sid(), base: b, permissions: def[name] }); } catch (e) { throw new Error(e.status === 409 ? 'A role with that name already exists.' : e.message); }
  await audit('role.create', name); toast('Role saved.'); refresh();
};
FORM['role-assign'] = async f => { guard(); const m = window.__rmem.find(x => x.id === f.elements.member.value), rid_ = f.elements.role.value, r = window.__roles.find(x => x.id === rid_); if (!m) throw new Error('Choose a staff member.'); if (rid_ && r.base !== m.role) throw new Error(`That role is based on ${r.base}; this person is a ${m.role}.`); await S.api.update(`${base('members')}/${m.id}`, { customRole: rid_ }); await audit('role.assign', m.id, { role: rid_ }); toast(rid_ ? 'Role assigned. It applies the next time they sign in.' : 'Custom role removed.'); refresh(); };

// ===================== Report card (full layout + protected Drive photo/logo resolution) =====================
ACT['print-card'] = async el => {
  const row = window.__compiled.rows.find(r => r.student.id === el.dataset.sid), sc = S.school, classId = row.subjects.length ? el.dataset.cls || document.querySelector('form[data-form=results-load] [name=classId]').value : '';
  const session = window.__compiled.session || sc.currentSession, term = window.__compiled.term || sc.currentTerm;
  const [st, subjects, att, rem] = await Promise.all([
    S.api.get(`${sch()}/students/${row.student.id}`),
    subjList(),
    q('attendance', { where: [['classId', '==', classId], ['studentId', '==', row.student.id]], limit: 400 }).catch(() => []),
    q('remarks', { where: [['classId', '==', classId], ['studentId', '==', row.student.id]] }).catch(() => [])
  ]);
  const ok = rem.filter(r => r.approved && r.session === session && r.term === term), cls = ok.find(r => r.kind === 'class'), minAvg = sc.promotionRule?.minAverage ?? 40, scheme = sc.assessmentScheme || DEFAULT_SCHEME;
  let photoSrc = '', logoSrc = '';
  if (st?.photoFileId) try { photoSrc = (await getProtectedFileBlobUrl(st.photoFileId)).url; } catch {}
  if (sc?.logoFileId) try { logoSrc = (await getProtectedFileBlobUrl(sc.logoFileId)).url; } catch {}
  document.querySelector('#printArea').innerHTML = reportCardHTML(sc, row, {
    classTeacher: cls?.text || '',
    principal: cls?.principalRemark || '',
    photoUrl: st?.photoUrl,
    photoSrc,
    logoSrc,
    ratings: cls?.ratings,
    attendance: { present: att.filter(a => a.status !== 'absent').length, total: att.length },
    promotion: row.average >= minAvg ? 'Eligible for promotion' : 'Repeat recommended (final decision by the school)',
    subjectNames: Object.fromEntries(subjects.map(s => [s.id, s.name])),
    subjectRemarks: Object.fromEntries(ok.filter(r => r.kind === 'subject').map(r => [r.subjectId, r.text])),
    gradeKey: scheme.grades,
    session,
    term
  });
  window.print();
};
