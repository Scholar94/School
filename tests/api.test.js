import test from 'node:test';
import assert from 'node:assert/strict';
import { toValue, fromValue, toFields, fromFields, fromDoc, createApi } from '../app/api.js';

test('firestore codec round-trips nested data and keeps integers integer', () => {
  const o = { a: 1, b: 1.5, c: 'x', d: true, e: null, f: [1, 'z', { g: 2 }], h: { i: { j: [] } } };
  assert.deepEqual(fromFields(toFields(o)), o);
  assert.deepEqual(toValue(7), { integerValue: '7' });
  assert.deepEqual(toValue(7.25), { doubleValue: 7.25 });
  assert.equal(fromValue(toValue(new Date(5))), 5);
  assert.deepEqual(toFields({ keep: 1, drop: undefined }), { keep: { integerValue: '1' } });
  assert.deepEqual(fromDoc({ name: 'projects/p/databases/(default)/documents/schools/s1/students/STU1', fields: toFields({ n: 'A' }) }), { id: 'STU1', n: 'A' });
});
test('api: requires config, sends bearer token, builds precondition + server-time writes', async () => {
  assert.throws(() => createApi({}), /not configured/);
  const calls = []; const store = new Map();
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
  store.set('ss-session', JSON.stringify({ uid: 'u', email: 'e', idToken: 'T', refreshToken: 'R', expiresAt: Date.now() + 3600e3 }));
  const api = createApi({ apiKey: 'k', projectId: 'p', firestoreBase: 'http://x/docs' }, { storage, fetchImpl: async (url, o) => { calls.push({ url, o }); return { ok: true, status: 200, json: async () => ({}) }; } });
  await api.create('schools/s/students/1', { n: 'A' }, { serverTime: ['createdAt'] });
  const w = JSON.parse(calls[0].o.body).writes[0];
  assert.equal(calls[0].o.headers.Authorization, 'Bearer T');
  assert.deepEqual(w.currentDocument, { exists: false });
  assert.deepEqual(w.updateTransforms, [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }]);
  await api.update('schools/s', { motto: 'x' });
  assert.deepEqual(JSON.parse(calls[1].o.body).writes[0].updateMask, { fieldPaths: ['motto'] });
});
test('api: expired token is refreshed; failed refresh signs out; 403 gets a plain message', async () => {
  const store = new Map([['ss-session', JSON.stringify({ uid: 'u', idToken: 'old', refreshToken: 'R', expiresAt: 0 })]]);
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
  let n = 0;
  const f = async url => { n++; if (url.includes('/token')) return { ok: true, status: 200, json: async () => ({ id_token: 'new', refresh_token: 'R2', expires_in: '3600' }) }; return { ok: false, status: 403, json: async () => ({ error: { status: 'PERMISSION_DENIED' } }) }; };
  const api = createApi({ apiKey: 'k', projectId: 'p', firestoreBase: 'http://x/d' }, { storage, fetchImpl: f });
  await assert.rejects(api.get('schools/a'), /do not have permission/);
  assert.equal(JSON.parse(store.get('ss-session')).idToken, 'new');
  const bad = createApi({ apiKey: 'k', projectId: 'p' }, { storage: { getItem: () => JSON.stringify({ idToken: 'o', refreshToken: 'r', expiresAt: 0 }), setItem() {}, removeItem() { store.set('cleared', 1); } }, fetchImpl: async () => ({ ok: false, status: 400, json: async () => ({}) }) });
  await assert.rejects(bad.get('x'), /session has expired/);
  assert.ok(store.has('cleared'));
});
