export function createFeeStructure({ name, classId, session, term, items }) {
  if (!items?.length) throw new Error('A fee structure needs at least one item');
  items.forEach(i => { if (!Number.isSafeInteger(i.amountMinor) || i.amountMinor <= 0) throw new Error(`${i.name}: amount must be a positive integer in minor units`); });
  return { name, classId, session, term, items, totalMinor: items.reduce((a, i) => a + i.amountMinor, 0) };
}
/** discount: {type:'percentBps'|'fixed', value}. Scholarships are discounts with a label. */
export function generateBill(student, structure, discounts = [], existingBills = []) {
  if (existingBills.some(b => b.studentId === student.id && b.session === structure.session && b.term === structure.term && b.structureName === structure.name)) throw new Error('Student has already been billed for this fee structure');
  let off = 0; for (const d of discounts) off += d.type === 'percentBps' ? Math.floor(structure.totalMinor * d.value / 10000) : d.value;
  off = Math.min(off, structure.totalMinor);
  return { studentId: student.id, session: structure.session, term: structure.term, structureName: structure.name, grossMinor: structure.totalMinor, discountMinor: off, netMinor: structure.totalMinor - off, discounts };
}
export function instalmentPlan(netMinor, count, firstDue, intervalDays = 30) {
  if (!Number.isInteger(count) || count < 1) throw new Error('At least one instalment');
  const base = Math.floor(netMinor / count), rem = netMinor - base * count;
  return Array.from({ length: count }, (_, i) => ({ n: i + 1, dueAt: firstDue + i * intervalDays * 86400000, amountMinor: base + (i < rem ? 1 : 0) }));
}
export function recordPayment(bill, payments, { ref, amountMinor, method, verifiedBy }) {
  if (!verifiedBy) throw new Error('A payment must be verified by an authorised staff member');
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) throw new Error('Amount must be a positive integer');
  if (payments.some(p => p.ref === ref)) throw new Error('Duplicate payment reference');
  const paid = payments.filter(p => p.status === 'verified').reduce((a, p) => a + p.amountMinor, 0);
  if (paid + amountMinor > bill.netMinor) throw new Error('Payment exceeds the outstanding balance');
  const p = { ref, amountMinor, method, status: 'verified', verifiedBy, at: Date.now(), receiptNo: 'RC-' + String(payments.length + 1).padStart(6, '0') };
  return { payment: p, balanceMinor: bill.netMinor - paid - amountMinor };
}