export function createOutbox(store) {
  return {
    async add(op) { const q = (await store.get('outbox')) || []; q.push({ ...op, id: op.id ?? crypto.randomUUID(), tries: 0 }); await store.set('outbox', q); return q.length; },
    async flush(send) { const q = (await store.get('outbox')) || [], left = [], done = [];
      for (const op of q) { try { await send(op); done.push(op.id); } catch (e) { const t = { ...op, tries: op.tries + 1, error: e.message }; if (t.tries < 5 && !e.permanent) left.push(t); else done.push(op.id + ':dropped'); } }
      await store.set('outbox', left); return { sent: done.filter(x => !x.endsWith(':dropped')).length, pending: left.length, dropped: done.filter(x => x.endsWith(':dropped')).length }; },
    pending: async () => ((await store.get('outbox')) || []).length,
  };
}