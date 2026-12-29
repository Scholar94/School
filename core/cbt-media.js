// Pure helpers for CBT question-image authoring. No browser or storage dependencies.
export function questionImageAlt(filename) {
  const name = String(filename || '');
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const value = stem.replaceAll('-', ' ').replaceAll('_', ' ').trim().split(' ').filter(Boolean).join(' ');
  return value || 'Question image';
}

export function isSupportedQuestionImage(mimeType) {
  return mimeType === 'image/jpeg' || mimeType === 'image/png';
}

export function removeMediaItem(items, index) {
  const next = Array.isArray(items) ? [...items] : [];
  if (Number.isInteger(index) && index >= 0 && index < next.length) next.splice(index, 1);
  return next;
}

export function moveMediaItem(items, from, to) {
  const next = Array.isArray(items) ? [...items] : [];
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from >= next.length || to < 0 || to >= next.length || from === to) return next;
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
