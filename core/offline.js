/**
 * Durable offline outbox. Failed writes are preserved for inspection/recovery.
 */
const OUTBOX_KEY = 'outbox';
const FAILED_KEY = 'outbox-failed';

export function createOutbox(store) {
  return {
    async add(op) {
      const q = (await store.get(OUTBOX_KEY)) || [];
      q.push({ ...op, id: op.id ?? crypto.randomUUID(), tries: 0, queuedAt: op.queuedAt ?? Date.now() });
      await store.set(OUTBOX_KEY, q);
      return q.length;
    },
    async flush(send) {
      const q = (await store.get(OUTBOX_KEY)) || [];
      const failed = (await store.get(FAILED_KEY)) || [];
      const left = [], newlyFailed = [];
      for (const op of q) {
        try { await send(op); }
        catch (e) {
          const next = { ...op, tries: (Number(op.tries) || 0) + 1, lastError: String(e?.message || e || 'Unknown sync error'), lastAttemptAt: Date.now() };
          if (e?.permanent || next.tries >= 5) newlyFailed.push(next);
          else left.push(next);
        }
      }
      await store.set(OUTBOX_KEY, left);
      if (newlyFailed.length) await store.set(FAILED_KEY, [...failed, ...newlyFailed]);
      return { sent: q.length - left.length - newlyFailed.length, pending: left.length, failed: newlyFailed.length };
    },
    async pending() { return ((await store.get(OUTBOX_KEY)) || []).length; },
    async failed() { return ((await store.get(FAILED_KEY)) || []).length; },
    async listFailed() { return (await store.get(FAILED_KEY)) || []; },
    async retryFailed(ids) {
      const failed = (await store.get(FAILED_KEY)) || [];
      const selected = ids ? failed.filter(op => ids.includes(op.id)) : failed;
      const selectedIds = new Set(selected.map(op => op.id));
      const remaining = failed.filter(op => !selectedIds.has(op.id));
      const queued = (await store.get(OUTBOX_KEY)) || [];
      await store.set(FAILED_KEY, remaining);
      await store.set(OUTBOX_KEY, [...queued, ...selected.map(op => ({ ...op, tries: 0, lastError: null }))]);
      return selected.length;
    }
  };
}
