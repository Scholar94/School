// Browser data layer: Firebase Auth + Firestore over REST. Works with production or the Firebase emulator (see config bases).
import { createAuth } from '../core/auth.js';
export function toValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  switch (typeof v) {
    case 'boolean': return { booleanValue: v };
    case 'number': return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    case 'string': return { stringValue: v };
    case 'object': return { mapValue: { fields: toFields(v) } };
  }
  throw new Error('Unsupported value type');
}
export const toFields = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, toValue(v)]));
export function fromValue(v) {
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('stringValue' in v) return v.stringValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
  if ('mapValue' in v) return fromFields(v.mapValue.fields || {});
  return null;
}
export const fromFields = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, fromValue(v)]));
export const fromDoc = d => ({ id: d.name.split('/').pop(), ...fromFields(d.fields) });
const OPS = { '==': 'EQUAL', '!=': 'NOT_EQUAL', '<': 'LESS_THAN', '<=': 'LESS_THAN_OR_EQUAL', '>': 'GREATER_THAN', '>=': 'GREATER_THAN_OR_EQUAL', in: 'IN', 'array-contains': 'ARRAY_CONTAINS' };
export class ApiError extends Error { constructor(msg, status, code) { super(msg); this.status = status; this.code = code; } }
const FRIENDLY = { 403: 'You do not have permission to do that.', 404: 'Record not found.', 409: 'That record already exists.', 429: 'Too many requests. Try again shortly.' };
export function createApi(cfg, { fetchImpl = (...a) => fetch(...a), storage = globalThis.sessionStorage } = {}) {
  if (!cfg?.apiKey || !cfg?.projectId) throw new Error('Firebase is not configured');
  const idBase = cfg.identityBase || 'https://identitytoolkit.googleapis.com/v1';
  const tokBase = cfg.secureTokenBase || 'https://securetoken.googleapis.com/v1';
  const fs = cfg.firestoreBase || `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents`;
  const prefix = `projects/${cfg.projectId}/databases/(default)/documents/`;
  const auth = createAuth({ apiKey: cfg.apiKey, fetchImpl, identityBase: idBase });
  const KEY = 'ss-session';
  let session = null; try { session = JSON.parse(storage?.getItem(KEY) || 'null'); } catch { session = null; }
  const persist = s => { session = s; try { s ? storage?.setItem(KEY, JSON.stringify(s)) : storage?.removeItem(KEY); } catch {} };
  async function token() {
    if (!session) throw new ApiError('Please sign in.', 401, 'UNAUTHENTICATED');
    if (session.expiresAt - 60000 > Date.now()) return session.idToken;
    const res = await fetchImpl(`${tokBase}/token?key=${encodeURIComponent(cfg.apiKey)}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(session.refreshToken)}` });
    const j = await res.json();
    if (!res.ok) { persist(null); throw new ApiError('Your session has expired. Please sign in again.', 401, 'SESSION_EXPIRED'); }
    persist({ ...session, idToken: j.id_token, refreshToken: j.refresh_token, expiresAt: Date.now() + Number(j.expires_in) * 1000 });
    return session.idToken;
  }
  async function call(method, url, body) {
    const res = await fetchImpl(url, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await token() }, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { const e = Array.isArray(json) ? json[0]?.error : json.error; throw new ApiError(FRIENDLY[res.status] || e?.message || 'Request failed.', res.status, e?.status); }
    return json;
  }
  const where = w => { const fs_ = w.map(([f, op, v]) => ({ fieldFilter: { field: { fieldPath: f }, op: OPS[op], value: toValue(v) } })); return fs_.length === 1 ? fs_[0] : { compositeFilter: { op: 'AND', filters: fs_ } }; };
  const write = (path, data, { serverTime = [], mustNotExist = false, mask } = {}) => ({ update: { name: prefix + path, fields: toFields(data) }, ...(mask ? { updateMask: { fieldPaths: mask } } : {}), ...(serverTime.length ? { updateTransforms: serverTime.map(f => ({ fieldPath: f, setToServerValue: 'REQUEST_TIME' })) } : {}), ...(mustNotExist ? { currentDocument: { exists: false } } : {}) });
  return {
    auth, current: () => session && { uid: session.uid, email: session.email },
    async register(email, pw) { return auth.register(email, pw); },
    async login(email, pw) { const u = await auth.login(email, pw); persist({ ...u, email }); return { uid: u.uid, email }; },
    logout() { persist(null); }, resetPassword: email => auth.resetPassword(email), resendVerification: (e, p) => auth.resendVerification(e, p), idToken: token,
    async get(path) { try { return fromDoc(await call('GET', `${fs}/${path}`)); } catch (e) { if (e.status === 404) return null; throw e; } },
    async query(parent, collection, { where: w = [], orderBy, limit } = {}) {
      const q = { from: [{ collectionId: collection }], ...(w.length ? { where: where(w) } : {}), ...(orderBy ? { orderBy: [{ field: { fieldPath: orderBy[0] }, direction: orderBy[1] === 'desc' ? 'DESCENDING' : 'ASCENDING' }] } : {}), ...(limit ? { limit } : {}) };
      const out = await call('POST', `${fs}${parent ? '/' + parent : ''}:runQuery`, { structuredQuery: q });
      return out.filter(r => r.document).map(r => fromDoc(r.document));
    },
    write, commit: writes => call('POST', `${fs}:commit`, { writes }), remove: path => call('POST', `${fs}:commit`, { writes: [{ delete: prefix + path }] }),
    set: (path, data, o) => call('POST', `${fs}:commit`, { writes: [write(path, data, o)] }),
    create: (path, data, o = {}) => call('POST', `${fs}:commit`, { writes: [write(path, data, { ...o, mustNotExist: true })] }),
    update: (path, data, o = {}) => call('POST', `${fs}:commit`, { writes: [write(path, data, { ...o, mask: Object.keys(data) })] }),
  };
}