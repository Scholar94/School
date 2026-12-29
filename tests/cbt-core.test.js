import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPaper, markQuestion, markAttempt, attemptStatus, startAttempt, logEvent, integrityFlags } from '../core/cbt.js';

const mcq = { id: 'q1', type: 'mcq', subject: 'math', topic: 'algebra', approved: true, answer: 'B', options: ['A', 'B', 'C', 'D'], marks: 2 };
const exam = { id: 'exam1', subject: 'math', topics: ['algebra'], questionCount: 1, opensAt: 1000, closesAt: 10000, durationMs: 5000, maxAttempts: 2 };

test('paper generation filters unapproved and out-of-scope questions and is reproducible per student', () => {
  const bank = [mcq, { ...mcq, id: 'q2', approved: false }, { ...mcq, id: 'q3', topic: 'geometry' }];
  const a = buildPaper(exam, bank, 'student1');
  assert.deepEqual(a, buildPaper(exam, bank, 'student1'));
  assert.equal(a.length, 1);
  assert.equal(a[0].id, 'q1');
  assert.deepEqual([...a[0].options].sort(), ['A', 'B', 'C', 'D']);
});

test('marking handles normalized text, negative marks and manual essays', () => {
  assert.deepEqual(markQuestion({ type: 'short', answer: 'Photosynthesis', marks: 2 }, '  PHOTOSYNTHESIS '), { status: 'correct', score: 2 });
  assert.deepEqual(markQuestion({ type: 'mcq', answer: 'B', negative: 0.5 }, 'A'), { status: 'wrong', score: -0.5 });
  assert.deepEqual(markQuestion({ type: 'essay', answer: 'x' }, 'response'), { status: 'manual', score: null });
  const marked = markAttempt([{ ...mcq, negative: 5 }], { q1: 'A' });
  assert.equal(marked.autoScore, 0);
  assert.equal(marked.complete, true);
});

test('attempt lifecycle respects opening, closing, duration and submission', () => {
  assert.equal(attemptStatus(exam, null, 999), 'not-open');
  assert.equal(attemptStatus(exam, null, 10001), 'closed');
  assert.equal(attemptStatus(exam, null, 1000), 'can-start');
  assert.equal(attemptStatus(exam, { startedAt: 2000 }, 3000), 'in-progress');
  assert.equal(attemptStatus(exam, { startedAt: 2000 }, 7001), 'expired');
  assert.equal(attemptStatus(exam, { startedAt: 2000, submittedAt: 4000 }, 5000), 'submitted');
});

test('startAttempt enforces in-progress and max-attempt constraints in the domain helper', () => {
  assert.throws(() => startAttempt(exam, [{ startedAt: 2000 }], 'student1', 3000), /already in progress/);
  assert.throws(() => startAttempt(exam, [{ submittedAt: 3000 }, { submittedAt: 4000 }], 'student1', 5000), /No attempts remaining/);
  assert.deepEqual(startAttempt(exam, [], 'student1', 2000), { studentId: 'student1', examId: 'exam1', startedAt: 2000, events: [], answers: {} });
});

test('integrity events are appended without claiming visibility outside the browser', () => {
  const next = logEvent({ events: [] }, 'blur', 1234);
  assert.deepEqual(next.events, [{ type: 'blur', at: 1234 }]);
  const flags = integrityFlags({ events: [{ type: 'blur' }, { type: 'tab-hidden' }, { type: 'blur' }] });
  assert.equal(flags.suspicious, true);
  assert.match(flags.note, /outside the browser/);
});
