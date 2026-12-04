// Registers the service worker, exposes an install prompt and a user-approved update flow.
let deferred = null;
const bar = (text, label, onClick) => { const d = document.createElement('div'); d.setAttribute('role', 'status'); d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:99;background:#102a56;color:#fff;padding:12px 14px;border-radius:10px;display:flex;gap:12px;align-items:center;justify-content:space-between;font:13px system-ui'; d.innerHTML = `<span></span><span><button style="margin-right:8px;padding:6px 12px;border-radius:8px;border:0;background:#fff;color:#102a56;font-weight:600"></button><button aria-label="Dismiss" style="border:0;background:transparent;color:#fff;font-size:16px">✕</button></span>`; d.querySelector('span').textContent = text; const [a, x] = d.querySelectorAll('button'); a.textContent = label; a.onclick = () => { onClick(); d.remove(); }; x.onclick = () => d.remove(); document.body.append(d); };
const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; if (!standalone) bar('Install ScholarSuite on this device for faster access and offline drafts.', 'Install', async () => { deferred.prompt(); await deferred.userChoice; deferred = null; }); });
if (ios && !standalone && !localStorage.getItem('ss-ios-hint')) { try { localStorage.setItem('ss-ios-hint', '1'); } catch {} bar('To install: tap Share, then “Add to Home Screen”.', 'Got it', () => {}); }
if ('serviceWorker' in navigator && navigator.serviceWorker && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(reg => {
    reg?.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) bar('A new version is ready.', 'Update now', () => w.postMessage('SKIP_WAITING')); }); });
  }).catch(err => console.warn('Service worker registration failed', err));
  let reloaded = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
}
export const requestSync = async () => { const r = await navigator.serviceWorker?.ready; if (r?.sync) await r.sync.register('ss-outbox'); };