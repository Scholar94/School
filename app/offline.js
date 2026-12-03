import { createOutbox } from '../core/offline.js';
import { idbStore } from './idb.js';
import { toast } from './state.js';
const outbox = createOutbox(idbStore);
const isNetwork = e => !e.status && (e instanceof TypeError || navigator.onLine === false);
export async function writeSafe(api, path, data, opts) {
  try { await api.set(path, data, opts); return { queued: false }; }
  catch (e) { if (!isNetwork(e)) throw e; await outbox.add({ path, data, opts }); toast('You are offline. Saved on this device; it will sync when you reconnect.'); return { queued: true }; }
}
export const pendingCount = () => outbox.pending();
let flushing = false;
export async function flush(api) {
  if (flushing || !api?.current()) return { sent: 0 }; flushing = true;
  try { const r = await outbox.flush(op => api.set(op.path, op.data, op.opts).catch(e => { if (e.status === 400 || e.status === 403 || e.status === 404) e.permanent = true; throw e; }));
    if (r.sent) toast(`${r.sent} offline change(s) synced.`); if (r.dropped) toast(`${r.dropped} offline change(s) were rejected by the server and discarded.`, 'err'); return r; }
  catch { return { sent: 0 }; } finally { flushing = false; }
}