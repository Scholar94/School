// Fully configurable assessment scheme: nothing about 40/60 or grade bands is hard-coded.
export const DEFAULT_SCHEME = {
  components: [{ key: 'classwork', label: 'Classwork', max: 10 }, { key: 'test1', label: 'First test', max: 10 }, { key: 'test2', label: 'Second test', max: 10 }, { key: 'assignment', label: 'Assignment', max: 10 }, { key: 'exam', label: 'Examination', max: 60 }],
  grades: [{ min: 70, grade: 'A', remark: 'Excellent' }, { min: 60, grade: 'B', remark: 'Very good' }, { min: 50, grade: 'C', remark: 'Good' }, { min: 45, grade: 'D', remark: 'Fair' }, { min: 40, grade: 'E', remark: 'Pass' }, { min: 0, grade: 'F', remark: 'Fail' }],
};
export function validateScheme(s) {
  const keys = s.components.map(c => c.key);
  if (new Set(keys).size !== keys.length) throw new Error('Duplicate component keys');
  if (s.components.some(c => !(c.max > 0))) throw new Error('Every component needs a positive maximum');
  const total = s.components.reduce((a, c) => a + c.max, 0);
  const g = [...s.grades].sort((a, b) => b.min - a.min);
  if (g[g.length - 1].min !== 0) throw new Error('Grade bands must start at 0');
  if (new Set(g.map(x => x.min)).size !== g.length) throw new Error('Duplicate grade boundaries');
  return total;
}
export function validateScores(scheme, scores) {
  const errors = [], missing = [];
  for (const c of scheme.components) {
    const v = scores[c.key];
    if (v === undefined || v === null || v === '') { missing.push(c.key); continue; }
    if (typeof v !== 'number' || !Number.isFinite(v)) errors.push(`${c.label} must be a number`);
    else if (v < 0 || v > c.max) errors.push(`${c.label} must be between 0 and ${c.max}`);
  }
  return { ok: errors.length === 0, errors, missing };
}
export function compute(scheme, scores) {
  const max = validateScheme(scheme), v = validateScores(scheme, scores);
  if (!v.ok) throw new Error(v.errors.join('; '));
  const total = scheme.components.reduce((a, c) => a + (scores[c.key] ?? 0), 0);
  const percent = Math.round((total / max) * 10000) / 100;
  const band = [...scheme.grades].sort((a, b) => b.min - a.min).find(b => percent >= b.min);
  return { total, max, percent, grade: band.grade, remark: band.remark, missing: v.missing };
}
/** Standard competition ranking: ties share a position (1,2,2,4). */
export function rank(items, valueOf) {
  const sorted = [...items].sort((a, b) => valueOf(b) - valueOf(a));
  let last = null, pos = 0;
  return sorted.map((it, i) => { const v = valueOf(it); if (v !== last) { pos = i + 1; last = v; } return { item: it, position: pos }; });
}
export function classStats(values) {
  if (!values.length) return { average: 0, highest: 0, lowest: 0, count: 0 };
  return { average: Math.round(values.reduce((a, b) => a + b, 0) / values.length * 100) / 100, highest: Math.max(...values), lowest: Math.min(...values), count: values.length };
}
// Locking: published results cannot change without an authorised reopening that is recorded.
export function applyEdit(result, newScores, actor, can) {
  if (result.locked) {
    if (!can(actor, 'scores.reopen')) throw new Error('Result is locked; reopening requires authorisation');
    result = { ...result, locked: false, history: [...result.history, { at: Date.now(), by: actor.uid, action: 'reopened' }] };
  }
  return { ...result, scores: newScores, history: [...result.history, { at: Date.now(), by: actor.uid, action: 'edited', before: result.scores }] };
}