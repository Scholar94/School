export function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); f = ''; if (row.some(x => x !== '')) rows.push(row); row = []; }
    else f += c; }
  row.push(f); if (row.some(x => x !== '')) rows.push(row);
  if (q) throw new Error('Unterminated quoted field');
  return rows;
}
// Spreadsheet formula injection guard for exports.
export const safeCell = v => { const s = String(v ?? ''); return /^[=+\-@\t\r]/.test(s) ? "'" + s : s; };
export const toCSV = rows => rows.map(r => r.map(v => { const s = safeCell(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n');
/** Preview an import: validate, detect duplicates (in file and against existing keys). Writes nothing. */
export function previewImport(text, { required, unique, existing = new Set(), rules = {} }) {
  const [head, ...body] = parseCSV(text), h = head.map(x => x.trim());
  const missingCols = required.filter(c => !h.includes(c));
  if (missingCols.length) return { fatal: 'Missing columns: ' + missingCols.join(', '), valid: [], errors: [] };
  const seen = new Set(), valid = [], errors = [];
  body.forEach((r, i) => { const rec = Object.fromEntries(h.map((k, j) => [k, (r[j] ?? '').trim()])), line = i + 2, errs = [];
    required.forEach(c => { if (!rec[c]) errs.push(`${c} is required`); });
    for (const [k, fn] of Object.entries(rules)) if (rec[k] && !fn(rec[k])) errs.push(`${k} is invalid`);
    const key = rec[unique]; if (key) { if (seen.has(key)) errs.push(`Duplicate ${unique} in file`); else if (existing.has(key)) errs.push(`${unique} already exists`); seen.add(key); }
    errs.length ? errors.push({ line, errors: errs }) : valid.push(rec); });
  return { valid, errors };
}