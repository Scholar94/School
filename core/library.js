const DAY = 86400000;
export function borrow(copy, loans, borrower, now, { loanDays = 14, maxLoans = 3 } = {}) {
  if (copy.status !== 'available') throw new Error('This copy is not available');
  if (loans.filter(l => l.borrowerId === borrower.id && !l.returnedAt).length >= maxLoans) throw new Error('Borrowing limit reached');
  if (loans.some(l => l.borrowerId === borrower.id && !l.returnedAt && l.dueAt < now)) throw new Error('Return overdue books first');
  return { copy: { ...copy, status: 'on-loan' }, loan: { copyId: copy.id, bookId: copy.bookId, borrowerId: borrower.id, borrowerType: borrower.type, borrowedAt: now, dueAt: now + loanDays * DAY, returnedAt: null, fineMinor: 0 } };
}
export const fineFor = (loan, now, finePerDayMinor) => Math.max(0, Math.ceil(((loan.returnedAt ?? now) - loan.dueAt) / DAY)) * finePerDayMinor;
export function giveBack(copy, loan, now, finePerDayMinor) {
  if (loan.returnedAt) throw new Error('Already returned');
  return { copy: { ...copy, status: 'available' }, loan: { ...loan, returnedAt: now, fineMinor: fineFor({ ...loan, returnedAt: now }, now, finePerDayMinor) } };
}
export const overdue = (loans, now) => loans.filter(l => !l.returnedAt && l.dueAt < now);
export function addCopies(book, existing, n) { if (!Number.isInteger(n) || n < 1) throw new Error('Copies must be at least 1'); return Array.from({ length: n }, (_, i) => ({ id: `${book.id}-${existing + i + 1}`, bookId: book.id, status: 'available' })); }