// Minimal stand-in for Firebase Auth + Firestore REST, for browser tests only.
// It does NOT enforce Firestore security rules; rules are covered by tests/rules (emulator) separately.
import http from 'node:http';
import { fromValue, fromFields, toFields } from '../app/api.js';
const users = new Map(), byEmail = new Map(), docs = new Map(), oobs = [], driveBlobs = new Map();
let seq = 0;
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(obj)); };
const err = (res, code, message, status) => send(res, code, { error: { message, status } });
const DOC = '/documents/';
const nameToPath = n => n.slice(n.indexOf(DOC) + DOC.length);
const mkDoc = p => ({ name: `projects/p/databases/(default)/documents/${p}`, fields: docs.get(p) });
const parentOf = p => p.split('/').slice(0, -1).join('/');
function matches(fields, filt) {
  if (filt.compositeFilter) return filt.compositeFilter.filters.every(f => matches(fields, f));
  const { field, op, value } = filt.fieldFilter, a = fields[field.fieldPath] ? fromValue(fields[field.fieldPath]) : undefined, b = fromValue(value);
  if (op === 'EQUAL') return JSON.stringify(a) === JSON.stringify(b);
  if (op === 'IN') return b.some(x => JSON.stringify(x) === JSON.stringify(a));
  if (op === 'ARRAY_CONTAINS') return Array.isArray(a) && a.some(x => JSON.stringify(x) === JSON.stringify(b));
  if (op === 'GREATER_THAN_OR_EQUAL') return a >= b;
  if (op === 'LESS_THAN_OR_EQUAL') return a <= b;
  if (op === 'GREATER_THAN') return a > b;
  if (op === 'LESS_THAN') return a < b;
  throw new Error('fake: unsupported op ' + op);
}
function applyWrite(w) {
  if (w.delete) { docs.delete(nameToPath(w.delete)); return; }
  const p = nameToPath(w.update.name), cur = docs.get(p);
  let f = { ...(w.updateMask ? cur || {} : {}), ...Object.fromEntries(Object.entries(w.update.fields).filter(([k]) => !w.updateMask || w.updateMask.fieldPaths.includes(k))) };
  for (const t of w.updateTransforms || []) f[t.fieldPath] = { timestampValue: new Date().toISOString() };
  docs.set(p, f);
}
const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const url = new URL(req.url, 'http://x'); let body = ''; for await (const c of req) body += c; const j = body && body.startsWith('{') ? JSON.parse(body) : {};
  const path = decodeURIComponent(url.pathname);
  try {
    if (path === '/__verify') { users.get(byEmail.get(url.searchParams.get('email'))).verified = true; return send(res, 200, { ok: true }); }
    if (path === '/__oobs') return send(res, 200, oobs);
    if (path === '/__seed') { docs.set(j.path, toFields(j.data)); return send(res, 200, { ok: true }); }
    if (path === '/__delete') { docs.delete(url.searchParams.get('path')); return send(res, 200, { ok: true }); }
    if (path === '/__dump') return send(res, 200, Object.fromEntries([...docs].map(([k, v]) => [k, fromFields(v)])));
    if (path === '/drive') {
      const d = JSON.parse(body);
      if (d.action === 'download') {
        if (!d.idToken?.startsWith('tok:')) return send(res, 200, { ok: false, error: 'You do not have access to this file' });
        const saved = driveBlobs.get(d.fileDocId);
        return send(res, 200, saved ? { ok: true, ...saved } : { ok: true, base64: Buffer.from('hello pdf').toString('base64'), name: 'x.pdf', mimeType: 'application/pdf' });
      }
      if (d.action === 'delete') {
        if (d.fileDocId) { driveBlobs.delete(d.fileDocId); if (d.schoolId) docs.delete(`schools/${d.schoolId}/files/${d.fileDocId}`); }
        return send(res, 200, { ok: true });
      }
      if (!d.idToken || !d.idToken.startsWith('tok:')) return send(res, 200, { ok: false, error: 'Invalid sign-in token' });
      if (!/\.(pdf|docx?|xlsx?|pptx?|jpe?g|png)$/i.test(d.name || '')) return send(res, 200, { ok: false, error: 'File type is not allowed' });
      if (/quota-test/.test(d.name || '')) return send(res, 200, { ok: false, error: 'Service invoked too many times: quota exceeded' });
      const fileId = 'drv' + (++seq);
      const folderPath = ['SCHOOLS', d.schoolId, d.category || 'OTHER DOCUMENTS'].join('/');
      driveBlobs.set(fileId, { base64: d.base64, name: d.name, mimeType: d.mimeType });
      return send(res, 200, { ok: true, fileId, folderId: 'fld' + seq, folderPath, name: d.name, size: Buffer.from(d.base64 || '', 'base64').length, sha256: d.sha256, schoolId: d.schoolId, mimeType: d.mimeType });
    }
    const m = path.match(/accounts:(\w+)$/);
    if (m) {
      if (m[1] === 'signUp') { if (byEmail.has(j.email)) return err(res, 400, 'EMAIL_EXISTS'); const id = 'uid' + ++seq; users.set(id, { id, email: j.email, pw: j.password, verified: false }); byEmail.set(j.email, id); return send(res, 200, { localId: id, idToken: 'tok:' + id, refreshToken: 'ref:' + id, expiresIn: '3600' }); }
      if (m[1] === 'signInWithPassword') { const u = users.get(byEmail.get(j.email)); if (!u || u.pw !== j.password) return err(res, 400, 'INVALID_LOGIN_CREDENTIALS'); return send(res, 200, { localId: u.id, idToken: 'tok:' + u.id, refreshToken: 'ref:' + u.id, expiresIn: '3600' }); }
      if (m[1] === 'lookup') { const u = users.get(j.idToken.slice(4)); return send(res, 200, { users: [{ localId: u.id, email: u.email, emailVerified: u.verified }] }); }
      if (m[1] === 'sendOobCode') { oobs.push({ type: j.requestType, email: j.email || users.get((j.idToken || '').slice(4))?.email }); return send(res, 200, {}); }
    }
    if (path.endsWith('/token')) { const id = new URLSearchParams(body).get('refresh_token').slice(4); return send(res, 200, { id_token: 'tok:' + id, refresh_token: 'ref:' + id, expires_in: '3600', user_id: id }); }
    const i = path.indexOf(DOC); if (i < 0 && !path.endsWith(':commit') && !path.includes(':runQuery')) return err(res, 404, 'not found', 'NOT_FOUND');
    if (path.endsWith(':commit')) {
      for (const w of j.writes) if (w.update && w.currentDocument?.exists === false && docs.has(nameToPath(w.update.name))) return err(res, 409, 'ALREADY_EXISTS', 'ALREADY_EXISTS');
      j.writes.forEach(applyWrite); return send(res, 200, { writeResults: j.writes.map(() => ({})) });
    }
    if (path.includes(':runQuery')) {
      const parent = path.includes(DOC) ? path.slice(path.indexOf(DOC) + DOC.length, path.indexOf(':runQuery')) : '', q = j.structuredQuery, coll = (parent ? parent + '/' : '') + q.from[0].collectionId;
      let out = [...docs].filter(([k]) => parentOf(k) === coll && (!q.where || matches(docs.get(k), q.where))).map(([k]) => k);
      if (q.limit) out = out.slice(0, q.limit);
      return send(res, 200, out.length ? out.map(k => ({ document: mkDoc(k) })) : [{ readTime: 'x' }]);
    }
    const p = path.slice(i + DOC.length);
    if (req.method === 'GET') return docs.has(p) ? send(res, 200, mkDoc(p)) : err(res, 404, 'Document not found', 'NOT_FOUND');
    return err(res, 405, 'fake: unsupported');
  } catch (e) { return err(res, 500, String(e.message)); }
});
export const start = (port = 9099) => new Promise(r => server.listen(port, '127.0.0.1', () => r(server)));
if (import.meta.url === `file://${process.argv[1]}`) start().then(() => console.log('fake firebase on 9099'));
