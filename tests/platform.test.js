import test from 'node:test';
import assert from 'node:assert/strict';
import { can } from '../core/permissions.js';
import { registerSchool, transitionSchool, confirmDelete, validateSession, assignSubjectTeacher, teacherScope, timetableConflicts, promote } from '../core/school.js';
import { commissionMinor, createReseller, recordSale, earnings, auditEntry, resellerView } from '../core/platform.js';
import { createFeeStructure, generateBill, instalmentPlan, recordPayment } from '../core/finance.js';
import { issueToken, verifyToken, markScan } from '../core/qr.js';

const owner = { uid: 'o', role: 'platformOwner', active: true }, admin = { uid: 'a', role: 'schoolAdmin', active: true, tenantId: 'x' };
const base = { name: 'Greenfield Academy', country: 'NG', currency: 'NGN', timezone: 'Africa/Lagos', type: 'secondary', adminEmail: 'a@g.edu' };
test('school registration: validation, slug, duplicates, starts pending', () => {
  const s = registerSchool(base); assert.deepEqual([s.id, s.status], ['greenfield-academy', 'pending']);
  assert.throws(() => registerSchool({ ...base, adminEmail: 'nope' }), /invalid/);
  assert.throws(() => registerSchool({ ...base, country: '' }), /Missing: country/);
  assert.throws(() => registerSchool(base, new Set(['greenfield-academy'])), /taken/);
});
test('school lifecycle: owner-only, legal transitions, audit, delete confirmation', () => {
  let s = registerSchool(base);
  assert.throws(() => transitionSchool(s, 'active', admin, can), /Only the platform owner/);
  let r = transitionSchool(s, 'active', owner, can); assert.equal(r.school.status, 'active'); assert.equal(r.audit.action, 'school.active');
  assert.throws(() => transitionSchool(r.school, 'deleted', owner, can), /Cannot change|Suspend/);
  r = transitionSchool(r.school, 'suspended', owner, can, 'unpaid');
  assert.equal(transitionSchool(r.school, 'active', owner, can).school.status, 'active');
  assert.throws(() => confirmDelete(s, 'wrong'), /exact/); assert.ok(confirmDelete(s, s.name));
});
test('sessions, assignments, teacher scope', () => {
  const d = n => Date.UTC(2026, n, 1);
  const ok = validateSession({ name: '2026/2027', terms: [{ name: 'T2', start: d(0) + 9e9, end: d(0) + 1e10 }, { name: 'T1', start: d(0), end: d(0) + 5e9 }] });
  assert.equal(ok.terms[0].name, 'T1');
  assert.throws(() => validateSession({ name: '2026/2028', terms: [{ name: 'a', start: 1, end: 2 }] }), /consecutive/);
  assert.throws(() => validateSession({ name: '2026/2027', terms: [{ name: 'a', start: 1, end: 10 }, { name: 'b', start: 5, end: 20 }] }), /overlaps/);
  let a = assignSubjectTeacher([], { teacherId: 't1', classId: 'c1', subjectId: 'm' }, new Set(['c1']), new Set(['m']));
  assert.throws(() => assignSubjectTeacher(a, { teacherId: 't2', classId: 'c1', subjectId: 'm' }, new Set(['c1']), new Set(['m'])), /already/);
  assert.throws(() => assignSubjectTeacher(a, { teacherId: 't2', classId: 'zz', subjectId: 'm' }, new Set(['c1']), new Set(['m'])), /does not exist/);
  assert.deepEqual([...teacherScope(a, 't1').classes], ['c1']);
});
test('timetable conflicts and promotion', () => {
  const ex = [{ day: 1, start: 480, end: 520, classId: 'c1', teacherId: 't1', room: 'R1' }];
  assert.equal(timetableConflicts(ex, { day: 1, start: 520, end: 560, classId: 'c1', teacherId: 't1', room: 'R1' }).length, 0);
  assert.equal(timetableConflicts(ex, { day: 1, start: 500, end: 540, classId: 'c1', teacherId: 't1', room: 'R1' }).length, 3);
  assert.equal(timetableConflicts(ex, { day: 2, start: 500, end: 540, classId: 'c1', teacherId: 't1' }).length, 0);
  const out = promote([{ id: 1, classId: 'j1', average: 60, subjectsPassed: 8 }, { id: 2, classId: 'j1', average: 30, subjectsPassed: 2 }, { id: 3, classId: 's3', average: 70, subjectsPassed: 9 }], { minAverage: 50, minPassed: 5, next: { j1: 'j2' }, finalClass: 's3' });
  assert.deepEqual(out.map(o => o.to), ['j2', 'j1', 'graduated']);
});
test('reseller: exact commission, sale rules, earnings, restricted view', () => {
  assert.equal(commissionMinor(10000000, 1000), 1000000);
  assert.equal(commissionMinor(999, 333), 33);
  assert.throws(() => commissionMinor(10.5, 100)); assert.throws(() => commissionMinor(100, 10001));
  const r = { ...createReseller({ businessName: 'EduSales', email: 'e@s.co' }), id: 'r1', status: 'active', commissionBps: 1500 };
  assert.match(r.referralCode, /^RS[A-Z0-9]{6}$/);
  const sch = { id: 's1', resellerId: 'r1', name: 'S', status: 'active', subscription: { package: 'standard' }, secret: 'x' };
  const sale = recordSale(r, sch, 2000000, 'P1', [], can, owner); assert.equal(sale.commissionMinor, 300000);
  assert.throws(() => recordSale(r, sch, 1, 'P1', [sale], can, owner), /Duplicate/);
  assert.throws(() => recordSale(r, sch, 1, 'P2', [], can, admin), /platform owner/);
  assert.throws(() => recordSale(r, { ...sch, resellerId: 'r9' }, 1, 'P3', [], can, owner), /not assigned/);
  assert.equal(earnings([sale], 'r1'), 300000);
  assert.deepEqual(Object.keys(resellerView([sch], 'r1')[0]), ['id', 'name', 'status', 'plan']);
  assert.throws(() => { auditEntry(owner, 'x', 'y').at = 1; }, TypeError);
});
test('finance: structure, discounts, duplicate bills, instalments sum exactly, payments', () => {
  assert.throws(() => createFeeStructure({ name: 'f', items: [{ name: 'Tuition', amountMinor: 10.5 }] }), /integer/);
  const fs = createFeeStructure({ name: 'JSS1', session: '26/27', term: 1, items: [{ name: 'Tuition', amountMinor: 8000000 }, { name: 'Books', amountMinor: 1000001 }] });
  const bill = generateBill({ id: 's1' }, fs, [{ type: 'percentBps', value: 1000 }, { type: 'fixed', value: 100000 }]);
  assert.deepEqual([bill.grossMinor, bill.discountMinor, bill.netMinor], [9000001, 1000000, 8000001]);
  assert.throws(() => generateBill({ id: 's1' }, fs, [], [bill]), /already been billed/);
  assert.equal(generateBill({ id: 's2' }, fs, [{ type: 'fixed', value: 9e9 }]).netMinor, 0);
  const plan = instalmentPlan(8000001, 3, 0); assert.equal(plan.reduce((a, p) => a + p.amountMinor, 0), 8000001);
  const p1 = recordPayment(bill, [], { ref: 'R1', amountMinor: 3000000, method: 'transfer', verifiedBy: 'bursar1' });
  assert.equal(p1.balanceMinor, 5000001); assert.equal(p1.payment.receiptNo, 'RC-000001');
  assert.throws(() => recordPayment(bill, [p1.payment], { ref: 'R1', amountMinor: 1, verifiedBy: 'b' }), /Duplicate/);
  assert.throws(() => recordPayment(bill, [p1.payment], { ref: 'R2', amountMinor: 9e9, verifiedBy: 'b' }), /exceeds/);
  assert.throws(() => recordPayment(bill, [], { ref: 'R3', amountMinor: 1 }), /verified/);
});
test('qr: signed token, tamper/expiry/cross-school rejected, no personal data, scan dedupe and late', async () => {
  const t = await issueToken('s3cret', { tenantId: 'x', subjectId: 'STU1', kind: 'student' }, 5000);
  assert.ok(!/Amara|@/.test(t));
  assert.deepEqual(await verifyToken('s3cret', t, 'x', 1000), { ok: true, subjectId: 'STU1', kind: 'student' });
  assert.equal((await verifyToken('wrong', t, 'x', 1000)).reason, 'bad-signature');
  assert.equal((await verifyToken('s3cret', t.replace('STU1', 'STU2'), 'x', 1000)).reason, 'bad-signature');
  assert.equal((await verifyToken('s3cret', t, 'y', 1000)).reason, 'wrong-school');
  assert.equal((await verifyToken('s3cret', t, 'x', 9000)).reason, 'expired');
  assert.equal((await verifyToken('s3cret', 'junk', 'x')).reason, 'malformed');
  const a = markScan([], { subjectId: 'S', date: 'd', now: 900, lateAfter: 800 }); assert.equal(a.records[0].status, 'late');
  assert.equal(markScan(a.records, { subjectId: 'S', date: 'd', now: 1, lateAfter: 800 }).duplicate, true);
});
