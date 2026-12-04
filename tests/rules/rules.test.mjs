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
  await m('A', 'admA', 'schoolAdmin'); await m('A', 'tchA', 'subjectTeacher', { assignedClasses: ['c1'] }); await m('A', 'tch2', 'subjectTeacher', { assignedClasses: ['c9'] }); await m('A', 'prA', 'principal'); await m('A', 'stuA', 'student', { linkedStudentIds: ['s1'], assignedClasses: ['c1'] }); await m('A', 'bursA', 'bursar'); await m('B', 'admB', 'schoolAdmin');
  await setDoc(doc(d, 'platformOwners/owner'), { ok: true });
  await setDoc(doc(d, 'schools/A'), { tenantId: 'A', status: 'active', ownerUid: 'admA', subscription: { package: 'standard', features: ['*'] } });
  await setDoc(doc(d, 'schools/A/students/s1'), { tenantId: 'A', classId: 'c1', authUid: 'stuA', parentUids: ['parA'] });
  await setDoc(doc(d, 'schools/A/scores/sc1'), { tenantId: 'A', classId: 'c1', studentId: 's1', locked: true, history: [], studentUid: 'stuA', authUid: 'stuA' });
  await setDoc(doc(d, 'schools/A/scores/sc2'), { tenantId: 'A', classId: 'c1', locked: false, history: [] });
  await setDoc(doc(d, 'schools/A/exams/e1'), { tenantId: 'A', classId: 'c1', published: true, opensAt: 0, closesAt: 9999999999999, durationMs: 3600000 });
  await setDoc(doc(d, 'schools/A/homework/h1'), { tenantId: 'A', classId: 'c1', teacherUid: 'tchA', status: 'published' }); });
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
test('student attempt cannot set its own marks', async () => {
  await assertFails(setDoc(doc(as('stuA'), 'schools/A/attempts/a1'), { tenantId: 'A', studentUid: 'stuA', autoScore: 100 }));
  await assertSucceeds(setDoc(doc(as('stuA'), 'schools/A/attempts/a2'), { tenantId: 'A', examId: 'e1', studentUid: 'stuA', startedAt: serverTimestamp(), answers: {} }));
  await assertFails(updateDoc(doc(as('stuA'), 'schools/A/attempts/a2'), { finalScore: 100 }));
  await assertSucceeds(updateDoc(doc(as('stuA'), 'schools/A/attempts/a2'), { answers: { q1: 'A' } }));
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

test('submission creation and access require active student membership', async () => {
  await assertFails(setDoc(doc(as('outsider'), 'schools/A/submissions/s1'), {
    tenantId: 'A', assignmentId: 'h1', studentUid: 'outsider', studentId: 's1', score: null
  }));
  await assertSucceeds(setDoc(doc(as('stuA'), 'schools/A/submissions/s2'), {
    tenantId: 'A', assignmentId: 'h1', studentUid: 'stuA', studentId: 's1', teacherUid: 'tchA', score: null
  }));
});

test('borrower cannot read a loan in a school without active membership', async () => {
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'schools/A/loans/l1'), {
    tenantId: 'A', borrowerUid: 'stuA', copyId: 'book1'
  }));
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'schools/A/loans/l2'), {
    tenantId: 'A', borrowerUid: 'outsider', copyId: 'book2'
  }));
  await assertSucceeds(getDoc(doc(as('stuA'), 'schools/A/loans/l1')));
  await assertFails(getDoc(doc(as('outsider'), 'schools/A/loans/l2')));
});

test('parent message replies are restricted to school leadership or assigned staff', async () => {
  await env.withSecurityRulesDisabled(async c => {
    const d = c.firestore();
    await setDoc(doc(d, 'schools/A/members/parA'), {
      tenantId: 'A', active: true, role: 'parent', assignedClasses: []
    });
    await setDoc(doc(d, 'schools/A/parentMessages/m1'), {
      tenantId: 'A', parentUid: 'parA', senderUid: 'parA', classId: 'c1',
      status: 'open', replies: [], body: 'Question'
    });
  });
  const reply = { byUid: 'tchA', text: 'We will follow up.' };
  await assertFails(updateDoc(doc(as('parA'), 'schools/A/parentMessages/m1'), {
    replies: [reply], status: 'replied', updatedAt: Date.now()
  }));
  await assertSucceeds(updateDoc(doc(as('tchA'), 'schools/A/parentMessages/m1'), {
    replies: [reply], status: 'replied', updatedAt: Date.now()
  }));
});

test('issued bills cannot be edited after creation', async () => {
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'schools/A/bills/b1'), {
    tenantId: 'A', studentId: 's1', netMinor: 50000, status: 'issued'
  }));
  await assertFails(updateDoc(doc(as('bursA'), 'schools/A/bills/b1'), { netMinor: 1 }));
});

test('CBT marking data is limited to exam reviewers and assigned-class teachers', async () => {
  await env.withSecurityRulesDisabled(async c => {
    const d = c.firestore();
    await setDoc(doc(d, 'schools/A/exams/e1'), { tenantId: 'A', classId: 'c1', published: true });
    await setDoc(doc(d, 'schools/A/exams/e1/paper/main'), { tenantId: 'A', questions: [] });
    await setDoc(doc(d, 'schools/A/examKeys/e1'), { tenantId: 'A', questions: [] });
    await setDoc(doc(d, 'schools/A/attempts/a1'), { tenantId: 'A', examId: 'e1', studentUid: 'stuA', answers: {} });
  });
  await assertSucceeds(getDoc(doc(as('tchA'), 'schools/A/examKeys/e1')));
  await assertFails(getDoc(doc(as('tch2'), 'schools/A/examKeys/e1')));
  await assertSucceeds(getDoc(doc(as('tchA'), 'schools/A/attempts/a1')));
  await assertFails(getDoc(doc(as('tch2'), 'schools/A/attempts/a1')));
});

test('exam and student paper can be created atomically by an assigned teacher', async () => {
  const d = as('tchA'), batch = writeBatch(d);
  batch.set(doc(d, 'schools/A/exams/e2'), { tenantId: 'A', classId: 'c1', published: false });
  batch.set(doc(d, 'schools/A/exams/e2/paper/main'), { tenantId: 'A', questions: [] });
  batch.set(doc(d, 'schools/A/examKeys/e2'), { tenantId: 'A', questions: [] });
  await assertSucceeds(batch.commit());
  await assertFails(setDoc(doc(as('tch2'), 'schools/A/exams/e3'), {
    tenantId: 'A', classId: 'c1', published: false
  }));
});

test('restore approval can transition once from approved to applied', async () => {
  await assertSucceeds(setDoc(doc(as('admA'), 'schools/A/restoreJobs/r2'), {
    tenantId: 'A', status: 'pending-approval', requestedBy: 'admA'
  }));
  await assertSucceeds(updateDoc(doc(as('prA'), 'schools/A/restoreJobs/r2'), {
    status: 'approved', approvedBy: 'prA'
  }));
  await assertSucceeds(updateDoc(doc(as('prA'), 'schools/A/restoreJobs/r2'), {
    status: 'applied', approvedBy: 'prA'
  }));
  await assertFails(updateDoc(doc(as('prA'), 'schools/A/restoreJobs/r2'), {
    status: 'approved', approvedBy: 'prA'
  }));
});
