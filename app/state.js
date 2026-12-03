export const S = { api: null, user: null, member: null, school: null, isOwner: false, subscription: null };
export const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const slug = s => String(s).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const docId = s => String(s).trim().replace(/[\/\s#?\[\]]+/g, '_');
let tt; export function toast(msg, kind = 'ok') { const t = document.querySelector('#toast'); t.textContent = msg; t.dataset.kind = kind; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 4200); }
export const field = (label, name, { type = 'text', options, required = true, value = '', hint = '', attrs = '' } = {}) => {
  const id = 'f-' + name, req = required ? 'required' : '';
  const ctl = options ? `<select id="${id}" name="${name}" ${req} ${attrs}>${options.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(l)}</option>`; }).join('')}</select>`
    : type === 'textarea' ? `<textarea id="${id}" name="${name}" ${req} ${attrs}>${esc(value)}</textarea>`
    : `<input id="${id}" name="${name}" type="${type}" value="${esc(value)}" ${req} ${attrs} ${type === 'password' ? 'autocomplete="current-password"' : ''}>`;
  return `<div class="field"><label for="${id}">${esc(label)}</label>${ctl}${hint ? `<div class="hint">${esc(hint)}</div>` : ''}</div>`;
};
export const statusPill = s => { const c = ['active', 'approved', 'trial', 'locked', 'published'].includes(s) ? 'active' : ['pending', 'draft', 'grace', 'open'].includes(s) ? 'pending' : 'inactive'; return `<span class="status ${c}">${esc(s)}</span>`; };
export const tableHTML = (heads, rows, empty = 'Nothing here yet.') => `<div class="table-wrap"><table><thead><tr>${heads.map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.join('') : `<tr><td colspan="${heads.length}"><div class="empty-state">${esc(empty)}</div></td></tr>`}</tbody></table></div>`;
export const heading = (title, sub = '', actions = '') => `<div class="page-heading"><div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div><div>${actions}</div></div>`;
export const download = (name, text, type = 'text/csv') => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };