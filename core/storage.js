export const ALLOWED = { pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };
export function driveUploadPeriod(meta = {}, school = {}) {\n  return {\n    session: String(meta.session || school.currentSession || ''),\n    term: String(meta.term || ('Term ' + (school.currentTerm || 1)))\n  };\n}\nexport async function sha256(bytes) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join(''); }
export function validateUpload(file, { maxBytes, usedBytes, quotaBytes }) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (!ALLOWED[ext]) throw new Error('This file type is not allowed');
  if (file.type && file.type !== ALLOWED[ext] && !(ext === 'jpg' && file.type === 'image/jpeg')) throw new Error('File content type does not match its extension');
  if (file.size <= 0) throw new Error('File is empty');
  if (file.size > maxBytes) throw new Error('File is larger than the upload limit');
  if (usedBytes + file.size > quotaBytes) throw new Error('School storage quota would be exceeded');
  return ext;
}
export const folderPath = ({ schoolId, session, term, className, subject, teacherId, docType }) => [schoolId, session, term, className, subject, teacherId, docType].map(p => String(p || 'general').replace(/[^\w.-]+/g, '_'));
export function resolveDriveFolderSegments(meta = {}) {
  const clean = (v, fb = 'General') => String(v || fb).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 80) || fb;
  const sid = clean(meta.schoolId, 'school');
  const cat = String(meta.category || 'other');
  const session = clean(meta.session || 'Unassigned Session');
  const term = clean(meta.term || 'General Term');
  const cls = clean(meta.className || 'All Classes');
  const sub = clean(meta.subject || 'General Subject');
  if (cat === 'school-logo' || cat === 'school-profile') return ['SCHOOLS', sid, 'SCHOOL PROFILE'];
  if (cat === 'student-photo') return ['SCHOOLS', sid, 'STUDENTS', clean(meta.studentId || meta.uploaderUid || 'profile')];
  if (cat === 'teacher-photo') return ['SCHOOLS', sid, 'TEACHERS', clean(meta.teacherUid || meta.uploaderUid || 'profile')];
  if (cat === 'lesson-note') return ['SCHOOLS', sid, 'ACADEMIC SESSIONS', session, term, 'LESSON NOTES', cls, sub];
  if (cat === 'homework') return ['SCHOOLS', sid, 'ACADEMIC SESSIONS', session, term, 'ASSIGNMENTS', cls, sub];
  if (cat === 'submission') return ['SCHOOLS', sid, 'ACADEMIC SESSIONS', session, term, 'STUDENT SUBMISSIONS', cls, sub, clean(meta.studentId || meta.uploaderUid || 'student')];
  if (cat === 'exam-material') return ['SCHOOLS', sid, 'ACADEMIC SESSIONS', session, term, 'EXAMINATIONS', cls, sub];
  if (cat === 'question-image') return ['SCHOOLS', sid, 'QUESTION BANK', sub];
  if (cat === 'result-doc') return ['SCHOOLS', sid, 'RESULTS', session, term, cls];
  if (cat === 'financial') return ['SCHOOLS', sid, 'FINANCIAL DOCUMENTS', session, term];
  if (cat === 'certificate') return ['SCHOOLS', sid, 'CERTIFICATES'];
  return ['SCHOOLS', sid, 'OTHER DOCUMENTS', clean(cat)];
}
export const isDuplicate = (existing, hash) => existing.find(f => f.sha256 === hash) || null;
export const canAccessFile = (file, user, can) => file.tenantId === user.tenantId && (file.ownerUid === user.uid || can(user, 'school.manage') || (file.audience || []).some(a => a === 'all' || a === user.role || user.classIds?.includes(a)));
// Adapter interface: primary Drive gateway, with automatic fall back when quota/limits are hit.
export function withFallback(primary, secondary) { return { async upload(file, meta) { try { return { ...(await primary.upload(file, meta)), store: primary.name }; } catch (e) { if (!secondary || !/quota|limit|rate/i.test(e.message)) throw e; return { ...(await secondary.upload(file, meta)), store: secondary.name }; } } }; }
