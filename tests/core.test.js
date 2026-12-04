import test from 'node:test';
import assert from 'node:assert/strict';
import { can, defineCustomRole, permissionsOf } from '../core/permissions.js';
import { stamp, assertSameTenant, TenantError } from '../core/tenant.js';
import { toMinor, format, balance, assertNoDuplicatePayment } from '../core/money.js';
import { DEFAULT_SCHEME, validateScheme, validateScores, compute, rank, classStats, applyEdit } from '../core/assessment.js';

const teacher = { uid: 't1', role: 'subjectTeacher', active: true, tenantId: 'A' };
test('permissions: role grants and denies', () => {
  assert.equal(can(teacher, 'scores.enter', { tenantId: 'A' }), true);
  assert.equal(can(teacher, 'scores.reopen', { tenantId: 'A' }), false);
  assert.equal(can(teacher, 'finance.write', { tenantId: 'A' }), false);
});
test('permissions: cross-school access denied', () => assert.equal(can(teacher, 'scores.enter', { tenantId: 'B' }), false));
test('permissions: inactive member has nothing', () => assert.equal(permissionsOf({ ...teacher, active: false }).size, 0));
test('permissions: missing active flag is not active', () => assert.equal(can({ role: 'schoolAdmin', tenantId: 'A' }, 'students.read'), false));
test('permissions: owner not tenant-bound; schoolAdmin cannot manage platform', () => {
  assert.equal(can({ role: 'platformOwner', active: true }, 'platform.manage', { tenantId: 'Z' }), true);
  assert.equal(can({ role: 'schoolAdmin', active: true, tenantId: 'A' }, 'platform.manage', { tenantId: 'A' }), false);
});
test('custom roles validate permissions and cannot shadow built-ins', () => {
  const r = defineCustomRole('examsClerk', ['cbt.manage']);
  assert.equal(can({ role: 'examsClerk', active: true, tenantId: 'A' }, 'cbt.manage', { tenantId: 'A', customRoles: r }), true);
  assert.throws(() => defineCustomRole('x', ['nope']));
  assert.throws(() => defineCustomRole('principal', []));
});
test('tenant stamping and isolation', () => {
  assert.equal(stamp({ a: 1 }, 'A').tenantId, 'A');
  assert.throws(() => stamp({ tenantId: 'B' }, 'A'), TenantError);
  assert.throws(() => assertSameTenant({ tenantId: 'B' }, 'A'), TenantError);
});
test('money: integer minor units', () => {
  assert.equal(toMinor('85,000.50'), 8500050);
  assert.equal(toMinor('1', 'JPY'), 1);
  assert.throws(() => toMinor('1.005'));
  assert.throws(() => toMinor('abc'));
  assert.throws(() => format(10.5));
  assert.match(format(8500000, 'NGN'), /85,000\.00/);
});
test('money: balance counts verified payments only; duplicate refs rejected', () => {
  const pays = [{ ref: 'R1', amountMinor: 3000, status: 'verified' }, { ref: 'R2', amountMinor: 9999, status: 'pending' }];
  assert.equal(balance(10000, pays), 7000);
  assert.throws(() => assertNoDuplicatePayment(pays, 'R1'));
});
test('scheme: default totals 100 and is validated; custom scheme works', () => {
  assert.equal(validateScheme(DEFAULT_SCHEME), 100);
  const custom = { components: [{ key: 'ca', label: 'CA', max: 40 }, { key: 'exam', label: 'Exam', max: 60 }], grades: [{ min: 50, grade: 'P', remark: 'Pass' }, { min: 0, grade: 'F', remark: 'Fail' }] };
  assert.equal(compute(custom, { ca: 20, exam: 30 }).grade, 'P');
  assert.throws(() => validateScheme({ ...custom, components: [custom.components[0], custom.components[0]] }));
  assert.throws(() => validateScheme({ ...custom, grades: [{ min: 10, grade: 'X', remark: '' }] }));
});
test('scores: max validation, missing detection, grading boundaries', () => {
  assert.equal(validateScores(DEFAULT_SCHEME, { exam: 61 }).ok, false);
  assert.deepEqual(validateScores(DEFAULT_SCHEME, { exam: 50 }).missing, ['classwork', 'test1', 'test2', 'assignment']);
  const full = { classwork: 10, test1: 10, test2: 10, assignment: 10, exam: 30 };
  const r = compute(DEFAULT_SCHEME, full);
  assert.deepEqual([r.total, r.percent, r.grade], [70, 70, 'A']);
  assert.equal(compute(DEFAULT_SCHEME, { ...full, exam: 29 }).grade, 'B');
  assert.throws(() => compute(DEFAULT_SCHEME, { ...full, exam: -1 }));
});
test('ranking: ties share a position; class stats', () => {
  const r = rank([{ n: 'a', v: 90 }, { n: 'b', v: 80 }, { n: 'c', v: 80 }, { n: 'd', v: 70 }], x => x.v);
  assert.deepEqual(r.map(x => x.position), [1, 2, 2, 4]);
  assert.deepEqual(classStats([50, 70, 90]), { average: 70, highest: 90, lowest: 50, count: 3 });
});
test('locked results: unauthorised edit blocked; authorised reopen is logged', () => {
  const res = { locked: true, scores: { exam: 40 }, history: [] };
  assert.throws(() => applyEdit(res, { exam: 99 }, teacher, can), /locked/);
  const principal = { uid: 'p1', role: 'principal', active: true, tenantId: 'A' };
  const out = applyEdit(res, { exam: 45 }, principal, can);
  assert.equal(out.locked, false);
  assert.deepEqual(out.history.map(h => h.action), ['reopened', 'edited']);
  assert.deepEqual(out.history[1].before, { exam: 40 });
});

import { PACKAGES, subscriptionState, hasFeature, canAdd, renew } from '../core/subscription.js';
import { shuffle, buildPaper, markQuestion, markAttempt, attemptStatus, startAttempt, logEvent, integrityFlags } from '../core/cbt.js';
import { parseCSV, toCSV, previewImport } from '../core/csv.js';
import { createAuth, passwordProblems } from '../core/auth.js';
import { validateUpload, driveUploadPeriod } from '../core/storage.js';

const D = 86400000, T0 = 1_000_000_000_000;
test('storage: PowerPoint MIME type and selected Drive academic period', () => {
  assert.equal(validateUpload({ name: 'slides.ppt', type: 'application/vnd.ms-powerpoint', size: 10 }, { maxBytes: 100, usedBytes: 0, quotaBytes: 100 }), 'ppt');
  assert.deepEqual(driveUploadPeriod({ session: '2026/2027', term: 'Second Term' }, { currentSession: '2025/2026', currentTerm: 1 }), { session: '2026/2027', term: 'Second Term' });
  assert.deepEqual(driveUploadPeriod({}, { currentSession: '2025/2026', currentTerm: 3 }), { session: '2025/2026', term: 'Term 3' });
});
test('subscription: trial, active, grace, expired, suspended', () => {
  const s = { package: 'standard', status: 'active', expiresAt: T0, graceDays: 7 };
  assert.equal(subscriptionState(s, T0 - 1), 'active');
  assert.equal(subscriptionState(s, T0 + 3 * D), 'grace');
  assert.equal(subscriptionState(s, T0 + 8 * D), 'expired');
  assert.equal(subscriptionState({ ...s, status: 'suspended' }, T0 - 1), 'suspended');
  assert.equal(subscriptionState({ ...s, status: 'trial' }, T0 - 1), 'trial');
});
test('subscription: feature gating, limits, grace is read-only, renewal', () => {
  const s = { package: 'micro', status: 'active', expiresAt: T0 };
  assert.equal(hasFeature(s, 'finance', T0 - 1), false); assert.equal(hasFeature(s, 'cbt', T0 - 1), true);
  assert.equal(hasFeature({ ...s, package: 'premium' }, 'finance', T0 - 1), true);
  assert.equal(hasFeature({ ...s, custom: { features: ['finance'] } }, 'finance', T0 - 1), true);
  assert.equal(canAdd(s, 'students', 99, T0 - 1), true);
  assert.equal(canAdd(s, 'students', 100, T0 - 1), false);
  assert.equal(canAdd(s, 'students', 1, T0 + D), false);
  assert.equal(subscriptionState(renew(s, 30, T0 + 2 * D), T0 + 3 * D), 'active');
  assert.ok(PACKAGES.standard.features.includes('cbt'));
});
const bank = [1, 2, 3, 4, 5, 6].map(i => ({ id: 'q' + i, subject: 'Math', type: 'mcq', answer: 'A', options: ['A', 'B', 'C'], approved: i !== 6, marks: 2, negative: 1 }));
test('cbt: shuffle deterministic; paper uses only approved questions of the subject', () => {
  assert.deepEqual(shuffle([1, 2, 3, 4, 5], 'x'), shuffle([1, 2, 3, 4, 5], 'x'));
  const p = buildPaper({ id: 'e1', subject: 'Math', questionCount: 3 }, bank, 's1');
  assert.equal(p.length, 3);
  assert.ok(p.every(q => q.approved));
  assert.deepEqual(p.map(q => q.id), buildPaper({ id: 'e1', subject: 'Math', questionCount: 3 }, bank, 's1').map(q => q.id));
});
test('cbt: marking incl. negative marking, fill/short normalisation, theory is manual', () => {
  assert.equal(markQuestion(bank[0], 'a').score, 2);
  assert.equal(markQuestion(bank[0], 'B').score, -1);
  assert.equal(markQuestion(bank[0], undefined).score, 0);
  assert.equal(markQuestion({ type: 'fill', answer: 'Lagos', accepted: ['lagos', 'Eko'] }, '  EKO ').status, 'correct');
  assert.equal(markQuestion({ type: 'essay' }, 'text').status, 'manual');
  const paper = [bank[0], bank[1], { id: 'e', type: 'essay' }];
  const r = markAttempt(paper, { q1: 'A', q2: 'B' });
  assert.deepEqual([r.autoScore, r.pendingManual, r.complete], [1, 1, false]);
  assert.equal(markAttempt([bank[0]], { q1: 'B' }).autoScore, 0);
});
test('cbt: schedule window, single attempt rule, event log and flags', () => {
  const ex = { id: 'e1', opensAt: 100, closesAt: 1000, durationMs: 300, maxAttempts: 1 };
  assert.equal(attemptStatus(ex, null, 50), 'not-open');
  assert.equal(attemptStatus(ex, null, 2000), 'closed');
  assert.equal(attemptStatus(ex, { startedAt: 200 }, 600), 'expired');
  assert.throws(() => startAttempt(ex, [], 's', 50));
  let a = startAttempt(ex, [], 's', 150);
  assert.throws(() => startAttempt(ex, [a], 's', 160), /in progress/);
  for (let i = 0; i < 3; i++) a = logEvent(a, 'blur', 200 + i);
  assert.equal(integrityFlags(a).suspicious, true);
});
test('csv: parse quotes, preview catches bad/duplicate rows, export blocks formula injection', () => {
  assert.deepEqual(parseCSV('a,b\\r\\n"x,1","he said ""hi"""\\n'), [['a', 'b'], ['x,1', 'he said "hi"']]);
  assert.throws(() => parseCSV('a,"b'));
  const txt = 'id,name,email\\nS1,Ann,ann@x.com\\nS1,Bob,bob@x.com\\nS2,,c@x.com\\nS3,Cy,bad\\nS9,Di,d@x.com\\n';
  const p = previewImport(txt, { required: ['id', 'name'], unique: 'id', existing: new Set(['S9']), rules: { email: v => /@/.test(v) } });
  assert.equal(p.valid.length, 1);
  assert.deepEqual(p.errors.map(e => e.line), [3, 4, 5, 6]);
  assert.match(previewImport('id\\n1', { required: ['id', 'name'], unique: 'id' }).fatal, /Missing columns: name/);
  assert.equal(toCSV([['=cmd()', 'ok']]), "'=cmd(),ok");
});
function mockFetch(routes, calls = []) { return async (url, opt) => { const m = url.match(/accounts:(\w+)/)[1]; calls.push({ m, body: JSON.parse(opt.body) }); const r = routes[m](JSON.parse(opt.body)); return { ok: !r.error, json: async () => r }; }; }
test('auth: password policy, register sends verification, login blocks unverified', async () => {
  assert.equal(passwordProblems('Strong12345').length, 0);
  assert.ok(passwordProblems('short').length >= 2);
  const calls = [];
  const auth = createAuth({ apiKey: 'k', fetchImpl: mockFetch({ signUp: () => ({ localId: 'u1', idToken: 't' }), sendOobCode: () => ({}), signInWithPassword: () => ({ localId: 'u1', idToken: 't', refreshToken: 'r', expiresIn: '3600' }), lookup: () => ({ users: [{ emailVerified: false }] }) }, calls) });
  await assert.rejects(auth.register('a@b.co', 'weak'), /Password needs/);
  assert.equal((await auth.register('a@b.co', 'Strong12345')).emailVerified, false);
  assert.equal(calls.at(-1).body.requestType, 'VERIFY_EMAIL');
  await assert.rejects(auth.login('a@b.co', 'Strong12345'), /Verify your email/);
});
test('auth: verified login, invalid login message, reset password, missing key', async () => {
  const ok = createAuth({ apiKey: 'k', fetchImpl: mockFetch({ signInWithPassword: () => ({ localId: 'u1', idToken: 't', refreshToken: 'r', expiresIn: '3600' }), lookup: () => ({ users: [{ emailVerified: true }] }), sendOobCode: () => ({}) }) });
  assert.equal((await ok.login('a@b.co', 'x')).uid, 'u1');
  assert.equal(await ok.resetPassword('a@b.co'), true);
  const bad = createAuth({ apiKey: 'k', fetchImpl: mockFetch({ signInWithPassword: () => ({ error: { message: 'INVALID_LOGIN_CREDENTIALS' } }) }) });
  await assert.rejects(bad.login('a@b.co', 'x'), /Email or password is incorrect/);
  assert.throws(() => createAuth({}), /not configured/);
});

import { qrMatrix, qrSVG } from '../core/qrcode.js';
test('qr encoder: size grows with content, finder patterns present, SVG escapes, rejects oversize', () => {
  const small = qrMatrix('A'), big = qrMatrix('x'.repeat(100));
  assert.equal(small.length, 21); assert.ok(big.length > small.length);
  for (const [x, y] of [[0, 0], [14, 0], [0, 14]]) { assert.equal(small[y][x], true); assert.equal(small[y + 3][x + 3], true); assert.equal(small[y + 1][x + 1], false); }
  assert.deepEqual(qrMatrix('same'), qrMatrix('same'));
  assert.match(qrSVG('abc', { label: 'x"<' }), /^<svg/); assert.ok(!qrSVG('abc', { label: 'x"<' }).includes('x"<'));
  assert.throws(() => qrMatrix('x'.repeat(214)), /too long/);
});

import { reportCardHTML as rcHTML } from '../core/reportcard.js';
test('report card: photo and logo only over https, ratings/attendance/promotion/signatures rendered, all text escaped', () => {
  const row = { student: { id: 's', name: 'Ann <i>' }, position: 1, outOf: 3, average: 71.5, subjects: [{ subjectId: 'm', total: 70, grade: 'A', remark: 'Excellent' }], subjectPositions: { m: 1 } };
  const html = rcHTML({ name: 'S<b>', logoUrl: 'http://bad/logo.png', motto: 'Go' }, row, { photoUrl: 'https://img/p.png', ratings: { punctuality: 5, honesty: 4 }, attendance: { present: 9, total: 10 }, promotion: 'Eligible', subjectNames: { m: 'Maths' }, classTeacher: '<script>', principal: 'ok', gradeKey: [{ min: 70, grade: 'A' }], session: '2026/2027', term: 1 });
  assert.ok(html.includes('img class="photo" src="https://img/p.png"')); assert.ok(!html.includes('http://bad')); assert.ok(html.includes('Maths') && html.includes('punctuality') && html.includes('90%') && html.includes('Eligible') && html.includes('School stamp'));
  assert.ok(!html.includes('<script>') && !html.includes('<b>') && html.includes('Ann &lt;i&gt;'));
  assert.ok(rcHTML({ name: 'S' }, row, {}).includes('class="photo"'));
});

test('report card: photoSrc and logoSrc accept protected blob/base64 images while rejecting unsafe URIs', () => {
  const row = { student: { id: 's', name: 'Ann' }, position: 1, outOf: 1, average: 80, subjects: [] };
  const html = rcHTML({ name: 'S' }, row, {
    photoSrc: 'blob:https://app.example/1234',
    logoSrc: 'data:image/png;base64,iVBORw0KGgo='
  });
  assert.ok(html.includes('src="blob:https://app.example/1234"'));
  assert.ok(html.includes('src="data:image/png;base64,iVBORw0KGgo="'));
  const bad = rcHTML({ name: 'S' }, row, { photoSrc: 'javascript:alert(1)', logoSrc: 'http://insecure/l.png' });
  assert.ok(!bad.includes('javascript:') && !bad.includes('http://insecure'));
});

import { timetableConflicts } from '../core/school.js';
test('timetable: teacherUid clashes only when matching, never when different teachers', () => {
  const entries = [{ day: 1, start: 480, end: 520, classId: 'jss-1', teacherUid: 't1', room: 'R1' }];
  assert.deepEqual(
    timetableConflicts(entries, { day: 1, start: 490, end: 530, classId: 'jss-2', teacherUid: 't2', room: 'R2' }),
    []
  );
  assert.deepEqual(
    timetableConflicts(entries, { day: 1, start: 490, end: 530, classId: 'jss-2', teacherUid: 't1', room: 'R2' }),
    ['Teacher is already teaching at that time']
  );
});

import { resolveDriveFolderSegments, canAccessFile } from '../core/storage.js';
test('storage: Drive folder hierarchy and all audience check', () => {
  assert.deepEqual(
    resolveDriveFolderSegments({ schoolId: 'greenfield', session: '2026/2027', term: 'Term 1', className: 'JSS 1', subject: 'Maths', category: 'lesson-note' }),
    ['SCHOOLS', 'greenfield', 'ACADEMIC SESSIONS', '2026_2027', 'Term 1', 'LESSON NOTES', 'JSS 1', 'Maths']
  );
  assert.deepEqual(
    resolveDriveFolderSegments({ schoolId: 'greenfield', category: 'school-logo' }),
    ['SCHOOLS', 'greenfield', 'SCHOOL PROFILE']
  );
  assert.equal(canAccessFile({ tenantId: 'A', ownerUid: 'u1', audience: ['all'] }, { uid: 'u2', tenantId: 'A', role: 'student' }, can), true);
  assert.equal(canAccessFile({ tenantId: 'B', ownerUid: 'u1', audience: ['all'] }, { uid: 'u2', tenantId: 'A', role: 'student' }, can), false);
});

