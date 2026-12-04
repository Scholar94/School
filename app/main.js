import { createApi } from './api.js';
import { S, esc, toast, field } from './state.js';
import { can } from '../core/permissions.js';
import { subscriptionState } from '../core/subscription.js';
import { registerSchool } from '../core/school.js';
import { DEFAULT_SCHEME } from '../core/assessment.js';
import { passwordProblems } from '../core/auth.js';
import { VIEWS, NAV, ACT, FORM, navAllowed } from './views.js';
import './views2.js';
import './views3.js';
import './views4.js';
import './views5.js';
import { flush } from './offline.js';
import { resolveProtectedImages, clearBlobCache } from './upload.js';

const root = document.querySelector('#root');
export const memberForCan = () => S.isOwner ? { role: 'platformOwner', active: true, uid: S.user.uid } : (S.reseller && !S.school) ? { role: 'reseller', active: true, uid: S.user.uid } : S.member && { ...S.member, role: S.member.customRole && S.customRoles?.[S.member.customRole] ? S.member.customRole : S.member.role, tenantId: S.school?.id, uid: S.user?.uid };
export const allowed = perm => { const m = memberForCan(); return !!m && can(m, perm, S.isOwner || (S.reseller && !S.school) ? { customRoles: S.customRoles } : { tenantId: S.school?.id, customRoles: S.customRoles }); };
export const subState = () => S.isOwner || !S.school ? 'active' : subscriptionState(S.school?.subscription);
export const writeBlock = () => { const st = subState(); return st === 'expired' || st === 'suspended' ? 'This school subscription is ' + st + '. Contact your administrator.' : null; };

const authShell = body => `<main class="auth-wrap"><div class="auth-card">${body}</div></main>`;
const msg = (t, k = 'err') => t ? `<div class="${k === 'ok' ? 'okmsg' : 'err'}" role="${k === 'ok' ? 'status' : 'alert'}">${esc(t)}</div>` : '';

function authView(mode = 'login', note = '', kind = 'err') {
  const brand = `<h1>ScholarSuite</h1>`;
  if (mode === 'register') return root.innerHTML = authShell(`${brand}<p class="lead">Create your account. You will register or join a school next.</p>${msg(note, kind)}<form data-form="register" novalidate>${field('Email', 'email', { type: 'email', attrs: 'autocomplete="email"' })}${field('Password', 'password', { type: 'password', hint: 'At least 10 characters with upper and lower case letters and a number.', attrs: 'autocomplete="new-password"' })}<button class="btn primary" type="submit">Create account</button></form><div class="auth-links"><a href="#" data-act="auth-login">Back to sign in</a></div>`);
  if (mode === 'reset') return root.innerHTML = authShell(`${brand}<p class="lead">We will email you a reset link.</p>${msg(note, kind)}<form data-form="reset" novalidate>${field('Email', 'email', { type: 'email' })}<button class="btn primary" type="submit">Send reset link</button></form><div class="auth-links"><a href="#" data-act="auth-login">Back to sign in</a></div>`);
  root.innerHTML = authShell(`${brand}<p class="lead">Sign in to your school.</p>${msg(note, kind)}<form data-form="login" novalidate>${field('Email', 'email', { type: 'email', attrs: 'autocomplete="email"' })}${field('Password', 'password', { type: 'password' })}<button class="btn primary" type="submit">Sign in</button></form><div class="auth-links"><a href="#" data-act="auth-register">Create account</a><a href="#" data-act="auth-reset">Forgot password?</a></div>${/Verify your email/.test(note) ? '<div class="auth-links"><a href="#" data-act="resend">Resend verification email</a></div>' : ''}`);
}
const val = (form, n) => form.elements[n].value.trim();

async function loadProfile() {
  clearBlobCache();
  const u = S.api.current(); S.user = u;
  S.isOwner = !!(await S.api.get('platformOwners/' + u.uid));
  const us = S.isOwner ? null : await S.api.get('userSchools/' + u.uid);
  S.school = S.member = S.reseller = null;
  if (us) { S.school = await S.api.get('schools/' + us.schoolId); S.member = await S.api.get(`schools/${us.schoolId}/members/${u.uid}`); }
  S.customRoles = {}; if (S.school && S.member) { try { S.customRoles = Object.fromEntries((await S.api.query(`schools/${S.school.id}`, 'roles')).map(r => [r.id, r.permissions])); } catch { /* optional */ } }
  if (!S.isOwner && !us) {
    try { const rs = await S.api.query('', 'resellers', { where: [['email', '==', String(u.email).toLowerCase()]] }); if (rs[0]) { S.reseller = rs[0]; if (!rs[0].authUid) await S.api.update('resellers/' + rs[0].id, { authUid: u.uid }); } } catch { /* not a reseller */ }
  }
  applyBranding(); render(); flush(S.api);
}
export function applyBranding() {
  const b = S.school?.branding;
  if (b?.primary && /^#[0-9a-f]{6}$/i.test(b.primary)) document.documentElement.style.setProperty('--navy', b.primary);
  if (b?.secondary && /^#[0-9a-f]{6}$/i.test(b.secondary)) document.documentElement.style.setProperty('--navy2', b.secondary);
  try { const t = localStorage.getItem('ss-theme'); if (t) document.documentElement.dataset.theme = t; } catch { /* storage unavailable */ }
}
function onboarding(note = '') {
  root.innerHTML = authShell(`<h1>Welcome</h1><p class="lead">Signed in as ${esc(S.user.email)}. Your account is not linked to a school yet.</p>${msg(note)}
  <h2 style="font-size:15px">Join with an invitation</h2><form data-form="join" novalidate>${field('School ID', 'schoolId')}${field('Invitation code', 'code')}<button class="btn primary" type="submit">Join school</button></form>
  <hr style="margin:20px 0;border:0;border-top:1px solid var(--line)"><h2 style="font-size:15px">Register a new school</h2><form data-form="school" novalidate>${field('School name', 'name')}${field('School type', 'type', { options: ['primary', 'secondary', 'combined', 'nursery', 'tertiary'] })}${field('Country', 'country', { value: 'NG' })}${field('Currency', 'currency', { options: ['NGN', 'GBP', 'USD', 'GHS', 'KES', 'ZAR'] })}${field('Time zone', 'timezone', { value: 'Africa/Lagos' })}${field('Motto', 'motto', { required: false })}<button class="btn primary" type="submit">Submit for approval</button></form><div class="auth-links"><a href="#" data-act="logout">Sign out</a></div>`);
}
function pending() { root.innerHTML = authShell(`<h1>${esc(S.school.name)}</h1><p class="lead">Your school registration is <strong>${esc(S.school.status)}</strong>.</p>${S.school.status === 'pending' ? '<div class="banner">Waiting for platform approval. You will be able to sign in and set up the school once it is approved.</div>' : '<div class="err">This school is suspended. Contact the platform owner.</div>'}<div class="auth-links"><a href="#" data-act="logout">Sign out</a></div>`); }

export function currentRoute() { return (location.hash.replace(/^#\/?/, '') || 'dashboard'); }
export function render() {
  if (!S.user) return authView('login');
  if (!S.isOwner && !S.school && !S.reseller) return onboarding();
  if (!S.isOwner && !(S.reseller && !S.school) && (!S.member || S.member.active !== true)) return root.innerHTML = authShell(`<h1>Access disabled</h1><p class="lead">Your membership is inactive.</p><div class="auth-links"><a href="#" data-act="logout">Sign out</a></div>`);
  if (!S.isOwner && S.school && S.school.status !== 'active') return pending();
  const items = NAV.filter(navAllowed), route = currentRoute(), cur = items.find(n => n.id === route) || items[0];
  const st = subState(), role = S.isOwner ? 'Platform owner' : S.member ? (S.member.customRole && S.customRoles?.[S.member.customRole] ? S.member.customRole : S.member.role) : 'Reseller';
  const brandLogo = S.school?.logoFileId
    ? `<img class="brand-logo" data-drive-img="${esc(S.school.logoFileId)}" alt="${esc(S.school.name)} logo" hidden>`
    : S.school?.logoUrl && /^https:\/\//.test(S.school.logoUrl)
      ? `<img class="brand-logo" src="${esc(S.school.logoUrl)}" alt="${esc(S.school.name)} logo">`
      : `<div class="brand-mark">S</div>`;
  root.innerHTML = `<a class="skip" href="#content">Skip to content</a><div class="app-shell"><aside class="sidebar" aria-label="Main"><div class="brand">${brandLogo}<div><strong>ScholarSuite</strong><span class="sub">${esc(S.school?.name || (S.reseller ? S.reseller.businessName : 'Platform'))}</span></div></div><nav>${items.map(n => `<a class="nav-item ${n.id === cur.id ? 'active' : ''}" href="#/${n.id}" ${n.id === cur.id ? 'aria-current="page"' : ''}>${esc(n.label)}</a>`).join('')}</nav><div class="sidebar-bottom"><button class="btn ghost" data-act="theme" type="button">Toggle theme</button></div></aside><div class="main-area"><header class="topbar"><button class="mobile-menu icon-btn" data-act="menu" type="button" aria-label="Open menu">☰</button><div class="top-actions"><span class="role-tag">${esc(role)}</span><span class="sub">${esc(S.user.email)}</span><button class="btn" data-act="logout" type="button">Sign out</button></div></header><main class="content" id="content" tabindex="-1">${st === 'grace' ? '<div class="banner">Subscription is in its grace period. Renew to keep adding records.</div>' : ''}${st === 'expired' || st === 'suspended' ? `<div class="banner">Subscription ${st}. The school is read-only.</div>` : ''}<div id="view"><div class="loading">Loading…</div></div></main></div></div>`;
  resolveProtectedImages(root);
  runView(cur.id);
}
async function runView(id) {
  const el = document.querySelector('#view');
  try {
    el.innerHTML = await VIEWS[id]();
    document.querySelector('#content').focus({ preventScroll: true });
    resolveProtectedImages(el);
  } catch (e) { el.innerHTML = `<div class="err" role="alert">${esc(e.message || 'Something went wrong.')} <button class="btn" data-act="retry" type="button">Retry</button></div>`; }
}
export const refresh = () => runView(currentRoute() in VIEWS ? currentRoute() : 'dashboard');

const run = async (fn, btn) => { if (btn) btn.disabled = true; try { await fn(); } catch (e) { toast(e.message || 'Something went wrong.', 'err'); } finally { if (btn) btn.disabled = false; } };
document.addEventListener('click', e => {
  if (e.target.closest('.sidebar nav a')) document.querySelector('.sidebar')?.classList.remove('open');
  const el = e.target.closest('[data-act]'); if (!el) return; const a = el.dataset.act;
  if (a.startsWith('auth-')) { e.preventDefault(); return authView(a.slice(5)); }
  const core = {
    logout: () => { clearBlobCache(); S.api.logout(); Object.assign(S, { user: null, member: null, school: null, isOwner: false, reseller: null }); location.hash = ''; authView('login'); },
    theme: () => { const r = document.documentElement; r.dataset.theme = r.dataset.theme === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('ss-theme', r.dataset.theme); } catch { /* ignore */ } },
    menu: () => document.querySelector('.sidebar').classList.toggle('open'),
    retry: refresh,
    resend: async () => { const f = document.querySelector('form[data-form=login]'); await S.api.resendVerification(val(f, 'email'), f.elements.password.value); authView('login', 'A new verification email has been sent.', 'ok'); },
  };
  e.preventDefault(); const fn = core[a] || ACT[a]; if (fn) run(() => fn(el, e), el);
});
document.addEventListener('submit', e => {
  const f = e.target.closest('form[data-form]'); if (!f) return; e.preventDefault();
  const name = f.dataset.form, btn = f.querySelector('[type=submit]');
  if (!f.hasAttribute('data-custom-validation') && !f.checkValidity()) { f.reportValidity(); return; }
  const handlers = {
    async login() { try { await S.api.login(val(f, 'email'), f.elements.password.value); await loadProfile(); } catch (er) { authView('login', er.message); } },
    async register() { const p = passwordProblems(f.elements.password.value); if (p.length) return authView('register', 'Password needs ' + p.join(', ') + '.'); try { await S.api.register(val(f, 'email'), f.elements.password.value); authView('login', 'Account created. Check your email and click the verification link, then sign in.', 'ok'); } catch (er) { authView('register', er.message); } },
    async reset() { try { await S.api.resetPassword(val(f, 'email')); } catch { /* do not reveal whether the email exists */ } authView('login', 'If that email has an account, a reset link is on its way.', 'ok'); },
    async school() {
      let sc; try { sc = registerSchool({ name: val(f, 'name'), type: val(f, 'type'), country: val(f, 'country'), currency: val(f, 'currency'), timezone: val(f, 'timezone'), motto: val(f, 'motto'), adminEmail: S.user.email }); } catch (er) { return onboarding(er.message); }
      const api = S.api, uid = S.user.uid, { id, createdAt, ...rest } = sc; let ref = ''; try { ref = sessionStorage.getItem('ss-ref') || ''; } catch { /* ignore */ }
      try { await api.commit([api.write(`schools/${id}`, { ...rest, tenantId: id, ownerUid: uid, assessmentScheme: DEFAULT_SCHEME, currentSession: '', currentTerm: 1, referralCode: ref }, { mustNotExist: true, serverTime: ['createdAt'] }), api.write(`schools/${id}/members/${uid}`, { tenantId: id, active: true, role: 'schoolAdmin', assignedClasses: [], linkedStudentIds: [], email: S.user.email, authUid: uid }, { mustNotExist: true, serverTime: ['joinedAt'] }), api.write(`userSchools/${uid}`, { schoolId: id, role: 'schoolAdmin' }, { mustNotExist: true })]); }
      catch (er) { return onboarding(er.status === 409 ? 'A school with that name already exists. Choose a different name.' : er.message); }
      await loadProfile();
    },
    async join() {
      const sid = val(f, 'schoolId').toLowerCase(), code = val(f, 'code'), api = S.api, uid = S.user.uid;
      let inv; try { inv = await api.get(`schools/${sid}/invites/${code}`); } catch { inv = null; }
      if (!inv || inv.used) return onboarding('That invitation is invalid or has already been used.');
      if (String(inv.email).toLowerCase() !== String(S.user.email).toLowerCase()) return onboarding('This invitation was issued to a different email address.');
      try { await api.commit([api.write(`schools/${sid}/members/${uid}`, { tenantId: sid, active: true, role: inv.role, assignedClasses: inv.classIds || [], linkedStudentIds: inv.studentIds || [], email: S.user.email, authUid: uid, inviteCode: code }, { mustNotExist: true, serverTime: ['joinedAt'] }), api.write(`schools/${sid}/invites/${code}`, { used: true, usedBy: uid }, { mask: ['used', 'usedBy', 'usedAt'], serverTime: ['usedAt'] }), api.write(`userSchools/${uid}`, { schoolId: sid, role: inv.role }, { mustNotExist: true })]); }
      catch (er) { return onboarding(er.message); }
      await loadProfile();
    },
  };
  const fn = handlers[name] || FORM[name]; const sub = e.submitter || btn; if (fn) run(() => fn(f, sub), sub);
});
window.addEventListener('online', () => S.api && flush(S.api));
window.addEventListener('hashchange', () => { if (S.user && (S.isOwner || S.school?.status === 'active')) render(); });

(async function boot() {
  try { const r = new URLSearchParams(location.search).get('ref'); if (r && /^[A-Za-z0-9]{4,12}$/.test(r)) sessionStorage.setItem('ss-ref', r.toUpperCase()); } catch { /* ignore */ }
  const cfg = window.SS_CONFIG;
  if (!cfg) { root.innerHTML = authShell(`<h1>Setup required</h1><p class="lead">Copy <code>firebase-config.example.js</code> to <code>firebase-config.js</code> and add your Firebase web configuration. See docs/OWNER-ONLY-ACTIONS.md.</p>`); return; }
  try { S.api = createApi(cfg); } catch (e) { root.innerHTML = authShell(`<h1>Setup required</h1><div class="err">${esc(e.message)}</div>`); return; }
  if (S.api.current()) { try { await loadProfile(); } catch (e) { S.api.logout(); S.user = null; authView('login', e.message); } } else authView('login');
})();