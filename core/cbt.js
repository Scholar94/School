// Deterministic seeded shuffle so a student's paper is reproducible for review.
function rng(seed) { let s = [...String(seed)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7); return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32; }
export function shuffle(arr, seed) { const r = rng(seed), a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export function buildPaper(exam, bank, studentId) {
  const pool = bank.filter(q => q.approved && exam.subject === q.subject && (!exam.topics?.length || exam.topics.includes(q.topic)));
  const chosen = shuffle(pool, exam.id + studentId).slice(0, exam.questionCount ?? pool.length);
  return chosen.map(q => ({ ...q, options: q.options ? shuffle(q.options, q.id + studentId) : undefined }));
}
const norm = s => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const AUTO = new Set(['mcq', 'truefalse', 'fill', 'short', 'matching']);
export function markQuestion(q, answer) {
  if (!AUTO.has(q.type)) return { status: 'manual', score: null };
  if (answer === undefined || answer === null || answer === '') return { status: 'unanswered', score: 0 };
  let right;
  if (q.type === 'fill' || q.type === 'short') right = (q.accepted ?? [q.answer]).map(norm).includes(norm(answer));
  else if (q.type === 'matching') right = JSON.stringify(Object.entries(q.pairs).sort()) === JSON.stringify(Object.entries(answer).sort());
  else right = norm(answer) === norm(q.answer);
  return right ? { status: 'correct', score: q.marks ?? 1 } : { status: 'wrong', score: -(q.negative ?? 0) };
}
export function markAttempt(paper, answers, { floorAtZero = true } = {}) {
  let auto = 0, pendingManual = 0;
  const detail = paper.map(q => { const m = markQuestion(q, answers[q.id]); if (m.status === 'manual') pendingManual++; else auto += m.score; return { id: q.id, ...m }; });
  return { detail, autoScore: floorAtZero ? Math.max(0, auto) : auto, pendingManual, complete: pendingManual === 0 };
}
/** Server-authoritative window: client timers are display only. */
export function attemptStatus(exam, attempt, now) {
  if (now < exam.opensAt) return 'not-open';
  if (now > exam.closesAt && !attempt) return 'closed';
  if (attempt?.submittedAt) return 'submitted';
  if (attempt && now > Math.min(attempt.startedAt + exam.durationMs, exam.closesAt)) return 'expired';
  return attempt ? 'in-progress' : 'can-start';
}
export function startAttempt(exam, existing, studentId, now) {
  const st = attemptStatus(exam, existing.find(a => !a.submittedAt), now);
  if (['not-open', 'closed'].includes(st)) throw new Error('Examination is not available at this time');
  if (!exam.allowMultiple && existing.some(a => !a.submittedAt)) throw new Error('An attempt is already in progress');
  if (existing.length >= (exam.maxAttempts ?? 1)) throw new Error('No attempts remaining');
  return { studentId, examId: exam.id, startedAt: now, events: [], answers: {} };
}
export function logEvent(attempt, type, now) { return { ...attempt, events: [...attempt.events, { type, at: now }] }; }
export function integrityFlags(attempt, threshold = 3) {
  const blurs = attempt.events.filter(e => e.type === 'blur' || e.type === 'tab-hidden').length;
  return { blurs, suspicious: blurs >= threshold, note: 'Browser events only; they cannot see activity outside the browser.' };
}