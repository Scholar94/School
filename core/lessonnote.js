export const FIELDS = ['subject','class','topic','subtopic','week','date','duration','objectives','previousKnowledge','materials','introduction','presentation','teacherActivities','studentActivities','evaluation','summary','assignment','references'];
const OPTIONAL = new Set(['subtopic', 'references', 'previousKnowledge']);
const FLOW = { draft: ['submitted'], submitted: ['approved', 'rejected', 'revision-requested'], 'revision-requested': ['draft', 'submitted'], rejected: ['draft'], approved: [] };
export const missingFields = n => FIELDS.filter(f => !OPTIONAL.has(f) && !String(n.content?.[f] ?? '').trim());
export function createNote(teacher, content) { return { teacherId: teacher.uid, tenantId: teacher.tenantId, status: 'draft', content, revisions: [], reviews: [] }; }
export function editNote(note, content, actor) {
  if (note.teacherId !== actor.uid) throw new Error('Only the author can edit this note');
  if (!['draft', 'revision-requested', 'rejected'].includes(note.status)) throw new Error('Submitted or approved notes cannot be edited');
  return { ...note, content, revisions: [...note.revisions, { at: Date.now(), by: actor.uid, content: note.content }] };
}
export function moveNote(note, to, actor, can, comment = '') {
  if (!FLOW[note.status].includes(to)) throw new Error(`Cannot move a ${note.status} note to ${to}`);
  if (to === 'submitted') { if (note.teacherId !== actor.uid) throw new Error('Only the author can submit'); const m = missingFields(note); if (m.length) throw new Error('Complete: ' + m.join(', ')); }
  else if (['approved', 'rejected', 'revision-requested'].includes(to)) { if (!can(actor, 'notes.approve')) throw new Error('You cannot review lesson notes'); if (note.teacherId === actor.uid) throw new Error('You cannot review your own note'); if (to !== 'approved' && !comment.trim()) throw new Error('A reason is required'); }
  return { ...note, status: to, reviews: to === 'submitted' || to === 'draft' ? note.reviews : [...note.reviews, { at: Date.now(), by: actor.uid, decision: to, comment }] };
}