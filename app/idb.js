const mem = new Map();
const open = () => new Promise((res, rej) => { if (!globalThis.indexedDB) return rej(new Error('no idb')); const r = indexedDB.open('scholarsuite', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
export const idbStore = {
  async get(k) { try { const db = await open(); return await new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); } catch { return mem.get(k); } },
  async set(k, v) { try { const db = await open(); await new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); } catch { mem.set(k, v); } },
};
export const get = k => idbStore.get(k);
export const set = (k, v) => idbStore.set(k, v);