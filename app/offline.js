import { createOutbox } from '../core/offline.js';
import { idbStore } from './idb.js';
import { toast } from './state.js';

const outbox = createOutbox(idbStore);
const isNetwork = e => !e.status && (e instanceof TypeError || navigator.onLine === false);

export async function writeSafe(api, path, data, opts) {
  try { await api.set(path, data, opts); return { queued: false }; }
  catch (e) {
    if (!isNetwork(e)) throw e;
    await outbox.add({ path, data, opts });
    toast('You are offline. This change is safely queued on this device and will sync when you reconnect.');
    return { queued: true };
  }
}

export const pendingCount = () => outbox.pending();
export const failedCount = () => outbox.failed();
export const failedOperations = () => outbox.listFailed();

export async function retryFailedOperations(ids) {
  const count = await outbox.retryFailed(ids);
  if (count) toast(`${count} previously failed change(s) returned to the sync queue.`);
  return count;
}

let flushing = false;
export async function flush(api) {
  if (flushing || !api?.current()) return { sent: 0, pending: await outbox.pending(), failed: await outbox.failed() };
  flushing = true;
  try {
    const r = await outbox.flush(op => api.set(op.path, op.data, op.opts).catch(e => {
      if ([400, 401, 403, 404, 409, 422].includes(e.status)) e.permanent = true;
      throw e;
    }));
    if (r.sent) toast(`${r.sent} offline change(s) synced.`);
    if (r.failed) toast(`${r.failed} change(s) need attention. They were preserved in the failed-sync queue, not discarded.`, 'err');
    return { ...r, failedTotal: await outbox.failed() };
  } catch (e) {
    return { sent: 0, pending: await outbox.pending(), failed: await outbox.failed(), error: String(e?.message || e) };
  } finally { flushing = false; }
}
