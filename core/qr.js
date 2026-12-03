// QR payload = opaque id + expiry + HMAC signature. No personal data inside the code.
const enc = new TextEncoder(), b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const key = secret => crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
const sign = async (secret, msg) => b64(await crypto.subtle.sign('HMAC', await key(secret), enc.encode(msg)));
export async function issueToken(secret, { tenantId, subjectId, kind }, validUntil) { const body = [tenantId, subjectId, kind, validUntil].join('.'); return body + '.' + await sign(secret, body); }
export async function verifyToken(secret, token, tenantId, now = Date.now()) {
  const p = String(token).split('.'); if (p.length !== 5) return { ok: false, reason: 'malformed' };
  const [t, id, kind, exp, sig] = p, good = await sign(secret, [t, id, kind, exp].join('.'));
  if (sig.length !== good.length || [...sig].reduce((a, c, i) => a | (c.charCodeAt(0) ^ good.charCodeAt(i)), 0) !== 0) return { ok: false, reason: 'bad-signature' };
  if (t !== tenantId) return { ok: false, reason: 'wrong-school' };
  if (Number(exp) < now) return { ok: false, reason: 'expired' };
  return { ok: true, subjectId: id, kind };
}
export function markScan(records, { subjectId, date, now, lateAfter }) {
  if (records.some(r => r.subjectId === subjectId && r.date === date)) return { duplicate: true, records };
  return { duplicate: false, records: [...records, { subjectId, date, at: now, status: now > lateAfter ? 'late' : 'present' }] };
}