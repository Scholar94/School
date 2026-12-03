const MSG = { EMAIL_EXISTS: 'An account with this email already exists.', INVALID_LOGIN_CREDENTIALS: 'Email or password is incorrect.', INVALID_PASSWORD: 'Email or password is incorrect.', EMAIL_NOT_FOUND: 'Email or password is incorrect.', USER_DISABLED: 'This account has been suspended.', TOO_MANY_ATTEMPTS_TRY_LATER: 'Too many attempts. Try again later.', WEAK_PASSWORD: 'Password is too weak.' };
export function passwordProblems(pw) { const p = []; if (pw.length < 10) p.push('at least 10 characters'); if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw)) p.push('upper and lower case letters'); if (!/\d/.test(pw)) p.push('a number'); return p; }
export function createAuth({ apiKey, fetchImpl = (...a) => fetch(...a), identityBase = 'https://identitytoolkit.googleapis.com/v1' }) {
  if (!apiKey) throw new Error('Firebase API key is not configured');
  async function call(method, body) {
    const res = await fetchImpl(`${identityBase}/accounts:${method}?key=${encodeURIComponent(apiKey)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const json = await res.json();
    if (!res.ok) { const code = String(json?.error?.message || '').split(' ')[0]; throw Object.assign(new Error(MSG[code] || 'Request failed. Try again.'), { code }); }
    return json;
  }
  return {
    async register(email, password) { const bad = passwordProblems(password); if (bad.length) throw new Error('Password needs ' + bad.join(', ') + '.'); const u = await call('signUp', { email, password, returnSecureToken: true }); await call('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken: u.idToken }); return { uid: u.localId, emailVerified: false }; },
    async login(email, password) { const u = await call('signInWithPassword', { email, password, returnSecureToken: true }); const info = await call('lookup', { idToken: u.idToken }); if (!info.users?.[0]?.emailVerified) throw new Error('Verify your email address before signing in. A new link can be requested.'); return { uid: u.localId, idToken: u.idToken, refreshToken: u.refreshToken, expiresAt: Date.now() + Number(u.expiresIn) * 1000 }; },
    resetPassword: email => call('sendOobCode', { requestType: 'PASSWORD_RESET', email }).then(() => true),
    resendVerification: async (email, password) => { const u = await call('signInWithPassword', { email, password, returnSecureToken: true }); await call('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken: u.idToken }); return true; },
  };
}