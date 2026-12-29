import test from 'node:test';
import assert from 'node:assert/strict';
import { createOutbox } from '../core/offline.js';

function memoryStore() {
  const values = new Map();
  return { async get(k) { return values.get(k); }, async set(k, v) { values.set(k, structuredClone(v)); } };
}

test('permanent failures are preserved for recovery instead of discarded', async () => {
  const box = createOutbox(memoryStore());
  await box.add({ id: 'write-1', path: 'schools/a/marks/x', data: { score: 8 } });
  const result = await box.flush(async () => { const e = new Error('permission denied'); e.permanent = true; throw e; });
  assert.equal(result.failed, 1);
  assert.equal(await box.pending(), 0);
  assert.equal(await box.failed(), 1);
  assert.equal((await box.listFailed())[0].lastError, 'permission denied');
});

test('transient failures remain queued and retry', async () => {
  const box = createOutbox(memoryStore());
  await box.add({ id: 'write-2', path: 'schools/a/marks/y', data: { score: 9 } });
  const first = await box.flush(async () => { throw new Error('network timeout'); });
  assert.equal(first.pending, 1);
  assert.equal(first.failed, 0);
  const second = await box.flush(async () => {});
  assert.equal(second.sent, 1);
  assert.equal(await box.pending(), 0);
});

test('operations that exhaust five attempts move to failed queue', async () => {
  const box = createOutbox(memoryStore());
  await box.add({ id: 'write-3', path: 'schools/a/marks/z', data: {} });
  for (let i = 0; i < 5; i++) await box.flush(async () => { throw new Error('still unavailable'); });
  assert.equal(await box.pending(), 0);
  assert.equal(await box.failed(), 1);
  assert.equal((await box.listFailed())[0].tries, 5);
});

test('failed operations can be deliberately returned to the retry queue', async () => {
  const box = createOutbox(memoryStore());
  await box.add({ id: 'write-4', path: 'schools/a/marks/w', data: {} });
  await box.flush(async () => { const e = new Error('conflict'); e.permanent = true; throw e; });
  assert.equal(await box.retryFailed(['write-4']), 1);
  assert.equal(await box.failed(), 0);
  assert.equal(await box.pending(), 1);
});
