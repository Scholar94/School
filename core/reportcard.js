import { compute, rank, classStats } from './assessment.js';
/** results: [{studentId, subjectId, scores}] for one class/term. Only locked (published) results are compiled. */
export function compileClass(scheme, results, students, { requireLocked = true } = {}) {
  const per = {}; for (const r of results) { if (requireLocked && !r.locked) continue; (per[r.studentId] ||= []).push({ subjectId: r.subjectId, ...compute(scheme, r.scores) }); }
  const rows = students.filter(s => per[s.id]).map(s => { const subs = per[s.id], total = subs.reduce((a, x) => a + x.total, 0); return { student: s, subjects: subs, total, average: Math.round(total / subs.length * 100) / 100, passed: subs.filter(x => x.percent >= 40).length }; });
  const positions = new Map(rank(rows, r => r.total).map(x => [x.item.student.id, x.position]));
  const subjectPos = {}; for (const sid of new Set(results.map(r => r.subjectId))) { const ps = rank(rows.filter(r => r.subjects.some(x => x.subjectId === sid)), r => r.subjects.find(x => x.subjectId === sid).total); for (const p of ps) (subjectPos[p.item.student.id] ||= {})[sid] = p.position; }
  return { rows: rows.map(r => ({ ...r, position: positions.get(r.student.id), subjectPositions: subjectPos[r.student.id], outOf: rows.length })), stats: classStats(rows.map(r => r.average)) };
}
export const gradeDistribution = rows => rows.flatMap(r => r.subjects).reduce((m, s) => (m[s.grade] = (m[s.grade] || 0) + 1, m), {});
export function termComparison(prev, curr) { return curr.map(c => { const p = prev.find(x => x.student.id === c.student.id); return { studentId: c.student.id, change: p ? Math.round((c.average - p.average) * 100) / 100 : null }; }); }
export const TRAITS = ['punctuality', 'neatness', 'honesty', 'leadership', 'teamwork', 'creativity'];
/** c: {classTeacher, principal, photoUrl, ratings:{trait:1-5}, attendance:{present,total}, promotion, subjectNames, subjectRemarks, gradeKey:[{min,grade,remark}], term, session} */
export function reportCardHTML(school, row, c = {}) {
  const e = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])), names = c.subjectNames || {}, sr = c.subjectRemarks || {};
  const safeSrc = (src, httpsOnly) => {
    if (!src) return '';
    if (/^https:\/\//.test(src)) return src;
    if (!httpsOnly && /^(blob:|data:image\/(png|jpeg|jpg);base64,)/.test(src)) return src;
    return '';
  };
  const pUrl = safeSrc(c.photoSrc, false) || safeSrc(c.photoUrl, true);
  const lUrl = safeSrc(c.logoSrc, false) || safeSrc(school.logoUrl, true);
  const photo = pUrl ? `<img class="photo" src="${e(pUrl)}" alt="Student photograph" width="90" height="110" style="float:right;object-fit:cover;border:1px solid #999">` : '<div class="photo" style="float:right;width:90px;height:110px;border:1px solid #999;text-align:center;font-size:11px;line-height:110px">Photo</div>';
  const logo = lUrl ? `<img src="${e(lUrl)}" alt="School logo" height="48" style="vertical-align:middle;margin-right:8px">` : '';
  const att = c.attendance && c.attendance.total ? `${c.attendance.present} / ${c.attendance.total} days (${Math.round(c.attendance.present / c.attendance.total * 1000) / 10}%)` : 'Not recorded';
  const ratings = c.ratings && Object.keys(c.ratings).length ? `<h3>Behavioural and skills assessment (1 = poor, 5 = excellent)</h3><table>${TRAITS.filter(t => c.ratings[t]).map(t => `<tr><th>${e(t)}</th><td>${e(c.ratings[t])}</td></tr>`).join('')}</table>` : '';
  const key = c.gradeKey ? `<p style="font-size:11px">Grade key: ${c.gradeKey.map(g => `${e(g.grade)} ≥ ${e(g.min)}%`).join(' · ')}</p>` : '';
  return `<article class="report-card">${photo}<h1>${logo}${e(school.name)}</h1>${school.motto ? `<p><em>${e(school.motto)}</em></p>` : ''}<h2>${e(row.student.name)}</h2><p>${c.session ? `Session ${e(c.session)} · Term ${e(c.term)} · ` : ''}Position ${row.position} of ${row.outOf} · Average ${row.average}</p><p>Attendance: ${e(att)}</p><div style="clear:both"></div><table><tr><th>Subject</th><th>Total</th><th>Grade</th><th>Position</th><th>Remark</th></tr>${row.subjects.map(x => `<tr><td>${e(names[x.subjectId] || x.subjectId)}</td><td>${x.total}</td><td>${e(x.grade)}</td><td>${e(row.subjectPositions?.[x.subjectId] ?? '')}</td><td>${e(sr[x.subjectId] || x.remark)}</td></tr>`).join('')}</table>${key}${ratings}<p>Class teacher: ${e(c.classTeacher)}</p><p>Principal: ${e(c.principal)}</p>${c.promotion ? `<p><strong>Promotion status: ${e(c.promotion)}</strong></p>` : ''}<table class="sign"><tr><td style="height:50px">Class teacher signature</td><td>Principal signature</td><td>School stamp</td></tr></table></article>`;
}