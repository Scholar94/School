export function submit(hw, existing, student, content, now) {
  if (hw.status !== 'published') throw new Error('Assignment is not open');
  if (existing.some(s => s.studentId === student.id && s.status !== 'returned')) throw new Error('You have already submitted this assignment');
  return { assignmentId: hw.id, studentId: student.id, content, submittedAt: now, late: now > hw.dueAt, status: 'submitted', score: null };
}
export function mark(sub, hw, score, feedback, actor) {
  if (actor.uid !== hw.teacherId) throw new Error('Only the assigning teacher can mark this work');
  if (!Number.isFinite(score) || score < 0 || score > hw.maxScore) throw new Error(`Score must be between 0 and ${hw.maxScore}`);
  return { ...sub, score, feedback, status: 'marked', markedAt: Date.now() };
}
export const returnForCorrection = (sub, note) => { if (!note?.trim()) throw new Error('Explain what to correct'); return { ...sub, status: 'returned', feedback: note }; };
export const canViewModelAnswer = (hw, now) => !!hw.modelAnswerPublishedAt && now >= hw.modelAnswerPublishedAt;