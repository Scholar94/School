import { S, esc, docId, toast } from './state.js';
import { q, base, sid, audit, classList, subjList } from './views.js';
import { allowed } from './main.js';
import { PACKAGES } from '../core/subscription.js';
import { sha256, validateUpload, folderPath, resolveDriveFolderSegments, withFallback } from '../core/storage.js';
import { idbStore } from './idb.js';

export const driveGatewayUrl = () => window.SS_CONFIG?.driveUploadUrl && !/^YOUR_/.test(window.SS_CONFIG.driveUploadUrl) ? window.SS_CONFIG.driveUploadUrl : null;
export const schoolDriveGatewayUrl = () => window.SS_CONFIG?.schoolDriveConnectorUrl || 'https://script.google.com/macros/s/AKfycbwwj8YT6HQRNcOXGxuJxl9ET8tsZNH2Zr3jmN7ySZqNCl37GxftsbhQtWSf3tE5FBWJsA/exec';
export const selectedStorageProvider = () => S.school?.storage?.provider === 'school-google-drive' ? 'school-google-drive' : 'central-google-drive';
export const formatBytes = b => b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : (b / 1048576).toFixed(2) + ' MB';

const toB64 = buf => {
  let s = '';
  const b = new Uint8Array(buf);
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};

let activeGatewayRequest = null;
export function abortUpload() {
  if (activeGatewayRequest) {
    activeGatewayRequest.abort();
    activeGatewayRequest = null;
  }
}

/**
 * Google Apps Script ContentService responses redirect across origins and cannot
 * reliably be read by XHR/fetch from GitHub Pages. Submit through a hidden iframe
 * and return the result to this page with postMessage instead.
 */
export const gwCall = (body, onProgress) => new Promise((resolve, reject) => {
  const url = driveGatewayUrl();
  if (!url) return reject(new Error('The Drive gateway is not configured.'));
  const nonce = crypto.randomUUID();
  const frameName = 'ss-drive-' + nonce.replace(/-/g, '');
  const frame = document.createElement('iframe');
  frame.name = frameName;
  frame.style.display = 'none';
  frame.setAttribute('aria-hidden', 'true');
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = url;
  form.target = frameName;
  form.enctype = 'application/x-www-form-urlencoded';
  form.style.display = 'none';
  const field = document.createElement('input');
  field.type = 'hidden';
  field.name = 'payload';
  field.value = JSON.stringify({ ...body, requestNonce: nonce, parentOrigin: window.location.origin });
  form.appendChild(field);

  let settled = false;
  const cleanup = () => {
    window.removeEventListener('message', onMessage);
    clearTimeout(timer);
    form.remove();
    frame.remove();
    if (activeGatewayRequest?.nonce === nonce) activeGatewayRequest = null;
  };
  const finish = (fn, value) => {
    if (settled) return;
    settled = true;
    cleanup();
    fn(value);
  };
  const onMessage = event => {
    if (event.source !== frame.contentWindow || !event.data || event.data.channel !== 'scholarsuite-drive' || event.data.nonce !== nonce) return;
    onProgress?.(100);
    finish(resolve, event.data.result);
  };
  const timer = setTimeout(() => finish(reject, new Error('The Drive gateway did not respond in time. Check the Apps Script deployment and try again.')), 120000);
  activeGatewayRequest = {
    nonce,
    abort() { finish(reject, new Error('Upload cancelled.')); }
  };
  window.addEventListener('message', onMessage);
  document.body.append(frame, form);
  onProgress?.(5);
  try { form.submit(); }
  catch (error) { finish(reject, new Error('Could not submit the request to the Drive gateway: ' + (error.message || error))); }
});

// Separate connector transport; the existing central gateway remains unchanged.
export const schoolDriveCall = (body, onProgress) => new Promise((resolve, reject) => {
  const url = schoolDriveGatewayUrl();
  if (!url) return reject(new Error('The school Drive connector is not configured.'));
  const nonce = crypto.randomUUID(), frameName = 'ss-school-drive-' + nonce.replace(/-/g, '');
  const frame = document.createElement('iframe'); frame.name = frameName; frame.style.display = 'none';
  const form = document.createElement('form'); form.method = 'POST'; form.action = url; form.target = frameName; form.enctype = 'application/x-www-form-urlencoded'; form.style.display = 'none';
  const input = document.createElement('input'); input.type = 'hidden'; input.name = 'payload'; input.value = JSON.stringify({ ...body, requestNonce: nonce }); form.append(input);
  let done = false;
  const cleanup = () => { window.removeEventListener('message', receive); clearTimeout(timer); frame.remove(); form.remove(); };
  const finish = (fn, value) => { if (done) return; done = true; cleanup(); fn(value); };
  const receive = e => { if (e.source !== frame.contentWindow || e.data?.channel !== 'scholarsuite-drive' || e.data?.nonce !== nonce) return; onProgress?.(100); finish(resolve, e.data.result); };
  const timer = setTimeout(() => finish(reject, new Error('School Drive connector timed out.')), 120000);
  window.addEventListener('message', receive); document.body.append(frame, form); onProgress?.(5);
  try { form.submit(); } catch (e) { finish(reject, e); }
});


export async function connectSchoolDrive() {
  if (!allowed('school.manage')) throw new Error('Only a school administrator can connect storage.');
  const popup = window.open('about:blank', 'scholarsuite-school-drive', 'width=640,height=760');
  if (!popup) throw new Error('Allow pop-ups for ScholarSuite, then try again.');
  try {
    const res = await schoolDriveCall({ action: 'connect-start', idToken: await S.api.idToken(), schoolId: sid() });
    if (!res.ok || !res.authUrl) throw new Error(res.error || 'Could not start Google Drive connection.');
    popup.location.href = res.authUrl;
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { window.removeEventListener('message', receive); reject(new Error('Google Drive connection timed out.')); }, 180000);
      const receive = e => {
        if (e.source !== popup || e.data?.channel !== 'scholarsuite-school-drive') return;
        clearTimeout(timer); window.removeEventListener('message', receive);
        if (e.data.ok) resolve(true); else reject(new Error(e.data.error || 'Google Drive connection failed.'));
      };
      window.addEventListener('message', receive);
    });
  } catch (e) { try { popup.close(); } catch {} throw e; }
}
export async function getSchoolDriveConnectionStatus() {
  const res = await schoolDriveCall({ action: 'connection-status', idToken: await S.api.idToken(), schoolId: sid() });
  if (!res.ok) throw new Error(res.error || 'Could not check school Drive connection.');
  return res;
}

const LOCAL_STORE_KEY = 'ss-local-files';
const blobCache = new Map();
export function clearBlobCache(fileDocId) {
  if (fileDocId) {
    const hit = blobCache.get(fileDocId);
    if (hit?.url) try { URL.revokeObjectURL(hit.url); } catch {}
    blobCache.delete(fileDocId);
    return;
  }
  for (const [, v] of blobCache) if (v?.url) try { URL.revokeObjectURL(v.url); } catch {}
  blobCache.clear();
}

async function saveLocalFallback(id, buf, mimeType, name) {
  const all = (await idbStore.get(LOCAL_STORE_KEY)) || {};
  all[id] = { mimeType, name, base64: toB64(buf) };
  await idbStore.set(LOCAL_STORE_KEY, all);
}

async function readLocalFallback(id) {
  const all = (await idbStore.get(LOCAL_STORE_KEY)) || {};
  return all[id] || null;
}

async function removeLocalFallback(id) {
  const all = (await idbStore.get(LOCAL_STORE_KEY)) || {};
  if (id in all) { delete all[id]; await idbStore.set(LOCAL_STORE_KEY, all); }
}

export function schoolQuotaBytes() {
  return (S.school?.subscription?.custom?.limits?.storageMB ?? PACKAGES[S.school?.subscription?.package]?.limits?.storageMB ?? 200) * 1048576;
}

/**
 * Central Drive upload entry point for all modules.
 * Never prompts for Google OAuth; uses the signed-in user's Firebase ID token.
 */
export async function uploadFileToDrive(file, meta = {}, { onProgress, dedupe = 'error' } = {}) {
  if (!file) throw new Error('Choose a file.');
  const provider = selectedStorageProvider();
  if (provider === 'central-google-drive' && !driveGatewayUrl()) throw new Error('The central Drive gateway is not configured.');

  const admin = allowed('school.manage');
  const existingFiles = await (admin ? q('files', { limit: 500 }) : q('files', { where: [['ownerUid', '==', S.user.uid]], limit: 500 })).catch(() => []);
  const usedBytes = existingFiles.reduce((a, x) => a + (x.size || 0), 0);
  const quotaBytes = schoolQuotaBytes();
  validateUpload(file, {
    maxBytes: Math.min(S.school?.policies?.maxUploadMB || 4, 20) * 1048576,
    usedBytes,
    quotaBytes
  });

  const buf = await file.arrayBuffer();
  const hash = await sha256(buf);
  const dupList = admin || S.member?.role === 'principal'
    ? await q('files', { where: [['sha256', '==', hash]] }).catch(() => [])
    : await q('files', { where: [['sha256', '==', hash], ['ownerUid', '==', S.user.uid]] }).catch(() => []);
  if (dupList[0]) {
    if (dedupe === 'reuse') return { ...dupList[0], reused: true };
    throw new Error(`This file was already uploaded as "${dupList[0].name}".`);
  }

  const [classes, subjects] = await Promise.all([classList().catch(() => []), subjList().catch(() => [])]);
  const clsName = meta.className || classes.find(c => c.id === meta.classId)?.name || '';
  const subName = meta.subject || subjects.find(s => s.id === meta.subjectId)?.name || '';
  const folderSegs = resolveDriveFolderSegments({
    schoolId: sid(),
    session: meta.session || S.school?.currentSession,
    term: meta.term || ('Term ' + (S.school?.currentTerm || 1)),
    className: clsName,
    subject: subName,
    studentId: meta.studentId || '',
    teacherUid: meta.teacherUid || '',
    uploaderUid: S.user.uid,
    category: meta.category || 'other'
  });

  const adapter = withFallback(
    {
      name: provider,
      async upload() {
        const payload = { idToken: await S.api.idToken(), schoolId: sid(), name: file.name, mimeType: file.type || 'application/octet-stream', base64: toB64(buf), sha256: hash, session: S.school?.currentSession || '', term: 'Term ' + (S.school?.currentTerm || 1), className: clsName, subject: subName, studentId: meta.studentId || '', teacherUid: meta.teacherUid || '', category: meta.category || 'other', path: folderPath({ schoolId: sid() }) };
        const res = provider === 'school-google-drive' ? await schoolDriveCall({ ...payload, action: 'upload' }, onProgress) : await gwCall(payload, onProgress);
        if (!res.ok) throw new Error(res.error || 'Drive upload failed.');
        return { ...res, store: provider };
      }
    },
    {
      name: 'local-fallback',
      async upload() {
        const fid = 'loc_' + crypto.randomUUID().replace(/-/g, '').slice(0, 14);
        await saveLocalFallback(fid, buf, file.type || 'application/octet-stream', file.name);
        return {
          ok: true,
          fileId: fid,
          folderId: '',
          folderPath: folderSegs.join('/'),
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: buf.byteLength,
          sha256: hash
        };
      }
    }
  );

  const res = await adapter.upload(file, meta);
  const fId = docId(res.fileId);
  const record = {
    tenantId: sid(),
    ownerUid: S.user.uid,
    name: res.name,
    title: meta.title || res.name,
    size: res.size,
    mimeType: res.mimeType,
    sha256: res.sha256,
    driveFileId: res.fileId,
    folderId: res.folderId || '',
    folderPath: res.folderPath || folderSegs.join('/'),
    category: meta.category || 'other',
    module: meta.module || meta.category || 'documents',
    entityId: meta.entityId || '',
    classId: meta.classId || '',
    subjectId: meta.subjectId || '',
    studentId: meta.studentId || '',
    audience: Array.isArray(meta.audience) ? meta.audience : [],
    storage: res.store === 'local-fallback' ? 'local-fallback' : (res.store || 'google-drive'),
    storageProvider: res.store === 'school-google-drive' ? 'school-google-drive' : 'central-google-drive',
    pendingDriveSync: res.store === 'local-fallback'
  };
  await S.api.create(`${base('files')}/${fId}`, record, { serverTime: ['createdAt'] });
  await audit('file.upload', fId, { category: record.category, store: record.storage });
  return { id: fId, ...record, createdAt: Date.now() };
}

export async function getProtectedFileBlobUrl(fileDocOrId) {
  const id = typeof fileDocOrId === 'string' ? fileDocOrId : fileDocOrId?.id;
  if (!id) throw new Error('File ID is missing.');
  const cached = blobCache.get(id);
  if (cached) return cached;

  let res;
  if (id.startsWith('loc_')) {
    const loc = await readLocalFallback(id);
    if (!loc) throw new Error('Local fallback file is unavailable on this browser.');
    res = { ok: true, ...loc };
  } else {
    const fileDoc = typeof fileDocOrId === 'object' ? fileDocOrId : await S.api.get(base('files') + '/' + id);
    if (!fileDoc) throw new Error('File record not found.');
    const request = { action: 'download', idToken: await S.api.idToken(), schoolId: sid(), fileDocId: id, driveFileId: fileDoc.driveFileId, name: fileDoc.name };
    res = fileDoc.storageProvider === 'school-google-drive' || fileDoc.storage === 'school-google-drive' ? await schoolDriveCall(request) : await gwCall(request);
    if (!res.ok) throw new Error(res.error || 'Could not load file.');
  }
  const bin = atob(res.base64);
  const arr = Uint8Array.from(bin, c => c.charCodeAt(0));
  const blob = new Blob([arr], { type: res.mimeType || 'application/octet-stream' });
  const entry = { url: URL.createObjectURL(blob), mimeType: res.mimeType, name: res.name };
  blobCache.set(id, entry);
  return entry;
}

export async function downloadDriveFile(fileDocOrId) {
  const entry = await getProtectedFileBlobUrl(fileDocOrId);
  const a = document.createElement('a');
  a.href = entry.url;
  a.download = entry.name || 'download';
  document.body.append(a);
  a.click();
  a.remove();
}

export async function deleteDriveFile(fileDocOrId) {
  const id = typeof fileDocOrId === 'string' ? fileDocOrId : fileDocOrId?.id;
  if (!id) throw new Error('File ID is missing.');
  if (id.startsWith('loc_')) {
    await S.api.remove(`${base('files')}/${id}`);
    await removeLocalFallback(id);
  } else {
    const fileDoc = typeof fileDocOrId === 'object' ? fileDocOrId : await S.api.get(base('files') + '/' + id);
    if (!fileDoc) throw new Error('File record not found.');
    const request = { action: 'delete', idToken: await S.api.idToken(), schoolId: sid(), fileDocId: id, driveFileId: fileDoc.driveFileId };
    const res = fileDoc.storageProvider === 'school-google-drive' || fileDoc.storage === 'school-google-drive' ? await schoolDriveCall(request) : await gwCall(request);
    if (!res.ok) throw new Error(res.error || 'Delete failed.');
  }
  clearBlobCache(id);
  await audit('file.delete', id);
}

export async function updateFileMetadata(fileDocId, patch) {
  const clean = {};
  if ('title' in patch) clean.title = String(patch.title || '').trim();
  if ('category' in patch) clean.category = String(patch.category || 'other');
  if ('classId' in patch) clean.classId = String(patch.classId || '');
  if ('subjectId' in patch) clean.subjectId = String(patch.subjectId || '');
  if ('audience' in patch) clean.audience = Array.isArray(patch.audience) ? patch.audience : [];
  await S.api.update(`${base('files')}/${fileDocId}`, clean);
  await audit('file.update', fileDocId, { fields: Object.keys(clean) });
}

export async function resolveProtectedImages(root = document) {
  const els = [...root.querySelectorAll('img[data-drive-img]')];
  await Promise.all(els.map(async img => {
    const fid = img.dataset.driveImg;
    if (!fid || img.dataset.loaded === fid) return;
    try {
      const { url } = await getProtectedFileBlobUrl(fid);
      img.src = url;
      img.hidden = false;
      img.dataset.loaded = fid;
    } catch { /* keep fallback hidden/alt */ }
  }));
}

export function openModal(title, html) {
  let wrap = document.querySelector('#ss-modal-wrap');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'ss-modal-wrap';
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="ss-modal-title"><div class="modal-head"><h2 id="ss-modal-title"></h2><button type="button" class="btn" data-act="close-modal" aria-label="Close">Close</button></div><div id="ss-modal-body"></div></div>`;
    document.body.append(wrap);
    wrap.addEventListener('click', e => {
      if (e.target === wrap || e.target.closest('[data-act="close-modal"]')) wrap.classList.remove('open');
    });
  }
  wrap.querySelector('#ss-modal-title').textContent = title;
  wrap.querySelector('#ss-modal-body').innerHTML = html;
  wrap.classList.add('open');
  return wrap;
}

export function closeModal() {
  document.querySelector('#ss-modal-wrap')?.classList.remove('open');
}

export async function previewDriveFile(fileDoc) {
  const id = typeof fileDoc === 'string' ? fileDoc : fileDoc?.id;
  const entry = await getProtectedFileBlobUrl(id);
  const name = fileDoc?.name || entry.name || 'Document preview';
  const mime = entry.mimeType || fileDoc?.mimeType || '';
  let body;
  if (mime.startsWith('image/')) {
    body = `<img src="${esc(entry.url)}" alt="${esc(name)}" style="max-width:100%;max-height:70vh;display:block;margin:auto;border-radius:8px">`;
  } else if (mime === 'application/pdf') {
    body = `<iframe src="${esc(entry.url)}" title="${esc(name)}" style="width:100%;height:70vh;border:1px solid var(--line);border-radius:8px"></iframe>`;
  } else {
    body = `<p class="hint">Inline browser preview is supported for images and PDF files. Use Download to open <strong>${esc(name)}</strong>.</p>`;
  }
  const metaHtml = fileDoc?.folderPath ? `<p class="hint">Folder: <code>${esc(fileDoc.folderPath)}</code> · ${formatBytes(fileDoc.size || 0)}${fileDoc.storage === 'local-fallback' ? ' · <strong>Local fallback copy (not synced to Drive yet)</strong>' : ''}</p>` : '';
  openModal(name, `${metaHtml}${body}<div class="inline-form" style="margin-top:12px"><button class="btn primary" type="button" data-act="modal-dl" data-id="${esc(id)}">Download</button></div>`);
}

export function renderDropZone({ id = 'dz', inputName = 'file', label = 'Drop a file here or click to choose', accept = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png', required = false } = {}) {
  return `<div class="dropzone" data-dropzone="${esc(id)}" tabindex="0" role="button" aria-label="${esc(label)}"><input id="f-${esc(id)}" name="${esc(inputName)}" type="file" accept="${esc(accept)}" ${required ? 'required' : ''}><div class="dz-text"><strong>${esc(label)}</strong><div class="hint">Allowed: PDF, Word, Excel, PowerPoint, JPG, PNG · Max ${Math.min(S.school?.policies?.maxUploadMB || 4, 20)} MB</div><div class="dz-picked hint" data-dz-picked></div></div></div>`;
}

export function inlineFileChip(fileDoc) {
  if (!fileDoc?.id) return '';
  return `<span class="file-chip"><button type="button" class="btn" data-act="drive-preview" data-id="${esc(fileDoc.id)}">Preview ${esc(fileDoc.name || 'file')}</button> <button type="button" class="btn" data-act="drive-dl" data-id="${esc(fileDoc.id)}">Download</button></span>`;
}

// Global dropzone interaction listeners across all views
if (typeof document !== 'undefined') {
  const showPicked = (dz, files) => {
    const out = dz?.querySelector('[data-dz-picked]');
    if (!out) return;
    out.textContent = files?.[0] ? `Selected: ${files[0].name} (${formatBytes(files[0].size)})` : '';
  };
  document.addEventListener('dragover', e => {
    const dz = e.target.closest?.('[data-dropzone]');
    if (!dz) return;
    e.preventDefault();
    dz.classList.add('drag');
  });
  document.addEventListener('dragleave', e => {
    const dz = e.target.closest?.('[data-dropzone]');
    if (dz && !dz.contains(e.relatedTarget)) dz.classList.remove('drag');
  });
  document.addEventListener('drop', e => {
    const dz = e.target.closest?.('[data-dropzone]');
    if (!dz) return;
    e.preventDefault();
    dz.classList.remove('drag');
    const input = dz.querySelector('input[type=file]');
    if (!input || !e.dataTransfer?.files?.length) return;
    try {
      const dt = new DataTransfer();
      dt.items.add(e.dataTransfer.files[0]);
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } catch {
      toast('Dropped file could not be attached directly; click the box to pick it.', 'err');
    }
  });
  document.addEventListener('change', e => {
    if (e.target.matches?.('[data-dropzone] input[type=file]')) {
      showPicked(e.target.closest('[data-dropzone]'), e.target.files);
    }
  });
  document.addEventListener('keydown', e => {
    const dz = e.target.closest?.('[data-dropzone]');
    if (dz && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      dz.querySelector('input[type=file]')?.click();
    }
  });
}
