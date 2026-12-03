import { S, esc, slug, docId, toast, field, statusPill, tableHTML, heading, download } from './state.js';
import { VIEWS, FORM, ACT, addNav, q, base, sid, guard, audit, sch, classList, subjList, studentsFor, allStudents, scoped } from './views.js';
import { allowed, refresh } from './main.js';
import { hasFeature } from '../core/subscription.js';
import { money, fmtDate } from './views2.js';
import { toMinor, balance } from '../core/money.js';
import { createFeeStructure, generateBill, instalmentPlan, recordPayment } from '../core/finance.js';
import { collection, attendanceRate } from '../core/analytics.js';
import { toCSV } from '../core/csv.js';
import { addCopies, borrow, giveBack, overdue } from '../core/library.js';
import { markScan } from '../core/qr.js';
import { qrSVG } from '../core/qrcode.js';
import { notify, attendanceAlerts } from '../core/notifications.js';
import { timetableConflicts } from '../core/school.js';

addNav('attendance', 'Attendance', 'attendance.write');
addNav('idcards', 'ID cards', 'school.manage');
addNav('finance', 'Finance', 'finance.read', 'finance');
addNav('library', 'Library', 'library.manage', 'library');
addNav('notices', 'Notices', '*member*');
addNav('timetable', 'Timetable & calendar', '*member*');
const uid = () => S.user.uid, rid = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16), today = () => new Date().toISOString().slice(0, 10);
const cur = () => S.school.currency || 'NGN';

// ===================== Finance =====================
VIEWS.finance = async () => {
  const [classes, structs, bills, pays, exps, stu] = await Promise.all([classList(), q('feeStructures'), q('bills', { limit: 1000 }), q('payments', { limit: 3000 }), q('expenses', { limit: 500 }), allStudents()]);
  const nm = Object.fromEntries(stu.map(s => [s.id, `${s.firstName} ${s.lastName}`])), w = allowed('finance.write');
  window.__fin = { bills, pays, structs, stu, nm }; pays.forEach(p => { window.__receipts[p.id] = { ...p, studentName: nm[p.studentId] }; });
  const rows = bills.map(b => { const p = pays.filter(x => x.billId === b.id), bal = balance(b.netMinor, p); return { b, bal, paid: b.netMinor - bal }; });
  const sum = collection(bills, pays), spent = exps.reduce((a, e) => a + e.amountMinor, 0);
  return heading('Finance', `Currency ${cur()}. Amounts are stored as whole minor units.`, '<button class="btn" data-act="export-outstanding" type="button">Export outstanding</button>')
    + `<div class="stats-grid"><div class="stat-card"><div class="stat-label">Billed</div><div class="stat-value" id="k-billed">${money(sum.billedMinor)}</div></div><div class="stat-card"><div class="stat-label">Collected</div><div class="stat-value" id="k-collected">${money(sum.collectedMinor)}</div></div><div class="stat-card"><div class="stat-label">Outstanding</div><div class="stat-value" id="k-outstanding">${money(sum.outstandingMinor)}</div></div><div class="stat-card"><div class="stat-label">Expenses</div><div class="stat-value">${money(spent)}</div><div class="stat-foot">Net ${money(sum.collectedMinor - spent)}</div></div></div>`
    + (w ? `<div class="panel"><h2>Fee structure</h2><form data-form="fee-add" novalidate><div class="inline-form">${field('Name', 'name')}${field('Class', 'classId', { options: classes.map(c => [c.id, c.name]) })}</div>${field('Items (one per line: Name = amount)', 'items', { type: 'textarea', hint: 'Example: Tuition = 85000.00' })}<button class="btn primary" type="submit">Save fee structure</button></form></div>
    <div class="panel"><h2>Generate bills</h2><form data-form="bill-gen" class="inline-form" novalidate>${field('Fee structure', 'structId', { options: structs.length ? structs.map(s => [s.id, `${s.name} (${money(s.totalMinor)})`]) : [['', 'Create a structure first']] })}${field('Discount %', 'discount', { type: 'number', value: 0, attrs: 'min="0" max="100" step="any"', required: false })}${field('Scholarship / discount label', 'label', { required: false })}${field('Instalments', 'count', { type: 'number', value: 1, attrs: 'min="1" max="12"' })}<button class="btn primary" type="submit">Bill the whole class</button></form></div>
    <div class="panel"><h2>Record a payment</h2><form data-form="pay-add" class="inline-form" novalidate>${field('Bill', 'billId', { options: rows.filter(r => r.bal > 0).map(r => [r.b.id, `${nm[r.b.studentId] || r.b.studentId} – ${r.b.structureName} (owes ${money(r.bal)})`]) })}${field('Reference', 'ref', { hint: 'Bank/transfer/receipt reference. Must be unique.' })}${field('Amount', 'amount', { hint: 'e.g. 25000.00' })}${field('Method', 'method', { options: ['cash', 'bank transfer', 'POS', 'cheque'] })}<button class="btn primary" type="submit">Record verified payment</button></form><p class="hint">Recording a payment confirms that you personally verified it. No payment gateway is connected.</p></div>` : '')
    + `<div class="panel"><h2>Student bills</h2>${tableHTML(['Student', 'Bill', 'Net', 'Paid', 'Balance', 'Status'], rows.sort((a, c) => c.bal - a.bal).map(r => `<tr><td>${esc(nm[r.b.studentId] || r.b.studentId)}</td><td>${esc(r.b.structureName)} ${esc(r.b.session)} T${r.b.term}</td><td>${money(r.b.netMinor)}</td><td>${money(r.paid)}</td><td data-bal="${r.bal}">${money(r.bal)}</td><td>${statusPill(r.bal === 0 ? 'active' : r.paid > 0 ? 'pending' : 'inactive')}</td></tr>`), 'No bills yet.')}</div>`
    + `<div class="panel"><h2>Payments & receipts</h2>${tableHTML(['Receipt', 'Student', 'Ref', 'Amount', 'Method', ''], pays.sort((a, c) => (c.at || 0) - (a.at || 0)).slice(0, 100).map(p => `<tr><td>${esc(p.receiptNo)}</td><td>${esc(nm[p.studentId] || p.studentId)}</td><td>${esc(p.ref)}</td><td>${money(p.amountMinor)}</td><td>${esc(p.method)}</td><td><button class="btn" data-act="print-receipt" data-id="${esc(p.id)}" type="button">Receipt</button></td></tr>`), 'No payments yet.')}</div>`
    + `<div class="panel"><h2>Expenses</h2>${w ? `<form data-form="exp-add" class="inline-form" novalidate>${field('Category', 'category', { options: ['salaries', 'utilities', 'maintenance', 'supplies', 'events', 'other'] })}${field('Description', 'description')}${field('Amount', 'amount')}<button class="btn primary" type="submit">Add expense</button></form>` : ''}${tableHTML(['Category', 'Description', 'Amount'], exps.map(e => `<tr><td>${esc(e.category)}</td><td>${esc(e.description)}</td><td>${money(e.amountMinor)}</td></tr>`), 'No expenses recorded.')}</div>`;
};
FORM['fee-add'] = async f => {
  guard(); const v = n => f.elements[n].value.trim(), items = v('items').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [n, a] = l.split('='); if (!a) throw new Error(`Line "${l}" must look like Name = amount.`); return { name: n.trim(), amountMinor: toMinor(a, cur()) }; });
  const st = createFeeStructure({ name: v('name'), classId: v('classId'), session: S.school.currentSession, term: S.school.currentTerm, items }); if (!st.session) throw new Error('Set the academic session first.');
  const id = docId(`${slug(st.name)}_${st.classId}_${st.session}_${st.term}`); try { await S.api.create(`${base('feeStructures')}/${id}`, { tenantId: sid(), ...st }); } catch (e) { throw new Error(e.status === 409 ? 'That fee structure already exists.' : e.message); }
  await audit('fee.structure', id); toast('Fee structure saved.'); refresh();
};
FORM['bill-gen'] = async f => {
  guard(); const st = window.__fin.structs.find(s => s.id === f.elements.structId.value); if (!st) throw new Error('Choose a fee structure.');
  const pct = Number(f.elements.discount.value || 0), label = f.elements.label.value.trim(), count = Number(f.elements.count.value || 1), disc = pct > 0 ? [{ type: 'percentBps', value: Math.round(pct * 100), label: label || 'Discount' }] : [];
  const students = await studentsFor(st.classId); if (!students.length) throw new Error('This class has no students.'); let made = 0, skipped = 0;
  for (const s of students) { const bill = generateBill(s, st, disc, []), plan = count > 1 ? instalmentPlan(bill.netMinor, count, Date.now() + 30 * 864e5) : null;
    try { await S.api.create(`${base('bills')}/${docId(`${st.session}_${st.term}_${st.id}_${s.id}`)}`, { tenantId: sid(), ...bill, structureId: st.id, classId: st.classId, instalments: plan }, { serverTime: ['createdAt'] }); made++; } catch (e) { if (e.status === 409) skipped++; else throw e; } }
  await audit('bills.generate', st.id, { made, skipped }); toast(`${made} bill(s) generated${skipped ? `, ${skipped} already existed` : ''}.`); refresh();
};
FORM['pay-add'] = async f => {
  guard(); const { bills, pays } = window.__fin, bill = bills.find(b => b.id === f.elements.billId.value); if (!bill) throw new Error('No outstanding bill selected.');
  const r = recordPayment(bill, pays.filter(p => p.billId === bill.id), { ref: f.elements.ref.value.trim(), amountMinor: toMinor(f.elements.amount.value, cur()), method: f.elements.method.value, verifiedBy: uid() });
  const receiptNo = 'RC-' + Date.now().toString(36).toUpperCase() + rid().slice(0, 3).toUpperCase();
  try { await S.api.create(`${base('payments')}/${docId(r.payment.ref)}`, { tenantId: sid(), billId: bill.id, studentId: bill.studentId, ref: r.payment.ref, amountMinor: r.payment.amountMinor, method: r.payment.method, status: 'verified', verifiedBy: uid(), receiptNo }, { serverTime: ['at'] }); } catch (e) { throw new Error(e.status === 409 ? 'A payment with that reference already exists.' : e.message); }
  await audit('payment.record', r.payment.ref, { amountMinor: r.payment.amountMinor }); toast(`Payment recorded. Receipt ${receiptNo}. Balance ${money(r.balanceMinor)}.`); refresh();
};
FORM['exp-add'] = async f => { guard(); await S.api.create(`${base('expenses')}/${rid()}`, { tenantId: sid(), category: f.elements.category.value, description: f.elements.description.value.trim(), amountMinor: toMinor(f.elements.amount.value, cur()), by: uid() }, { serverTime: ['at'] }); toast('Expense added.'); refresh(); };
Object.assign(ACT, {
  'export-outstanding'() { const { bills, pays, nm } = window.__fin; download('outstanding.csv', toCSV([['student', 'bill', 'netMinor', 'balanceMinor'], ...bills.map(b => [nm[b.studentId] || b.studentId, `${b.structureName} ${b.session} T${b.term}`, b.netMinor, balance(b.netMinor, pays.filter(p => p.billId === b.id))]).filter(r => r[3] > 0)])); },
  'print-receipt'(el) { const p = window.__receipts[el.dataset.id]; if (!p) throw new Error('Receipt not found.'); document.querySelector('#printArea').innerHTML = `<article class="report-card"><h1>${esc(S.school.name)}</h1><h2>Payment receipt ${esc(p.receiptNo)}</h2><table><tr><th>Student</th><td>${esc(p.studentName || p.studentId)}</td></tr><tr><th>Amount</th><td>${money(p.amountMinor)}</td></tr><tr><th>Method</th><td>${esc(p.method)}</td></tr><tr><th>Reference</th><td>${esc(p.ref)}</td></tr><tr><th>Date</th><td>${esc(fmtDate(p.at))}</td></tr></table><p>Verified by school staff. This receipt is not proof of a gateway payment.</p></article>`; window.print(); },
});

// ===================== Attendance, QR scanning, visitors =====================
VIEWS.attendance = async () => {
  const classes = await scoped(), isAdmin = allowed('school.manage');
  const todayRecs = isAdmin ? await q('attendance', { where: [['date', '==', today()], ['status', '==', 'absent']] }) : [];
  return heading('Attendance', 'Class registers, QR scanning, staff and visitors')
    + `<div class="panel"><h2>Class register</h2><form data-form="att-load" class="inline-form" novalidate>${field('Class', 'classId', { options: classes.map(c => [c.id, c.name]) })}${field('Date', 'date', { type: 'date', value: today() })}${field('Lesson / period (optional)', 'lesson', { required: false })}<button class="btn primary" type="submit">Open register</button></form><div id="att-sheet"></div></div>`
    + `<div class="panel"><h2>Scan ID card</h2><form data-form="scan" class="inline-form" novalidate>${field('Scanned code', 'code', { attrs: 'autocomplete="off" autofocus', hint: 'Use a USB/Bluetooth scanner, type the code, or use the camera.' })}${field('Event (optional)', 'event', { required: false })}<button class="btn primary" type="submit">Record</button><button class="btn" data-act="cam-scan" type="button">Use camera</button></form><video id="cam" hidden playsinline style="max-width:320px"></video><div id="scan-out" role="status"></div></div>`
    + (isAdmin ? `<div class="panel"><h2>Absent today (${todayRecs.length})</h2>${tableHTML(['Student', 'Class', 'Reason'], todayRecs.map(r => `<tr><td>${esc(r.studentId)}</td><td>${esc(r.classId)}</td><td>${esc(r.reason || '')}</td></tr>`), 'No absences recorded today.')}<button class="btn" data-act="send-att-alerts" type="button">Send absence alerts (3+ days)</button></div>
    <div class="panel"><h2>Staff register</h2><form data-form="staff-load" novalidate><button class="btn" type="submit">Open staff register</button></form><div id="staff-sheet"></div></div>` : '')
    + `<div class="panel"><h2>Visitor check-in</h2><form data-form="visitor" class="inline-form" novalidate>${field('Name', 'name')}${field('Purpose', 'purpose')}${field('Visiting', 'host', { required: false })}<button class="btn primary" type="submit">Check in</button></form><div id="visitor-out"></div></div>`;
};
FORM['att-load'] = async f => {
  const classId = f.elements.classId.value, date = f.elements.date.value, [stu, ex] = await Promise.all([studentsFor(classId), q('attendance', { where: [['classId', '==', classId], ['date', '==', date]] })]), by = Object.fromEntries(ex.map(r => [r.studentId, r]));
  window.__att = { classId, date, lesson: f.elements.lesson.value.trim(), by };
  document.querySelector('#att-sheet').innerHTML = `<form data-form="att-save" data-custom-validation novalidate id="register">${tableHTML(['Student', 'Present', 'Late', 'Absent', 'Reason'], stu.map(s => { const cs = by[s.id]?.status || 'present'; return `<tr data-sid="${esc(s.id)}"><td>${esc(s.firstName)} ${esc(s.lastName)}</td>${['present', 'late', 'absent'].map(k => `<td><input type="radio" name="st-${esc(s.id)}" value="${k}" ${cs === k ? 'checked' : ''} aria-label="${k}: ${esc(s.firstName)} ${esc(s.lastName)}"></td>`).join('')}<td><input class="grid-input" style="width:160px" data-reason value="${esc(by[s.id]?.reason || '')}" aria-label="Absence reason"></td></tr>`; }), 'No students in this class.')}${stu.length ? '<button class="btn primary" type="submit">Save register</button> <button class="btn" data-act="print-register" type="button">Print register</button>' : ''}</form>`;
};
FORM['att-save'] = async f => {
  guard(); const { classId, date, lesson } = window.__att; let n = 0;
  for (const tr of f.querySelectorAll('tr[data-sid]')) { const id = tr.dataset.sid, st = tr.querySelector('input:checked').value; await S.api.set(`${base('attendance')}/${docId(`${date}_student_${id}`)}`, { tenantId: sid(), studentId: id, classId, date, status: st, reason: st === 'absent' ? tr.querySelector('[data-reason]').value.trim() : '', lesson, kind: 'student', method: 'manual', recordedBy: uid() }, { serverTime: ['recordedAt'] }); n++; }
  await audit('attendance.save', `${classId}/${date}`, { n }); toast(`Register saved for ${n} student(s).`);
};
FORM['staff-load'] = async () => { const mem = (await q('members')).filter(m => !['student', 'parent'].includes(m.role)); window.__staff = mem; document.querySelector('#staff-sheet').innerHTML = `<form data-form="staff-save" data-custom-validation novalidate>${tableHTML(['Staff', 'Role', 'Present', 'Late', 'Absent'], mem.map(m => `<tr data-uid="${esc(m.id)}"><td>${esc(m.email)}</td><td>${esc(m.role)}</td>${['present', 'late', 'absent'].map(k => `<td><input type="radio" name="sf-${esc(m.id)}" value="${k}" ${k === 'present' ? 'checked' : ''} aria-label="${k}: ${esc(m.email)}"></td>`).join('')}</tr>`))}<button class="btn primary" type="submit">Save staff register</button></form>`; };
FORM['staff-save'] = async f => { guard(); let n = 0; for (const tr of f.querySelectorAll('tr[data-uid]')) { const id = tr.dataset.uid; await S.api.set(`${base('attendance')}/${docId(`${today()}_staff_${id}`)}`, { tenantId: sid(), studentId: id, classId: '-', date: today(), status: tr.querySelector('input:checked').value, kind: 'staff', method: 'manual', recordedBy: uid() }, { serverTime: ['recordedAt'] }); n++; } toast(`Staff register saved (${n}).`); };
FORM.scan = async f => {
  guard(); const code = f.elements.code.value.trim(), out = document.querySelector('#scan-out'); if (!code) return;
  const qr = await S.api.get(`${base('qrIds')}/${docId(code)}`);
  if (!qr || !qr.active) { out.innerHTML = '<div class="err" role="alert">Unknown or revoked ID card.</div>'; throw new Error('Unknown or revoked ID card.'); }
  const date = today(), id = docId(`${date}_${qr.subjectType}_${qr.subjectId}`), prior = await S.api.get(`${base('attendance')}/${id}`);
  const [hh, mm] = String(S.school.policies?.lateAfter || '08:15').split(':').map(Number), now = new Date(), late = now.getHours() * 60 + now.getMinutes() > hh * 60 + mm;
  const res = markScan(prior ? [{ subjectId: qr.subjectId, date }] : [], { subjectId: qr.subjectId, date, now: late ? 2 : 0, lateAfter: 1 });
  if (res.duplicate) { out.innerHTML = `<div class="banner">Already checked in today: ${esc(qr.label || qr.subjectId)}.</div>`; return; }
  let classId = '-'; if (qr.subjectType === 'student') classId = (await S.api.get(`${sch()}/students/${qr.subjectId}`))?.classId || '-';
  await S.api.create(`${base('attendance')}/${id}`, { tenantId: sid(), studentId: qr.subjectId, classId, date, status: late ? 'late' : 'present', kind: qr.subjectType, method: 'qr', event: f.elements.event.value.trim(), recordedBy: uid() }, { serverTime: ['recordedAt'] });
  out.innerHTML = `<div class="okmsg">${esc(qr.label || qr.subjectId)} checked in${late ? ' (late)' : ''}.</div>`; f.elements.code.value = ''; f.elements.code.focus();
};
FORM.visitor = async f => { guard(); const id = rid(); await S.api.create(`${base('visitors')}/${id}`, { tenantId: sid(), name: f.elements.name.value.trim(), purpose: f.elements.purpose.value.trim(), host: f.elements.host.value.trim(), date: today(), recordedBy: uid() }, { serverTime: ['checkedInAt'] }); toast('Visitor checked in.'); f.reset(); };
Object.assign(ACT, {
  'print-register'() { const t = document.querySelector('#register table').outerHTML; document.querySelector('#printArea').innerHTML = `<article class="report-card"><h1>${esc(S.school.name)}: attendance register</h1><p>${esc(window.__att.classId)} · ${esc(window.__att.date)}</p>${t}</article>`; window.print(); },
  async 'cam-scan'() {
    if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) throw new Error('Camera scanning is not supported in this browser. Use a handheld scanner or type the code.');
    const v = document.querySelector('#cam'), stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }), det = new BarcodeDetector({ formats: ['qr_code'] }); v.hidden = false; v.srcObject = stream; await v.play();
    const loop = async () => { if (v.hidden) return; const codes = await det.detect(v).catch(() => []); if (codes[0]) { stream.getTracks().forEach(t => t.stop()); v.hidden = true; const f = document.querySelector('form[data-form=scan]'); f.elements.code.value = codes[0].rawValue; f.requestSubmit(); return; } setTimeout(loop, 300); }; loop();
  },
  async 'send-att-alerts'() { guard(); const from = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10), recs = await q('attendance', { where: [['date', '>=', from]], limit: 2000 }); const alerts = attendanceAlerts(recs.filter(r => r.kind === 'student').map(r => ({ studentId: r.studentId, date: r.date, status: r.status })), 3); if (!alerts.length) { toast('No student has 3 or more consecutive absences.'); return; } for (const a of alerts) await sendTo(a.studentId, 'attendance', 'Attendance alert', `Your child has been absent ${a.consecutive} school days in a row. Please contact the school.`); toast(`${alerts.length} alert(s) sent.`); },
});
async function sendTo(studentId, kind, title, body) {
  const mem = await q('members', { where: [['linkedStudentIds', 'array-contains', studentId]] }), n = notify({ tenantId: sid(), kind, title, body, audience: { userIds: mem.map(m => m.id), roles: ['schoolAdmin'] } });
  await S.api.create(`${base('notifications')}/${rid()}`, { tenantId: sid(), kind, title: n.title, body: n.body, audienceUsers: mem.map(m => m.id), audienceRoles: ['schoolAdmin'], createdBy: uid(), channel: 'in-app' }, { serverTime: ['createdAt'] });
}

// ===================== ID cards =====================
VIEWS.idcards = async () => {
  const [stu, mem, qrs] = await Promise.all([q('students', { limit: 300 }), q('members'), q('qrIds', { limit: 1000 })]), by = Object.fromEntries(qrs.map(x => [x.id, x]));
  window.__idc = { stu, mem, by };
  return heading('Digital ID cards', 'QR codes hold a random identifier only: no name, class or other personal data. Revoking a card stops it working immediately.', '<button class="btn" data-act="print-cards" type="button">Print issued cards</button>')
    + `<div class="panel"><h2>Students</h2>${tableHTML(['Admission no.', 'Name', 'Card', ''], stu.map(s => `<tr><td>${esc(s.admissionNo)}</td><td>${esc(s.firstName)} ${esc(s.lastName)}</td><td>${s.qrId && by[s.qrId]?.active ? statusPill('active') : s.qrId ? statusPill('revoked') : '–'}</td><td><button class="btn" data-act="issue-card" data-type="student" data-id="${esc(s.id)}" type="button">${s.qrId ? 'Reissue' : 'Issue'}</button>${s.qrId && by[s.qrId]?.active ? ` <button class="btn" data-act="revoke-card" data-qr="${esc(s.qrId)}" type="button">Revoke</button>` : ''}</td></tr>`), 'No students yet.')}</div>`
    + `<div class="panel"><h2>Staff</h2>${tableHTML(['Email', 'Role', 'Card', ''], mem.filter(m => !['student', 'parent'].includes(m.role) && m.id !== uid()).map(m => `<tr><td>${esc(m.email)}</td><td>${esc(m.role)}</td><td>${m.qrId && by[m.qrId]?.active ? statusPill('active') : '–'}</td><td><button class="btn" data-act="issue-card" data-type="staff" data-id="${esc(m.id)}" type="button">${m.qrId ? 'Reissue' : 'Issue'}</button></td></tr>`), 'No other staff yet.')}</div><div id="card-preview"></div>`;
};
Object.assign(ACT, {
  async 'issue-card'(el) {
    guard(); const type = el.dataset.type, id = el.dataset.id, rec = (type === 'student' ? window.__idc.stu : window.__idc.mem).find(x => x.id === id), qr = 'QR' + rid() + rid().slice(0, 4).toUpperCase();
    const label = type === 'student' ? `${rec.firstName} ${rec.lastName}` : rec.email, writes = [S.api.write(`${base('qrIds')}/${qr}`, { tenantId: sid(), subjectType: type, subjectId: id, label, active: true }, { mustNotExist: true, serverTime: ['issuedAt'] }), S.api.write(type === 'student' ? `${base('students')}/${id}` : `${base('members')}/${id}`, { qrId: qr }, { mask: ['qrId'] })];
    if (rec.qrId) writes.push(S.api.write(`${base('qrIds')}/${rec.qrId}`, { active: false }, { mask: ['active'] })); await S.api.commit(writes); await audit('idcard.issue', id); toast('ID card issued.'); refresh();
  },
  async 'revoke-card'(el) { guard(); await S.api.update(`${base('qrIds')}/${el.dataset.qr}`, { active: false }); await audit('idcard.revoke', el.dataset.qr); toast('ID card revoked.'); refresh(); },
  'print-cards'() {
    const { stu, mem, by } = window.__idc, cards = [...stu.filter(s => s.qrId && by[s.qrId]?.active).map(s => ({ n: `${s.firstName} ${s.lastName}`, id: s.admissionNo, sub: s.classId, qr: s.qrId, kind: 'Student' })), ...mem.filter(m => m.qrId && by[m.qrId]?.active).map(m => ({ n: m.email, id: m.role, sub: '', qr: m.qrId, kind: 'Staff' }))];
    if (!cards.length) throw new Error('Issue at least one card first.'); const issued = new Date().toLocaleDateString(S.school.locale || 'en-NG');
    document.querySelector('#printArea').innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:10px">${cards.map(c => `<div class="id-card" style="width:240px;border:1px solid #999;border-radius:10px;padding:10px;font-family:system-ui;break-inside:avoid"><strong>${esc(S.school.name)}</strong><div>${esc(c.kind)}</div><div style="font-size:15px"><b>${esc(c.n)}</b></div><div>${esc(c.id)} ${esc(c.sub)}</div>${qrSVG(c.qr, { size: 120, label: 'ID QR code' })}<div style="font-size:11px">Issued ${esc(issued)} · Valid while enrolled</div></div>`).join('')}</div>`; window.print();
  },
});

// ===================== Library =====================
VIEWS.library = async () => {
  const [books, copies, loans] = await Promise.all([q('books'), q('copies', { limit: 2000 }), q('loans', { limit: 2000 })]), now = Date.now(), od = overdue(loans, now), fine = S.school.policies?.finePerDayMinor ?? 5000;
  window.__lib = { books, copies, loans };
  const bt = Object.fromEntries(books.map(b => [b.id, b.title])), avail = id => copies.filter(c => c.bookId === id && c.status === 'available').length;
  return heading('Library', `Fine ${money(fine)} per overdue day · loan ${S.school.policies?.loanDays ?? 14} days`, '<button class="btn" data-act="export-loans" type="button">Export loans</button>')
    + `<div class="stats-grid"><div class="stat-card"><div class="stat-label">Titles</div><div class="stat-value">${books.length}</div></div><div class="stat-card"><div class="stat-label">Copies</div><div class="stat-value">${copies.length}</div></div><div class="stat-card"><div class="stat-label">On loan</div><div class="stat-value" id="k-onloan">${loans.filter(l => !l.returnedAt).length}</div></div><div class="stat-card"><div class="stat-label">Overdue</div><div class="stat-value" id="k-overdue">${od.length}</div></div></div>`
    + `<div class="panel"><h2>Add a book</h2><form data-form="book-add" class="inline-form" novalidate>${field('Title', 'title')}${field('Author', 'author')}${field('ISBN', 'isbn', { required: false })}${field('Category', 'category', { required: false })}${field('Copies', 'copies', { type: 'number', value: 1, attrs: 'min="1" max="50"' })}<button class="btn primary" type="submit">Add</button></form></div>`
    + `<div class="panel"><h2>Borrow a book</h2><form data-form="borrow" class="inline-form" novalidate>${field('Book', 'bookId', { options: books.map(b => [b.id, `${b.title} (${avail(b.id)} available)`]) })}${field('Borrower type', 'type', { options: ['student', 'staff'] })}${field('Admission no. or staff email', 'borrower')}<button class="btn primary" type="submit">Borrow</button></form></div>`
    + `<div class="panel"><h2>Loans</h2><div class="inline-form"><div class="field"><label for="f-lsearch">Borrower history</label><input id="f-lsearch" data-lsearch placeholder="Admission no. or email"></div></div><div id="loan-table">${loanTable(loans, bt, now, fine)}</div></div>`;
};
const loanTable = (loans, bt, now, fine) => tableHTML(['Book', 'Borrower', 'Due', 'State', 'Fine', ''], loans.sort((a, b) => b.borrowedAt - a.borrowedAt).map(l => `<tr><td>${esc(bt[l.bookId] || l.bookTitle)}</td><td>${esc(l.borrowerId)} (${esc(l.borrowerType)})</td><td>${esc(fmtDate(l.dueAt))}</td><td>${l.returnedAt ? statusPill('returned') : l.dueAt < now ? statusPill('overdue') : statusPill('on loan')}</td><td>${money(l.returnedAt ? l.fineMinor : l.dueAt < now ? Math.ceil((now - l.dueAt) / 864e5) * fine : 0)}</td><td>${l.returnedAt ? '' : `<button class="btn" data-act="return-book" data-id="${esc(l.id)}" type="button">Return</button>`}</td></tr>`), 'No loans yet.');
document.addEventListener('input', e => { if (!e.target.matches('[data-lsearch]')) return; const t = e.target.value.toLowerCase(), { books, loans } = window.__lib; document.querySelector('#loan-table').innerHTML = loanTable(loans.filter(l => l.borrowerId.toLowerCase().includes(t)), Object.fromEntries(books.map(b => [b.id, b.title])), Date.now(), S.school.policies?.finePerDayMinor ?? 5000); });
FORM['book-add'] = async f => { guard(); const v = n => f.elements[n].value.trim(), id = docId(slug(v('title')) + '_' + rid().slice(0, 4)), n = Number(v('copies')); await S.api.commit([S.api.write(`${base('books')}/${id}`, { tenantId: sid(), title: v('title'), author: v('author'), isbn: v('isbn'), category: v('category'), copies: n }, { mustNotExist: true }), ...addCopies({ id }, 0, n).map(c => S.api.write(`${base('copies')}/${docId(c.id)}`, { tenantId: sid(), ...c }, { mustNotExist: true }))]); await audit('book.add', id); toast('Book added.'); refresh(); };
FORM.borrow = async f => {
  guard(); const bookId = f.elements.bookId.value, who = f.elements.borrower.value.trim(), type = f.elements.type.value; if (!bookId) throw new Error('Add a book first.');
  if (type === 'student') { const s = await S.api.get(`${sch()}/students/${docId(who)}`); if (!s) throw new Error('No student has that admission number.'); }
  const [cs, loans] = await Promise.all([q('copies', { where: [['bookId', '==', bookId], ['status', '==', 'available']], limit: 1 }), q('loans', { where: [['borrowerId', '==', who]] })]); if (!cs[0]) throw new Error('No copy of this book is available.');
  const r = borrow(cs[0], loans, { id: who, type }, Date.now(), { loanDays: S.school.policies?.loanDays ?? 14, maxLoans: S.school.policies?.maxLoans ?? 3 }), b = window.__lib.books.find(x => x.id === bookId);
  await S.api.commit([S.api.write(`${base('copies')}/${cs[0].id}`, { status: 'on-loan' }, { mask: ['status'] }), S.api.write(`${base('loans')}/${rid()}`, { tenantId: sid(), ...r.loan, bookTitle: b.title })]); await audit('book.borrow', bookId, { who }); toast('Book issued.'); refresh();
};
Object.assign(ACT, {
  async 'return-book'(el) { guard(); const loan = window.__lib.loans.find(l => l.id === el.dataset.id), copy = window.__lib.copies.find(c => c.id === loan.copyId) || { id: loan.copyId, status: 'on-loan' }, r = giveBack(copy, loan, Date.now(), S.school.policies?.finePerDayMinor ?? 5000); await S.api.commit([S.api.write(`${base('copies')}/${copy.id}`, { status: 'available' }, { mask: ['status'] }), S.api.write(`${base('loans')}/${loan.id}`, { returnedAt: r.loan.returnedAt, fineMinor: r.loan.fineMinor }, { mask: ['returnedAt', 'fineMinor'] })]); await audit('book.return', loan.id, { fine: r.loan.fineMinor }); let billed = false; if (r.loan.fineMinor > 0 && loan.borrowerType === 'student' && allowed('finance.write') && hasFeature(S.school.subscription, 'finance')) { try { await S.api.create(`${base('bills')}/${docId('fine_' + loan.id)}`, { tenantId: sid(), studentId: docId(loan.borrowerId), classId: '-', structureId: 'library-fine', structureName: 'Library fine', session: S.school.currentSession || '', term: S.school.currentTerm, grossMinor: r.loan.fineMinor, discountMinor: 0, netMinor: r.loan.fineMinor, discounts: [] }, { serverTime: ['createdAt'] }); billed = true; } catch { /* already billed or no access */ } } toast(r.loan.fineMinor ? `Returned. Fine ${money(r.loan.fineMinor)}${billed ? ' added to the student’s fees.' : '.'}` : 'Returned.'); refresh(); },
  'export-loans'() { download('loans.csv', toCSV([['book', 'borrower', 'type', 'borrowedAt', 'dueAt', 'returnedAt', 'fineMinor'], ...window.__lib.loans.map(l => [l.bookTitle, l.borrowerId, l.borrowerType, new Date(l.borrowedAt).toISOString(), new Date(l.dueAt).toISOString(), l.returnedAt ? new Date(l.returnedAt).toISOString() : '', l.fineMinor])])); },
});

// ===================== Notices =====================
const ROLE_CHOICES = ['student', 'parent', 'subjectTeacher', 'classTeacher', 'headOfDepartment', 'principal', 'vicePrincipal', 'bursar', 'accountant', 'librarian', 'receptionist', 'examOfficer', 'schoolAdmin'];
async function myNotices() {
  const lim = 100; if (allowed('school.manage')) return q('notifications', { limit: lim });
  const [a, b] = await Promise.all([q('notifications', { where: [['audienceRoles', 'array-contains', S.member.role]], limit: lim }), q('notifications', { where: [['audienceUsers', 'array-contains', uid()]], limit: lim })]);
  return [...new Map([...a, ...b].map(n => [n.id, n])).values()];
}
VIEWS.notices = async () => {
  const list = (await myNotices()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)), canSend = allowed('school.manage') || allowed('notes.write') || allowed('finance.write'), seen = Number((() => { try { return localStorage.getItem('ss-seen-' + uid()); } catch { return 0; } })() || 0);
  try { localStorage.setItem('ss-seen-' + uid(), String(Date.now())); } catch { /* ignore */ }
  return heading('Notices', 'In-app notifications are the core free channel. Email, SMS and WhatsApp are optional integrations and are not configured.')
    + (canSend ? `<div class="panel"><h2>Send a notice</h2><form data-form="notice" novalidate><div class="inline-form">${field('Type', 'kind', { options: ['announcement', 'assignment', 'exam', 'fee', 'attendance', 'message'] })}${field('Title', 'title')}</div>${field('Message', 'body', { type: 'textarea', required: false })}<fieldset class="field"><legend>Send to</legend>${ROLE_CHOICES.map(r => `<label style="margin-right:12px"><input type="checkbox" name="roles" value="${r}"> ${r}</label>`).join('')}</fieldset><button class="btn primary" type="submit">Send</button>${allowed('finance.write') ? ' <button class="btn" data-act="send-fee-reminders" type="button">Send fee reminders to families with a balance</button>' : ''}</form></div>` : '')
    + `<div class="panel">${list.length ? list.map(n => `<article style="padding:10px 0;border-bottom:1px solid var(--line)" ${(n.createdAt || 0) > seen ? 'data-new="1"' : ''}><strong>${esc(n.title)}</strong> ${statusPill(n.kind)} ${(n.createdAt || 0) > seen ? '<span class="role-tag">new</span>' : ''}<div>${esc(n.body)}</div><div class="hint">${esc(fmtDate(n.createdAt))}</div></article>`).join('') : '<div class="empty-state">No notices yet.</div>'}</div>`;
};
FORM.notice = async f => { guard(); const roles = [...f.querySelectorAll('[name=roles]:checked')].map(x => x.value), n = notify({ tenantId: sid(), kind: f.elements.kind.value, title: f.elements.title.value, body: f.elements.body.value, audience: { roles } }); await S.api.create(`${base('notifications')}/${rid()}`, { tenantId: sid(), kind: n.kind, title: n.title, body: n.body, audienceRoles: roles, audienceUsers: [], createdBy: uid(), channel: 'in-app' }, { serverTime: ['createdAt'] }); await audit('notice.send', n.kind); toast('Notice sent.'); refresh(); };
ACT['send-fee-reminders'] = async () => { guard(); const [bills, pays] = await Promise.all([q('bills', { limit: 1000 }), q('payments', { limit: 3000 })]); const due = bills.map(b => ({ b, bal: balance(b.netMinor, pays.filter(p => p.billId === b.id)) })).filter(x => x.bal > 0).slice(0, 200); if (!due.length) { toast('No outstanding balances.'); return; } for (const d of due) await sendTo(d.b.studentId, 'fee', 'Fee reminder', `An outstanding balance of ${money(d.bal)} is due for ${d.b.structureName} ${d.b.session} term ${d.b.term}.`); await audit('fees.remind', 'bulk', { n: due.length }); toast(`${due.length} reminder(s) sent.`); };

// ===================== Timetable & calendar =====================
const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
VIEWS.timetable = async () => {
  const [classes, subjects, entries, events] = await Promise.all([classList(), subjList(), q('timetable'), q('events')]), isAdmin = allowed('school.manage'), staff = isAdmin ? (await q('members')).filter(m => !['student', 'parent'].includes(m.role)) : [];
  window.__tt = { entries, subjects, classes };
  const mineClass = S.member.assignedClasses?.[0] || classes[0]?.id;
  return heading('Timetable & calendar', 'Lesson, examination and event schedules', '<button class="btn" data-act="print-tt" type="button">Print timetable</button>')
    + (isAdmin ? `<div class="panel"><h2>Schedule a lesson or exam</h2><form data-form="tt-add" class="inline-form" novalidate>${field('Class', 'classId', { options: classes.map(c => [c.id, c.name]) })}${field('Subject', 'subjectId', { options: subjects.map(s => [s.id, s.name]) })}${field('Teacher', 'teacherUid', { options: staff.map(m => [m.id, m.email]) })}${field('Day', 'day', { options: DAYS.slice(1).map((d, i) => [i + 1, d]) })}${field('Start', 'start', { type: 'time', value: '08:00' })}${field('End', 'end', { type: 'time', value: '08:40' })}${field('Room', 'room', { required: false })}${field('Type', 'kind', { options: ['lesson', 'exam'] })}<button class="btn primary" type="submit">Add</button></form></div>` : '')
    + `<div class="panel"><div class="inline-form">${field('Show class', 'viewClass', { options: classes.map(c => [c.id, c.name]), value: mineClass, required: false, attrs: 'data-ttclass' })}</div><div id="tt-grid">${ttGrid(entries.filter(e => e.classId === mineClass), subjects, isAdmin)}</div></div>`
    + `<div class="panel"><h2>School calendar</h2>${isAdmin ? `<form data-form="event-add" class="inline-form" novalidate>${field('Title', 'title')}${field('Date', 'date', { type: 'date' })}${field('Type', 'type', { options: ['event', 'holiday', 'exam', 'activity'] })}<button class="btn primary" type="submit">Add</button></form>` : ''}${tableHTML(['Date', 'Event', 'Type', ''], events.sort((a, b) => a.date.localeCompare(b.date)).map(e => `<tr><td>${esc(e.date)}</td><td>${esc(e.title)}</td><td>${statusPill(e.type)}</td><td>${isAdmin ? `<button class="btn" data-act="event-del" data-id="${esc(e.id)}" type="button">Delete</button>` : ''}</td></tr>`), 'No events yet.')}</div>`;
};
const ttGrid = (entries, subjects, isAdmin) => { const sn = Object.fromEntries(subjects.map(s => [s.id, s.name])); return tableHTML(['Day', 'Time', 'Subject', 'Teacher', 'Room', ''], entries.sort((a, b) => a.day - b.day || a.start - b.start).map(e => `<tr><td>${DAYS[e.day]}</td><td>${hm(e.start)}–${hm(e.end)}</td><td>${esc(sn[e.subjectId] || e.subjectId)} ${e.kind === 'exam' ? statusPill('exam') : ''}</td><td>${esc(e.teacherName || '')}</td><td>${esc(e.room || '')}</td><td>${isAdmin ? `<button class="btn" data-act="tt-del" data-id="${esc(e.id)}" type="button">Remove</button>` : ''}</td></tr>`), 'No lessons scheduled.'); };
document.addEventListener('change', e => { if (e.target.matches('[data-ttclass]')) { const { entries, subjects } = window.__tt; document.querySelector('#tt-grid').innerHTML = ttGrid(entries.filter(x => x.classId === e.target.value), subjects, allowed('school.manage')); } });
FORM['tt-add'] = async f => { guard(); const v = n => f.elements[n].value, e = { classId: v('classId'), subjectId: v('subjectId'), teacherUid: v('teacherUid'), day: Number(v('day')), start: toMin(v('start')), end: toMin(v('end')), room: v('room').trim(), kind: v('kind') }; if (!e.subjectId || !e.teacherUid) throw new Error('Choose a subject and teacher.'); if (e.end <= e.start) throw new Error('End time must be after start time.'); const c = timetableConflicts(window.__tt.entries, e); if (c.length) throw new Error('Clash: ' + c.join('; ') + '.'); const t = (await q('members')).find(m => m.id === e.teacherUid); await S.api.create(`${base('timetable')}/${rid()}`, { tenantId: sid(), ...e, teacherName: t?.email || '' }); await audit('timetable.add', e.classId); toast('Added to timetable.'); refresh(); };
FORM['event-add'] = async f => { guard(); await S.api.create(`${base('events')}/${rid()}`, { tenantId: sid(), title: f.elements.title.value.trim(), date: f.elements.date.value, type: f.elements.type.value }); toast('Event added.'); refresh(); };
Object.assign(ACT, {
  async 'tt-del'(el) { guard(); await deleteDoc(`${base('timetable')}/${el.dataset.id}`); toast('Removed.'); refresh(); },
  async 'event-del'(el) { guard(); await deleteDoc(`${base('events')}/${el.dataset.id}`); toast('Event deleted.'); refresh(); },
  'print-tt'() { document.querySelector('#printArea').innerHTML = `<article class="report-card"><h1>${esc(S.school.name)}: timetable</h1>${document.querySelector('#tt-grid').innerHTML}</article>`; window.print(); },
});
async function deleteDoc(path) { await S.api.remove(path); }

// ===================== Dashboard extras =====================
const baseDash = VIEWS.dashboard;
VIEWS.dashboard = async () => {
  let html = await baseDash(); if (S.isOwner || S.reseller) return html;
  try {
    const ann = await S.api.query('', 'announcements'), notices = await myNotices(), seen = Number(localStorage.getItem('ss-seen-' + uid()) || 0), fresh = notices.filter(n => (n.createdAt || 0) > seen).length;
    const day = new Date().getDay(), lessons = day >= 1 && day <= 5 ? (await q('timetable', { where: [['day', '==', day]] })).filter(e => S.member.role === 'student' || S.member.role === 'parent' ? (S.member.assignedClasses || []).includes(e.classId) : e.teacherUid === uid()).sort((a, b) => a.start - b.start) : [];
    html += (ann.length ? `<div class="panel"><h2>Platform announcements</h2>${ann.map(a => `<p><strong>${esc(a.title)}</strong> ${esc(a.body)}</p>`).join('')}</div>` : '') + `<div class="panel"><h2>Today</h2><p id="k-newnotices">${fresh} new notice(s). <a href="#/notices">Open notices</a></p>${lessons.length ? tableHTML(['Time', 'Class', 'Room'], lessons.map(l => `<tr><td>${hm(l.start)}–${hm(l.end)}</td><td>${esc(l.classId)}</td><td>${esc(l.room || '')}</td></tr>`)) : '<p class="hint">No lessons scheduled for you today.</p>'}</div>`;
  } catch { /* extras are best-effort */ }
  return html;
};
