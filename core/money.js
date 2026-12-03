// Money is always an integer in the smallest currency unit (kobo, pence, cents).
const DEC = { NGN: 2, USD: 2, GBP: 2, GHS: 2, KES: 2, ZAR: 2, JPY: 0 };
export function toMinor(input, cur = 'NGN') {
  const s = String(input).trim().replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error('Invalid amount');
  const d = DEC[cur] ?? 2, [w, f = ''] = s.split('.');
  if (f.length > d) throw new Error('Too many decimal places for ' + cur);
  return Number(w + f.padEnd(d, '0'));
}
export function format(minor, cur = 'NGN', locale = 'en-NG') {
  if (!Number.isSafeInteger(minor)) throw new Error('Amount must be an integer in minor units');
  const d = DEC[cur] ?? 2;
  return new Intl.NumberFormat(locale, { style: 'currency', currency: cur }).format(minor / 10 ** d);
}
export function balance(billedMinor, payments) {
  const paid = payments.filter(p => p.status === 'verified').reduce((a, p) => a + p.amountMinor, 0);
  return billedMinor - paid;
}
export function assertNoDuplicatePayment(existing, ref) {
  if (existing.some(p => p.ref === ref)) throw new Error('Duplicate payment reference');
}