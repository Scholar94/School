// Firestore rules tests. REQUIRES the Firebase emulator: `npm install` then `npm run test:rules`.
// NOT RUN in the authoring environment (no network / emulator). Treat as unverified until you run it.
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import test, { before, after, beforeEach } from 'node:test';

let env;
before(async () => { env = await initializeTestEnvironment({ projectId: 'scholarsuite-rules', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } }); });
after(() => env.cleanup());
const seed = async () => env.withSecurityRulesDisabled(async ctx => { const d = ctx.firestore(); const m = (s, u, role, extra = {}) => setDoc(doc(d, `schools/${s}/members/${u}`), { tenantId: s, active: true, role, assignedClasses: [], ...extra });
  await m('A', 'admA', 'schoolAdmin'); await m('A', 'tchA', 'subjectTeacher', { assignedClasses: ['c1'] }); await m('A', 'tch2', 'subjectTeacher', { assignedClasses: ['c9'] }); await m('A', 'prA', 'principal'); await m('A', 'stuA', 'student', { linkedStudentIds: ['s1'] }); await m('A', 'bursA', 'bursar'); await m('B', 'admB', 'schoolAdmin');
  await setDoc(doc(d, 'platformOwners/owner'), { ok: true });
  await setDoc(doc(d, 'schools/A'), { tenantId: 'A', status: 'active', ownerUid: 'admA', subscription: { package: 'standard', features: ['*'] } });
  await setDoc(doc(d, 'schools/C'), { tenantId: 'C', status: 'active', ownerUid: 'owner', subscription: { package: 'standard', expiresAt: Date.now() + 1e9, features: ['*'] } });
  await setDoc(doc(d, 'schools/A/students/s1'), { tenantId: 'A', classId: 'c1', authUid: 'stuA', parentUids: ['parA'] });
  await setDoc(doc(d, 'schools/A/scores/sc1'), { tenantId: 'A', classId: 'c1', studentId: 's1', locked: true, history: [], studentUid: 'stuA', authUid: 'stuA' });
  await setDoc(doc(d, 'schools/A/scores/sc2'), { tenantId: 'A', classId: 'c1', locked: false, history: [] }); });
beforeEach(async () => { await env.clearFirestore(); await seed(); });
const as = u => env.authenticatedContext(u).firestore();

test('cross-school: school B admin cannot read or write school A students', async () => {
  await assertFails(getDoc(doc(as('admB'), 'schools/A/students/s1')));
  await assertFails(setDoc(doc(as('admB'), 'schools/A/students/s9'), { tenantId: 'A' }));
});
test('unauthenticated users read nothing', async () => assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'schools/A/students/s1'))));
test('teacher reads students only in assigned classes', async () => {
  await assertSucceeds(getDoc(doc(as('tchA'), 'schools/A/students/s1')));
  await assertFails(getDoc(doc(as('tch2'), 'schools/A/students/s1')));
});
test('school admin cannot change subscription or status; owner can', async () => {
  await assertFails(updateDoc(doc(as('admA'), 'schools/A'), { subscription: { package: 'premium' } }));
  await assertFails(updateDoc(doc(as('admA'), 'schools/A'), { status: 'suspended' }));
  await assertSucceeds(updateDoc(doc(as('admA'), 'schools/A'), { motto: 'Excellence' }));
  await assertSucceeds(updateDoc(doc(as('owner'), 'schools/A'), { status: 'suspended' }));
});
test('locked scores: teacher cannot edit; unlocked can; principal reopen needs history entry', async () => {
  await assertFails(updateDoc(doc(as('tchA'), 'schools/A/scores/sc1'), { exam: 99 }));
  await assertSucceeds(updateDoc(doc(as('tchA'), 'schools/A/scores/sc2'), { exam: 50 }));
  await assertFails(updateDoc(doc(as('prA'), 'schools/A/scores/sc1'), { locked: false }));
  await assertSucceeds(updateDoc(doc(as('prA'), 'schools/A/scores/sc1'), { locked: false, history: [{ action: 'reopened' }] }));
});
test('teacher cannot enter scores for an unassigned class', async () => {
  await assertFails(setDoc(doc(as('tch2'), 'schools/A/scores/new'), { tenantId: 'A', classId: 'c1', locked: false, enteredBy: 'tch2' }));
});
test('student reads own locked score only; cannot read CBT question bank', async () => {
  await assertSucceeds(getDoc(doc(as('stuA'), 'schools/A/scores/sc1')));
  await assertFails(getDoc(doc(as('stuA'), 'schools/A/scores/sc2')));
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'schools/A/questions/q1'), { tenantId: 'A', answer: 'A' }));
  await assertFails(getDoc(doc(as('stuA'), 'schools/A/questions/q1')));
});
test('student attempt start is restricted to published exam window and server-time deadlines; student cannot set marks', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await updateDoc(doc(db, 'schools/A/members/stuA'), { assignedClasses: ['c1'] });
    await setDoc(doc(db, 'schools/A/exams/e1'), { tenantId: 'A', classId: 'c1', published: true, opensAt: Date.now() - 3600000, closesAt: Date.now() + 3600000, durationMs: 1800000 });
    await setDoc(doc(db, 'schools/A/exams/e2'), { tenantId: 'A', classId: 'c1', published: false, opensAt: Date.now() - 3600000, closesAt: Date.now() + 3600000, durationMs: 1800000 });
    await setDoc(doc(db, 'schools/A/exams/e3'), { tenantId: 'A', classId: 'c9', published: true, opensAt: Date.now() - 3600000, closesAt: Date.now() + 3600000, durationMs: 1800000 });
  });
  await assertFails(setDoc(doc(as('stuA'), 'schools/A/attempts/a1'), { tenantId: 'A', examId: 'e1', studentUid: 'stuA', autoScore: 100 }));
  await assertFails(setDoc(doc(as('tchA'), 'schools/A/attempts/teacher-start'), { tenantId: 'A', examId: 'e1', studentUid: 'tchA', answers: {}, events: [], startedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(as('stuA'), 'schools/A/attempts/wrong-class'), { tenantId: 'A', examId: 'e3', studentUid: 'stuA', answers: {}, events: [], startedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(as('stuA'), 'schools/A/attempts/impersonate'), { tenantId: 'A', examId: 'e1', studentUid: 'someone-else', answers: {}, events: [], startedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(as('stuA'), 'schools/A/attempts/a2'), { tenantId: 'A', examId: 'e2', studentUid: 'stuA', answers: {}, events: [], startedAt: serverTimestamp() }));
  await assertSucceeds(setDoc(doc(as('stuA'), 'schools/A/attempts/a3'), { tenantId: 'A', examId: 'e1', studentUid: 'stuA', answers: {}, events: [], startedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(as('stuA'), 'schools/A/attempts/a3'), { finalScore: 100 }));
  await assertFails(updateDoc(doc(as('stuA'), 'schools/A/attempts/a3'), { submittedAt: Date.now() }));
  await assertFails(updateDoc(doc(as('stuA'), 'schools/A/attempts/a3'), { startedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(as('stuA'), 'schools/A/attempts/a3'), { answers: { q1: 'A' } }));
  await assertSucceeds(updateDoc(doc(as('stuA'), 'schools/A/attempts/a3'), { submittedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(as('stuA'), 'schools/A/attempts/a3'), { answers: { q1: 'B' } }));
});
test('payments are append-only and require a verifier', async () => {
  const p = { tenantId: 'A', amountMinor: 1000, verifiedBy: 'bursA' };
  await assertSucceeds(setDoc(doc(as('bursA'), 'schools/A/payments/p1'), p));
  await assertFails(updateDoc(doc(as('bursA'), 'schools/A/payments/p1'), { amountMinor: 1 }));
  await assertFails(deleteDoc(doc(as('bursA'), 'schools/A/payments/p1')));
  await assertFails(setDoc(doc(as('bursA'), 'schools/A/payments/p2'), { ...p, amountMinor: 10.5 }));
  await assertFails(setDoc(doc(as('tchA'), 'schools/A/payments/p3'), p));
});
test('audit logs are append-only', async () => {
  await assertSucceeds(setDoc(doc(as('tchA'), 'schools/A/auditLogs/l1'), { tenantId: 'A', by: 'tchA' }));
  await assertFails(updateDoc(doc(as('tchA'), 'schools/A/auditLogs/l1'), { by: 'x' }));
  await assertFails(deleteDoc(doc(as('admA'), 'schools/A/auditLogs/l1')));
});
test('members: nobody can promote themselves; admins cannot mint platform owners', async () => {
  await assertFails(updateDoc(doc(as('admA'), 'schools/A/members/admA'), { role: 'principal' }));
  await assertFails(setDoc(doc(as('admA'), 'schools/A/members/x'), { tenantId: 'A', active: true, role: 'platformOwner' }));
});
test('restore: requester cannot approve own job', async () => {
  await assertSucceeds(setDoc(doc(as('admA'), 'schools/A/restoreJobs/r1'), { tenantId: 'A', status: 'pending-approval', requestedBy: 'admA' }));
  await assertFails(updateDoc(doc(as('admA'), 'schools/A/restoreJobs/r1'), { status: 'approved', approvedBy: 'admA' }));
});

// ---- v0.7 additions (also NOT run in the authoring environment) ----
import { writeBatch } from 'firebase/firestore';
test('bootstrap: a new user can create a pending school + themselves as first admin, but not an active school or a second tenant admin', async () => {
  const db = as('newbie'), b = writeBatch(db);
  b.set(doc(db, 'schools/new-school'), { tenantId: 'new-school', ownerUid: 'newbie', status: 'pending' });
  b.set(doc(db, 'schools/new-school/members/newbie'), { tenantId: 'new-school', active: true, role: 'schoolAdmin', assignedClasses: [], linkedStudentIds: [] });
  b.set(doc(db, 'userSchools/newbie'), { schoolId: 'new-school', role: 'schoolAdmin' });
  await assertSucceeds(b.commit());
  await assertFails(setDoc(doc(as('newbie'), 'schools/other-school'), { tenantId: 'other-school', ownerUid: 'newbie', status: 'active' }));
  await assertFails(setDoc(doc(as('newbie'), 'schools/A/members/newbie'), { tenantId: 'A', active: true, role: 'schoolAdmin', assignedClasses: [], linkedStudentIds: [] }));
});
test('invite claim: role and classes come from the invite; mismatch or reuse fails', async () => {
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'schools/A/invites/CODE1'), { tenantId: 'A', email: 'kid@x.com', role: 'student', classIds: ['c1'], studentIds: ['s1'], used: false }));
  const db = env.authenticatedContext('kid', { email: 'kid@x.com', email_verified: true }).firestore();
  await assertFails(setDoc(doc(db, 'schools/A/members/kid'), { tenantId: 'A', active: true, role: 'schoolAdmin', assignedClasses: ['c1'], linkedStudentIds: ['s1'], inviteCode: 'CODE1' }));
  await assertFails(setDoc(doc(db, 'schools/A/members/kid'), { tenantId: 'A', active: true, role: 'student', assignedClasses: ['c9'], linkedStudentIds: ['s1'], inviteCode: 'CODE1' }));
  await assertSucceeds(setDoc(doc(db, 'schools/A/members/kid'), { tenantId: 'A', active: true, role: 'student', assignedClasses: ['c1'], linkedStudentIds: ['s1'], inviteCode: 'CODE1' }));
});
test('suspended or expired schools are locked out of all data', async () => {
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'schools/A'), { tenantId: 'A', status: 'suspended', ownerUid: 'admA' }));
  await assertFails(getDoc(doc(as('tchA'), 'schools/A/students/s1')));
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'schools/A'), { tenantId: 'A', status: 'active', ownerUid: 'admA', subscription: { expiresAt: 1000, graceDays: 1, features: ['*'] } }));
  await assertFails(getDoc(doc(as('tchA'), 'schools/A/students/s1')));
});
test('package features are enforced by rules (finance blocked on a plan without it)', async () => {
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'schools/A'), { tenantId: 'A', status: 'active', ownerUid: 'admA', subscription: { expiresAt: Date.now() + 1e9, features: ['students.basic'] } }));
  await assertFails(setDoc(doc(as('bursA'), 'schools/A/payments/px'), { tenantId: 'A', amountMinor: 100, verifiedBy: 'bursA' }));
});
test('exam paper readable by students of the class only when published; answer key never', async () => {
  await env.withSecurityRulesDisabled(async c => { const d = c.firestore(); await setDoc(doc(d, 'schools/A/members/stuA'), { tenantId: 'A', active: true, role: 'student', assignedClasses: ['c1'], linkedStudentIds: ['s1'] });
    await setDoc(doc(d, 'schools/A/exams/e1'), { tenantId: 'A', classId: 'c1', published: false }); await setDoc(doc(d, 'schools/A/exams/e1/paper/main'), { tenantId: 'A', questions: [] }); await setDoc(doc(d, 'schools/A/examKeys/e1'), { tenantId: 'A', questions: [{ answer: 'A' }] }); });
  await assertFails(getDoc(doc(as('stuA'), 'schools/A/exams/e1/paper/main')));
  await env.withSecurityRulesDisabled(c => updateDoc(doc(c.firestore(), 'schools/A/exams/e1'), { published: true }));
  await assertSucceeds(getDoc(doc(as('stuA'), 'schools/A/exams/e1/paper/main')));
  await assertFails(getDoc(doc(as('stuA'), 'schools/A/examKeys/e1')));
});
test('parent reads only linked child records', async () => {
  await env.withSecurityRulesDisabled(async c => { const d = c.firestore(); await setDoc(doc(d, 'schools/A/members/parA'), { tenantId: 'A', active: true, role: 'parent', assignedClasses: ['c1'], linkedStudentIds: ['s1'] }); await setDoc(doc(d, 'schools/A/students/s2'), { tenantId: 'A', classId: 'c1' }); });
  await assertSucceeds(getDoc(doc(as('parA'), 'schools/A/students/s1')));
  await assertFails(getDoc(doc(as('parA'), 'schools/A/students/s2')));
});
test('student cannot see published results of an attempt until published; reseller cannot read school data', async () => {
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'schools/A/attemptResults/r1'), { tenantId: 'A', studentUid: 'stuA', finalScore: 5, published: false }));
  await assertFails(getDoc(doc(as('stuA'), 'schools/A/attemptResults/r1')));
  await assertFails(getDoc(doc(as('rep1'), 'schools/A/students/s1')));
});

test('platform owner can issue a schoolAdmin invite and verified invitee is linked automatically', async () => {
  const ownerDb = env.authenticatedContext('owner', { email: 'owner@x.com', email_verified: true }).firestore();
  await assertSucceeds(setDoc(doc(ownerDb, 'schools/C/invites/ADMIN123'), {
    tenantId: 'C', email: 'newadmin@x.com', role: 'schoolAdmin',
    classIds: [], studentIds: [], used: false, ownerIssued: true, createdBy: 'owner'
  }));
  const adminDb = env.authenticatedContext('newadmin', { email: 'newadmin@x.com', email_verified: true }).firestore();
  const batch = writeBatch(adminDb);
  batch.set(doc(adminDb, 'schools/C/members/newadmin'), {
    tenantId: 'C', active: true, role: 'schoolAdmin', assignedClasses: [],
    linkedStudentIds: [], email: 'newadmin@x.com', authUid: 'newadmin', inviteCode: 'ADMIN123'
  });
  batch.update(doc(adminDb, 'schools/C/invites/ADMIN123'), { used: true, usedBy: 'newadmin' });
  batch.set(doc(adminDb, 'userSchools/newadmin'), { schoolId: 'C', role: 'schoolAdmin' });
  await assertSucceeds(batch.commit());
});
