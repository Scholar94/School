import { S, esc, slug, docId, toast, field, statusPill, tableHTML, heading, download } from './state.js';
import { VIEWS, FORM, ACT, addNav, q, base, sid, guard, audit, sch, classList, subjList, allStudents } from './views.js';
import { allowed, refresh, applyBranding, memberForCan } from './main.js';
import { money, fmtDate } from './views2.js';
import { PACKAGES, featuresFor, renew } from '../core/subscription.js';
import { groupAvg, attendanceRate, collection, atRisk } from '../core/analytics.js';
import { gradeDistribution, termComparison } from '../core/reportcard.js';
import { toCSV } from '../core/csv.js';
import { toMinor } from '../core/money.js';
import { sha256 } from '../core/storage.js';
import { requestRestore, approveRestore, dryRun } from '../core/restore.js';
import { createReseller, recordSale, earnings } from '../core/platform.js';
import { transitionSchool, confirmDelete, registerSchool } from '../core/school.js';
import { can } from '../core/permissions.js';
import {
  driveGatewayUrl, formatBytes, abortUpload, uploadFileToDrive, connectSchoolDrive, getSchoolDriveConnectionStatus,
  downloadDriveFile, previewDriveFile, deleteDriveFile, updateFileMetadata,
  openModal, closeModal, renderDropZone, schoolQuotaBytes
} from './upload.js';

addNav('analytics', 'Analytics', 'reports.view');
addNav('documents', 'Documents', 'files.upload', 'documents');
addNav('search', 'Search', '*member*|platform.manage');
addNav('backups', 'Backups & data', 'school.manage|scores.reopen');
addNav('settings', 'Settings', 'school.manage');
addNav('resellers', 'Resellers', 'platform.manage');
addNav('announce', 'Announcements', 'platform.manage');
addNav('support', 'Support requests', 'platform.manage');
addNav('reseller', 'Reseller dashboard', 'reseller.view');
const uid = () => S.user.uid, rid = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16);

// Global Drive chip actions across all views (views2, views3, views4)
Object.assign(ACT, {
  async 'drive-preview'(el) {
    const f = window.__files?.[el.dataset.id] || { id: el.dataset.id };
    await previewDriveFile(f);
  },
  async 'drive-dl'(el) {
    await downloadDriveFile(el.dataset.id);
  },
  async 'modal-dl'(el) {
    await downloadDriveFile(el.dataset.id);
  }
});

// ===================== Analytics =====================
const bars = (data, { title, fmt = v => v, max } = {}) => { const m = max ?? Math.max(1, ...data.map(d => d.value)); return `<figure style="margin:0 0 18px"><figcaption><strong>${esc(title)}</strong></figcaption>${data.length ? `<svg role="img" aria-label="${esc(title)}" viewBox="0 0 520 ${data.length * 26 + 6}" width="100%" style="max-width:640px">${data.map((d, i) => `<text x="0" y="${i * 26 + 17}" font-size="12" fill="currentColor">${esc(String(d.label).slice(0, 18))}</text><rect x="130" y="${i * 26 + 5}" width="${Math.max(2, d.value / m * 300)}" height="16" rx="3" fill="#3269d8"/><text x="${136 + d.value / m * 300}" y="${i * 26 + 17}" font-size="12" fill="currentColor">${esc(String(fmt(d.value)))}</text>`).join('')}</svg>` : '<p class="hint">No data for the selected filters.</p>'}</figure>`; };
VIEWS.analytics = async () => {
  const [classes, subjects] = await Promise.all([classList(), subjList()]);
  return heading('Analytics', 'Charts use published (locked) results only. Use your browser’s Print to save a PDF.', '<button class="btn" data-act="print-analytics" type="button">Print / PDF</button> <button class="btn" data-act="export-analytics" type="button">Export CSV</button>')
    + `<div class="panel"><form data-form="analytics" class="inline-form" novalidate>${field('Class', 'classId', { options: [['', 'All classes'], ...classes.map(c => [c.id, c.name])], required: false })}${field('Subject', 'subjectId', { options: [['', 'All subjects'], ...subjects.map(s => [s.id, s.name])], required: false })}${field('Term', 'term', { options: [['', 'All terms'], 1, 2, 3], required: false })}${field('Session', 'session', { value: S.school.currentSession, required: false })}<button class="btn primary" type="submit">Apply filters</button></form></div><div id="charts"><div class="loading">Loading…</div></div>`;
};
FORM.analytics = async f => {
  const v = n => f.elements[n].value, [classes, subjects, stu, scores, att] = await Promise.all([classList(), subjList(), allStudents(), q('scores', { where: [['locked', '==', true]], limit: 3000 }), q('attendance', { where: [['date', '>=', new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)]], limit: 3000 })]);
  const cn = Object.fromEntries(classes.map(c => [c.id, c.name])), sn = Object.fromEntries(subjects.map(s => [s.id, s.name]));
  const sc = scores.filter(s => s.complete && (!v('classId') || s.classId === v('classId')) && (!v('subjectId') || s.subjectId === v('subjectId')) && (!v('term') || String(s.term) === v('term')) && (!v('session') || s.session === v('session')));
  const enrol = Object.entries(stu.reduce((m, s) => (m[s.classId] = (m[s.classId] || 0) + 1, m), {})).map(([k, n]) => ({ label: cn[k] || k, value: n }));
  const byClass = groupAvg(sc.map(s => ({ ...s, k: cn[s.classId] || s.classId })), 'k', 'percent').map(x => ({ label: x.key, value: x.average })), bySubject = groupAvg(sc.map(s => ({ ...s, k: sn[s.subjectId] || s.subjectId })), 'k', 'percent').map(x => ({ label: x.key, value: x.average })), byTerm = groupAvg(sc.map(s => ({ ...s, k: `${s.session} T${s.term}` })), 'k', 'percent').map(x => ({ label: x.key, value: x.average }));
  const byTeacher = groupAvg(sc.map(s => ({ ...s, k: (s.enteredBy || '').slice(0, 8) })), 'k', 'percent').map(x => ({ label: x.key, value: x.average }));
  const dist = Object.entries(gradeDistribution(sc.map(s => ({ subjects: [{ grade: s.grade }] })))).map(([k, n]) => ({ label: 'Grade ' + k, value: n }));
  const attByClass = Object.entries(att.filter(a => a.kind === 'student').reduce((m, a) => ((m[a.classId] ||= []).push(a), m), {})).map(([k, r]) => ({ label: cn[k] || k, value: attendanceRate(r) }));
  const perStudent = Object.entries(sc.reduce((m, s) => ((m[s.studentId] ||= []).push(s.percent), m), {})).map(([id, a]) => ({ student: { id }, average: a.reduce((x, y) => x + y, 0) / a.length })), risk = atRisk(perStudent, 40), nm = Object.fromEntries(stu.map(s => [s.id, `${s.firstName} ${s.lastName}`]));

  // Term-over-term delta if 2+ terms exist in filtered scores
  const termKeys = [...new Set(sc.map(s => `${s.session || ''}__${s.term || 1}`))].sort();
  let compHtml = '';
  if (termKeys.length >= 2) {
    const avgList = tk => {
      const m = new Map();
      sc.filter(s => `${s.session || ''}__${s.term || 1}` === tk).forEach(s => { const a = m.get(s.studentId) || []; a.push(s.percent); m.set(s.studentId, a); });
      return [...m.entries()].map(([id, arr]) => ({ student: { id }, average: arr.reduce((x, y) => x + y, 0) / arr.length }));
    };
    const deltas = termComparison(avgList(termKeys[termKeys.length - 2]), avgList(termKeys[termKeys.length - 1])).filter(d => d.change != null);
    if (deltas.length) {
      compHtml = `<div class="panel"><h2>Term progression (${esc(termKeys[termKeys.length - 2].replace('__', ' T'))} → ${esc(termKeys[termKeys.length - 1].replace('__', ' T'))})</h2>${tableHTML(['Student', 'Change (%)'], deltas.slice(0, 30).map(d => `<tr><td>${esc(nm[d.studentId] || d.studentId)}</td><td>${d.change > 0 ? '+' : ''}${d.change}%</td></tr>`))}</div>`;
    }
  }

  let fin = '', ex = '';
  if (allowed('finance.read')) { try { const [b, p] = await Promise.all([q('bills', { limit: 2000 }), q('payments', { limit: 5000 })]), c = collection(b, p); fin = bars([{ label: 'Billed', value: c.billedMinor }, { label: 'Collected', value: c.collectedMinor }, { label: 'Outstanding', value: c.outstandingMinor }], { title: `Fee collection (${c.rate ?? 0}% collected)`, fmt: money }); } catch { fin = ''; } }
  try { const res = await q('attemptResults', { limit: 2000 }); ex = bars(groupAvg(res.filter(r => r.finalScore != null).map(r => ({ k: r.examId.slice(0, 16), v: r.totalMarks ? r.finalScore / r.totalMarks * 100 : 0 })), 'k', 'v').map(x => ({ label: x.key, value: x.average })), { title: 'Examination performance (average %)', fmt: v => v.toFixed(1), max: 100 }); } catch { ex = ''; }
  window.__analytics = { byClass, bySubject, byTerm, enrol };
  document.querySelector('#charts').innerHTML = `<div class="two-col"><div class="panel" id="chart-enrol">${bars(enrol, { title: 'Enrolment by class' })}</div><div class="panel">${bars(byClass, { title: 'Class performance (average %)', fmt: v => v.toFixed(1), max: 100 })}</div><div class="panel">${bars(bySubject, { title: 'Subject performance (average %)', fmt: v => v.toFixed(1), max: 100 })}</div><div class="panel">${bars(dist, { title: 'Grade distribution' })}</div><div class="panel">${bars(attByClass, { title: 'Attendance rate, last 30 days (%)', fmt: v => v + '%', max: 100 })}</div><div class="panel">${bars(byTerm, { title: 'Progression: average by term (%)', fmt: v => v.toFixed(1), max: 100 })}</div><div class="panel">${bars(byTeacher, { title: 'Average by recording teacher (%)', fmt: v => v.toFixed(1), max: 100 })}</div><div class="panel">${fin || '<p class="hint">Fee analytics need finance access.</p>'}${ex}</div></div>${compHtml}<div class="panel"><h2>Students needing intervention (average below 40%)</h2>${tableHTML(['Student'], risk.map(i => `<tr><td>${esc(nm[i] || i)}</td></tr>`), 'No students are below the threshold for the selected filters.')}</div>`;
};
Object.assign(ACT, { 'print-analytics'() { document.querySelector('#printArea').innerHTML = `<article class="report-card"><h1>${esc(S.school.name)}: analytics</h1>${document.querySelector('#charts').innerHTML}</article>`; window.print(); }, 'export-analytics'() { const a = window.__analytics; if (!a) throw new Error('Apply the filters first.'); download('analytics.csv', toCSV([['metric', 'label', 'value'], ...['enrol', 'byClass', 'bySubject', 'byTerm'].flatMap(k => a[k].map(d => [k, d.label, d.value]))])); } });

// ===================== Documents (Centralized Google Drive Gateway) =====================
let lastFailedUpload = null;
VIEWS.documents = async () => {
  const admin = allowed('school.manage');
  const [classes, subjects, files] = await Promise.all([
    classList(),
    subjList(),
    admin ? q('files', { limit: 500 }) : q('files', { where: [['ownerUid', '==', uid()]], limit: 500 })
  ]);
  const used = files.reduce((a, f) => a + (f.size || 0), 0), quota = schoolQuotaBytes();
  window.__files = Object.fromEntries(files.map(f => [f.id, f]));
  window.__docMeta = { classes, subjects };
  const gwReady = !!driveGatewayUrl();
  return heading('Documents', 'Files are stored in the school’s Google Drive folder hierarchy by the ScholarSuite gateway. You never sign in to Google.')
    + (gwReady ? '' : '<div class="banner">The Drive gateway is not configured. The school owner must deploy the Apps Script (see docs) and set driveUploadUrl.</div>')
    + `<div class="panel"><p>Storage used: <strong id="k-storage">${formatBytes(used)}</strong> of ${(quota / 1048576).toFixed(0)} MB (plan limit; Drive and Apps Script have their own quotas).</p>
      <form data-form="upload" class="inline-form" novalidate>
        ${renderDropZone({ id: 'file', inputName: 'file', label: 'Drop a file here or click to choose document', required: true })}
        ${field('Title (optional)', 'title', { required: false })}
        ${field('Type', 'category', { options: ['lesson-note', 'homework', 'submission', 'question-image', 'exam-material', 'financial', 'result-doc', 'certificate', 'resource', 'admin', 'other'] })}
        ${field('Class', 'classId', { options: [['', 'All / none'], ...classes.map(c => [c.id, c.name])], required: false })}
        ${field('Subject', 'subjectId', { options: [['', 'None'], ...subjects.map(s => [s.id, s.name])], required: false })}
        <fieldset class="field"><legend>Visible to</legend><label><input type="checkbox" name="aud" value="all"> everyone</label> <label><input type="checkbox" name="aud" value="student"> students</label> <label><input type="checkbox" name="aud" value="parent"> parents</label></fieldset>
        <button class="btn primary" type="submit" ${gwReady ? '' : 'disabled'}>Upload</button>
        <button class="btn" data-act="upload-cancel" type="button">Cancel</button>
        ${lastFailedUpload ? '<button class="btn" data-act="upload-retry" type="button">Retry last failed upload</button>' : ''}
      </form>
      <progress id="up-progress" max="100" value="0" hidden aria-label="Upload progress"></progress>
      <div id="up-out" role="status"></div>
    </div>`
    + `<div class="panel"><div class="inline-form"><div class="field"><label for="f-fsearch">Search documents</label><input id="f-fsearch" data-fsearch placeholder="Filename, title or folder path"></div></div><div id="file-table">${fileTable(files)}</div></div>`;
};
const fileTable = files => tableHTML(
  ['Name', 'Type', 'Folder / Store', 'Size', 'Uploaded', ''],
  files.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map(f => {
    const canManage = f.ownerUid === uid() || allowed('school.manage');
    const storeTag = f.storage === 'local-fallback' ? ' <span class="badge-pill">local-fallback</span>' : '';
    return `<tr><td>${esc(f.title || f.name)}${f.title && f.title !== f.name ? `<div class="hint">${esc(f.name)}</div>` : ''}</td><td>${esc(f.category)}</td><td><span class="hint">${esc(f.folderPath || '–')}</span>${storeTag}</td><td>${Math.max(1, Math.round((f.size || 0) / 1024))} KB</td><td>${esc(fmtDate(f.createdAt))}</td><td><button class="btn" data-act="drive-preview" data-id="${esc(f.id)}" type="button">Preview</button> <button class="btn" data-act="file-open" data-id="${esc(f.id)}" type="button">Download</button>${canManage ? ` <button class="btn" data-act="file-edit" data-id="${esc(f.id)}" type="button">Edit</button> <button class="btn" data-act="file-del" data-id="${esc(f.id)}" type="button">Delete</button>` : ''}</td></tr>`;
  }),
  'No documents yet.'
);
document.addEventListener('input', e => {
  if (e.target.matches('[data-fsearch]')) {
    const term = e.target.value.toLowerCase();
    document.querySelector('#file-table').innerHTML = fileTable(Object.values(window.__files || {}).filter(f => `${f.name} ${f.title || ''} ${f.folderPath || ''}`.toLowerCase().includes(term)));
  }
});
FORM.upload = async f => {
  guard();
  const file = f.elements.file?.files?.[0];
  if (!file) throw new Error('Choose a file.');
  const meta = {
    title: f.elements.title?.value.trim() || file.name,
    category: f.elements.category.value,
    module: 'documents',
    classId: f.elements.classId.value,
    subjectId: f.elements.subjectId.value,
    audience: [...f.querySelectorAll('[name=aud]:checked')].map(x => x.value)
  };
  const bar = document.querySelector('#up-progress'), out = document.querySelector('#up-out');
  bar.hidden = false; bar.value = 0; out.textContent = 'Uploading…';
  try {
    const up = await uploadFileToDrive(file, meta, { onProgress: p => { bar.value = p; }, dedupe: 'error' });
    lastFailedUpload = null;
    toast(up.storage === 'local-fallback'
      ? 'Drive quota/rate limit hit: saved as local fallback on this browser.'
      : 'Uploaded and verified by the gateway.');
    refresh();
  } catch (er) {
    lastFailedUpload = { file, meta };
    if (out) out.innerHTML = `<div class="err" role="alert">${esc(er.message)} <button class="btn" data-act="upload-retry" type="button">Retry</button></div>`;
    throw er;
  } finally {
    bar.hidden = true;
  }
};
FORM['file-edit'] = async f => {
  guard();
  const id = f.elements.id.value;
  await updateFileMetadata(id, {
    title: f.elements.title.value.trim(),
    category: f.elements.category.value,
    classId: f.elements.classId.value,
    subjectId: f.elements.subjectId.value,
    audience: [...f.querySelectorAll('[name=aud]:checked')].map(x => x.value)
  });
  closeModal();
  toast('Document metadata updated.');
  refresh();
};
Object.assign(ACT, {
  'upload-cancel'() { abortUpload(); },
  async 'upload-retry'() {
    if (!lastFailedUpload) throw new Error('No failed upload to retry.');
    const bar = document.querySelector('#up-progress'), out = document.querySelector('#up-out');
    if (bar) { bar.hidden = false; bar.value = 0; }
    if (out) out.textContent = 'Retrying upload…';
    try {
      const up = await uploadFileToDrive(lastFailedUpload.file, lastFailedUpload.meta, { onProgress: p => { if (bar) bar.value = p; }, dedupe: 'error' });
      lastFailedUpload = null;
      toast(up.storage === 'local-fallback' ? 'Saved locally as fallback.' : 'Uploaded and verified by the gateway.');
      refresh();
    } finally {
      if (bar) bar.hidden = true;
    }
  },
  async 'file-open'(el) {
    const fl = window.__files[el.dataset.id];
    await downloadDriveFile(fl || el.dataset.id);
  },
  'file-edit'(el) {
    const fl = window.__files[el.dataset.id]; if (!fl) return;
    const { classes = [], subjects = [] } = window.__docMeta || {};
    const aud = new Set(fl.audience || []);
    openModal('Edit document metadata', `<form data-form="file-edit" novalidate>
      <input type="hidden" name="id" value="${esc(fl.id)}">
      ${field('Title', 'title', { value: fl.title || fl.name })}
      ${field('Type', 'category', { options: ['lesson-note', 'homework', 'submission', 'question-image', 'exam-material', 'financial', 'result-doc', 'certificate', 'resource', 'admin', 'other'], value: fl.category })}
      ${field('Class', 'classId', { options: [['', 'All / none'], ...classes.map(c => [c.id, c.name])], value: fl.classId || '', required: false })}
      ${field('Subject', 'subjectId', { options: [['', 'None'], ...subjects.map(s => [s.id, s.name])], value: fl.subjectId || '', required: false })}
      <fieldset class="field"><legend>Visible to</legend>
        <label><input type="checkbox" name="aud" value="all" ${aud.has('all') ? 'checked' : ''}> everyone</label>
        <label><input type="checkbox" name="aud" value="student" ${aud.has('student') ? 'checked' : ''}> students</label>
        <label><input type="checkbox" name="aud" value="parent" ${aud.has('parent') ? 'checked' : ''}> parents</label>
      </fieldset>
      <button class="btn primary" type="submit">Save changes</button>
    </form>`);
  },
  async 'file-del'(el) {
    if (!confirm('Delete this document? This cannot be undone.')) return;
    const fl = window.__files[el.dataset.id];
    await deleteDriveFile(fl || el.dataset.id);
    toast('Document deleted.');
    refresh();
  },
});

// ===================== Backups, restore, audit logs, data export =====================
const BACKUP = ['classes', 'subjects', 'sessions', 'departments', 'timetable', 'events', 'feeStructures', 'students', 'members', 'scores', 'remarks', 'attendance', 'bills', 'payments', 'expenses', 'books', 'copies', 'loans', 'lessonNotes', 'homework', 'notifications'];
const RESTORABLE = ['classes', 'subjects', 'sessions', 'departments', 'timetable', 'events', 'feeStructures', 'students', 'books', 'copies'];
const canonical = c => JSON.stringify(Object.fromEntries(Object.keys(c).sort().map(k => [k, c[k]])));
VIEWS.backups = async () => {
  const [jobs, srvBackups, auditLogs] = await Promise.all([
    q('restoreJobs'),
    q('backups', { limit: 50 }).catch(() => []),
    q('auditLogs', { limit: 150 }).catch(() => [])
  ]);
  window.__jobs = Object.fromEntries(jobs.map(j => [j.id, j]));
  window.__audit = auditLogs;
  return heading('Backups & data', 'Download a school backup, restore with two-person approval, inspect server backup snapshots and audit logs, and export a student’s data.')
    + `<div class="panel"><h2>Backup</h2><p>Exports up to 5,000 records per collection to a file you keep safely. Scheduled automatic backups use the Apps Script scheduler (see docs).</p><button class="btn primary" data-act="backup-export" type="button">Download backup</button></div>`
    + `<div class="panel"><h2>Scheduled server backups</h2>${tableHTML(['Date / ID', 'Status', 'Records', 'Checksum'], srvBackups.map(b => `<tr><td>${esc(b.exportedAt || b.id)}</td><td>${statusPill(b.status || 'completed')}</td><td>${esc(JSON.stringify(b.counts || {}))}</td><td><code>${esc((b.checksum || '').slice(0, 12))}</code></td></tr>`), 'No scheduled server backups recorded yet.')}</div>`
    + `<div class="panel"><h2>Restore (safe merge)</h2><p>Restores add missing records only. Existing records are never overwritten. A second administrator must approve. Restorable here: ${RESTORABLE.join(', ')}. Scores, payments, remarks and attendance keep their audit integrity and are restored by the server-side tool only.</p><input type="file" accept=".json" data-restore aria-label="Backup file"><div id="restore-preview"></div></div>`
    + `<div class="panel"><h2>Restore requests</h2>${tableHTML(['Requested', 'By', 'Status', ''], jobs.map(j => `<tr><td>${esc(fmtDate(j.at))}</td><td>${esc(j.requestedBy === uid() ? 'you' : j.requestedBy)}</td><td>${statusPill(j.status)}</td><td>${j.status === 'pending-approval' && j.requestedBy !== uid() ? `<label class="btn">Approve with backup file <input type="file" accept=".json" data-approve="${esc(j.id)}" hidden></label>` : ''}</td></tr>`), 'No restore requests.')}<div id="approve-out"></div></div>`
    + `<div class="panel"><h2>Data subject export</h2><form data-form="subject-export" class="inline-form" novalidate>${field('Student admission no.', 'adm')}<button class="btn" type="submit">Export student data</button></form><p class="hint">Provides a person’s records for access requests (NDPA / GDPR). Erasure is an administrative process: see the privacy guide.</p></div>`
    + `<div class="panel"><h2>School audit log (${auditLogs.length})</h2><div class="inline-form"><div class="field"><label for="f-auditfilter">Filter audit events</label><input id="f-auditfilter" data-auditfilter placeholder="Action, target, or user UID"></div></div><div id="audit-table">${auditTable(auditLogs)}</div></div>`;
};
const auditTable = logs => tableHTML(['When', 'Action', 'Target', 'By'], logs.sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 80).map(l => `<tr><td>${esc(fmtDate(l.at))}</td><td><code>${esc(l.action)}</code></td><td>${esc(l.target)}</td><td>${esc((l.by || '').slice(0, 12))}</td></tr>`), 'No audit events recorded yet.');
document.addEventListener('input', e => {
  if (!e.target.matches('[data-auditfilter]')) return;
  const term = e.target.value.toLowerCase();
  const el = document.querySelector('#audit-table');
  if (el) el.innerHTML = auditTable((window.__audit || []).filter(l => `${l.action} ${l.target} ${l.by}`.toLowerCase().includes(term)));
});
ACT['backup-export'] = async () => {
  const cols = {}; for (const c of BACKUP) { try { cols[c] = await q(c, { limit: 5000 }); } catch { cols[c] = []; } }
  const checksum = await sha256(new TextEncoder().encode(canonical(cols))), body = { app: 'ScholarSuite', version: 1, tenantId: sid(), exportedAt: new Date().toISOString(), checksum, counts: Object.fromEntries(Object.entries(cols).map(([k, v]) => [k, v.length])), collections: cols };
  download(`backup-${sid()}-${body.exportedAt.slice(0, 10)}.json`, JSON.stringify(body), 'application/json'); await audit('backup.export', sid(), { checksum }); toast('Backup downloaded. Keep it somewhere safe.');
};
async function readBackup(file) { const b = JSON.parse(await file.text()); if (b.app !== 'ScholarSuite' || !b.collections) throw new Error('This is not a ScholarSuite backup.'); if (b.tenantId !== sid()) throw new Error('This backup belongs to another school.'); const sum = await sha256(new TextEncoder().encode(canonical(b.collections))); if (sum !== b.checksum) throw new Error('Backup verification failed: the file was changed or is damaged.'); return b; }
async function plan(b) { const out = {}; for (const c of RESTORABLE) { const cur = await q(c, { limit: 5000 }), d = dryRun({ docs: b.collections[c] || [] }, cur), have = new Set(cur.map(x => x.id)); out[c] = { ...d, missing: (b.collections[c] || []).filter(x => !have.has(x.id)) }; } return out; }
document.addEventListener('change', async e => {
  if (e.target.matches('[data-restore]')) { const out = document.querySelector('#restore-preview'); try { const b = await readBackup(e.target.files[0]), p = await plan(b); window.__restoreFile = b; out.innerHTML = `<div class="okmsg" role="status">Backup verified (${esc(b.exportedAt)}).</div>${tableHTML(['Collection', 'Would create', 'Already exist (kept)', 'Deletes'], Object.entries(p).map(([k, v]) => `<tr><td>${k}</td><td>${v.wouldCreate}</td><td>${v.wouldOverwrite}</td><td>${v.deletes}</td></tr>`))}<button class="btn primary" data-act="restore-request" type="button">Request restore (needs second administrator)</button>`; } catch (er) { out.innerHTML = `<div class="err" role="alert">${esc(er.message)}</div>`; } }
  if (e.target.matches('[data-approve]')) { const job = window.__jobs[e.target.dataset.approve], out = document.querySelector('#approve-out'); try { guard(); const b = await readBackup(e.target.files[0]); if (b.checksum !== job.checksum) throw new Error('This file is not the backup that was requested.'); const approved = approveRestore(job, { ...memberForCan(), uid: uid() }, can), p = await plan(b); await S.api.update(`${base('restoreJobs')}/${job.id}`, { status: 'approved', approvedBy: uid() }); let n = 0; for (const [c, v] of Object.entries(p)) for (let i = 0; i < v.missing.length; i += 400) { const part = v.missing.slice(i, i + 400); await S.api.commit(part.map(d => { const { id, ...rest } = d; return S.api.write(`${base(c)}/${id}`, { ...rest, tenantId: sid() }, { mustNotExist: true }); })); n += part.length; } await S.api.update(`${base('restoreJobs')}/${job.id}`, { status: 'applied', approvedBy: approved.approvedBy }); await audit('restore.apply', job.id, { created: n }); toast(`Restore applied: ${n} missing record(s) added, nothing overwritten.`); refresh(); } catch (er) { out.innerHTML = `<div class="err" role="alert">${esc(er.message)}</div>`; } }
});
ACT['restore-request'] = async () => { guard(); const b = window.__restoreFile, job = requestRestore({ id: b.checksum.slice(0, 12), tenantId: b.tenantId }, { id: sid() }, { ...memberForCan(), uid: uid() }, can); await S.api.create(`${base('restoreJobs')}/${rid()}`, { tenantId: sid(), status: job.status, requestedBy: uid(), checksum: b.checksum, mode: 'merge' }, { serverTime: ['at'] }); await audit('restore.request', b.checksum.slice(0, 12)); toast('Restore requested. A different administrator must approve it.'); refresh(); };
FORM['subject-export'] = async f => {
  const id = docId(f.elements.adm.value.trim()), st = await S.api.get(`${sch()}/students/${id}`); if (!st) throw new Error('No student has that admission number.');
  const get = c => q(c, { where: [['studentId', '==', id]] }).catch(() => []), [scores, attendance, bills, payments, remarks] = await Promise.all(['scores', 'attendance', 'bills', 'payments', 'remarks'].map(get));
  download(`student-${id}-data.json`, JSON.stringify({ exportedAt: new Date().toISOString(), student: st, scores, attendance, bills, payments, remarks }, null, 1), 'application/json'); await audit('data.subject-export', id); toast('Student data exported.');
};

// ===================== Settings & support =====================
VIEWS.settings = async () => {
  const s = S.school, b = s.branding || {}, p = s.policies || {}, gwReady = !!driveGatewayUrl();
  let driveStatus = { connected: false };
  // Settings must remain usable even when the optional school-Drive connector is slow or offline.
  // A bounded status check prevents a third-party gateway from blocking the entire settings view.
  try {
    driveStatus = await Promise.race([
      getSchoolDriveConnectionStatus(),
      new Promise(resolve => setTimeout(() => resolve({ connected: false, error: 'Drive status check timed out. You can retry by refreshing Settings.' }), 1500))
    ]);
  } catch (e) { driveStatus = { connected: false, error: e.message }; }
  const logoPrev = s.logoFileId
    ? `<img class="preview-thumb" data-drive-img="${esc(s.logoFileId)}" alt="School logo" hidden>`
    : (s.logoUrl && /^https:\/\//.test(s.logoUrl) ? `<img class="preview-thumb" src="${esc(s.logoUrl)}" alt="School logo">` : '');
  return heading('Settings', 'Branding, language, regional formats, storage and school policies')
    + `<form data-form="settings" novalidate><div class="panel"><h2>Google Drive storage</h2><p>Central ScholarSuite Drive remains available. You can connect this school’s own Google Drive separately. Existing files will stay where they are.</p><p><strong>School Drive connection:</strong> ${driveStatus.connected ? 'Connected' : 'Not connected'}${driveStatus.email ? ' (' + esc(driveStatus.email) + ')' : ''}</p><p class="hint">${esc(driveStatus.error || 'Connecting a Drive does not move existing files.')}</p><button class="btn" type="button" data-act="school-drive-connect">${driveStatus.connected ? 'Reconnect school Google Drive' : 'Connect school Google Drive'}</button><div class="field"><label for="f-storageProvider">Default storage for new uploads</label><select id="f-storageProvider" name="storageProvider"><option value="central-google-drive" ${(s.storage?.provider || 'central-google-drive') === 'central-google-drive' ? 'selected' : ''}>Central ScholarSuite Drive</option><option value="school-google-drive" ${s.storage?.provider === 'school-google-drive' ? 'selected' : ''} ${driveStatus.connected ? '' : 'disabled'}>This school’s Google Drive ${driveStatus.connected ? '' : '(connect first)'}</option></select></div><p class="hint">The school’s Drive option becomes selectable only after a successful connection. New uploads use the selected location; old files continue using their original location.</p></div>`
    + `<div class="panel"><h2>Branding</h2><div class="inline-form">${field('Brand colour', 'primary', { type: 'color', value: b.primary || '#102a56' })}${field('Secondary colour', 'secondary', { type: 'color', value: b.secondary || '#173b73', required: false })}${field('Motto', 'motto', { value: s.motto || '', required: false })}${field('Address', 'address', { value: s.address || '', required: false })}${field('Phone / email', 'contact', { value: s.contact || '', required: false })}${field('Website', 'website', { value: s.website || '', required: false })}${field('Logo URL (https)', 'logoUrl', { value: s.logoUrl || '', required: false })}<div class="field"><label for="f-logoFile">Or upload school logo (Drive)</label><input id="f-logoFile" name="logoFile" type="file" accept=".jpg,.jpeg,.png" ${gwReady ? '' : 'disabled'}>${logoPrev}</div></div></div>
    <div class="panel"><h2>Language &amp; region</h2><div class="inline-form">${field('Language / format', 'locale', { options: [['en-NG', 'English (Nigeria)'], ['en-GB', 'English (UK)'], ['en-US', 'English (US)']], value: s.locale || 'en-NG' })}${field('Date format', 'dateFormat', { options: [['medium', 'Medium (12 Dec 2026)'], ['short', 'Short (12/12/2026)'], ['long', 'Long (12 December 2026)']], value: p.dateFormat || 'medium', required: false })}${field('Time zone', 'timezone', { value: s.timezone || 'Africa/Lagos', hint: 'IANA name, e.g. Europe/London' })}</div><p class="hint">Currency (${esc(s.currency)}) is fixed after registration so existing amounts stay correct.</p></div>
    <div class="panel"><h2>Policies</h2><div class="inline-form">${field('Late after (HH:MM)', 'lateAfter', { value: p.lateAfter || '08:15', attrs: 'pattern="\\d{2}:\\d{2}"' })}${field('Loan days', 'loanDays', { type: 'number', value: p.loanDays ?? 14, attrs: 'min="1"' })}${field('Max loans per borrower', 'maxLoans', { type: 'number', value: p.maxLoans ?? 3, attrs: 'min="1"' })}${field('Library fine per day', 'fine', { value: ((p.finePerDayMinor ?? 5000) / 100).toFixed(2) })}${field('Max upload (MB, up to 20)', 'maxUploadMB', { type: 'number', value: p.maxUploadMB ?? 4, attrs: 'min="1" max="20"' })}${field('Retain deleted records (days)', 'retentionDays', { type: 'number', value: p.retentionDays ?? 365, attrs: 'min="30"' })}</div>${field('Report-comment templates (one per line)', 'templates', { type: 'textarea', value: (s.remarkTemplates || []).join('\\n'), required: false })}</div><button class="btn primary" type="submit">Save settings</button></form>`
    + `<div class="panel"><h2>Contact platform support</h2><form data-form="support-add" class="inline-form" novalidate>${field('Subject', 'subject')}${field('Message', 'message')}<button class="btn" type="submit">Send request</button></form></div>`;
};
ACT['school-drive-connect'] = async () => { await connectSchoolDrive(); toast('School Google Drive connected. Refresh Settings to confirm the connection.'); refresh(); };
FORM.settings = async f => {
  guard(); const v = n => f.elements[n].value.trim(); if (v('logoUrl') && !/^https:\/\//.test(v('logoUrl'))) throw new Error('The logo URL must start with https://'); if (v('website') && !/^https?:\/\//.test(v('website'))) throw new Error('The website must start with http:// or https://');
  try { new Intl.DateTimeFormat('en', { timeZone: v('timezone') }); } catch { throw new Error('That time zone name is not valid.'); }
  let logoFileId = S.school.logoFileId || '';
  const logoFile = f.elements.logoFile?.files?.[0];
  if (logoFile) {
    const up = await uploadFileToDrive(logoFile, { category: 'school-logo', module: 'settings', audience: ['all'] }, { dedupe: 'reuse' });
    logoFileId = up.id;
  }
  const patch = {
    branding: { ...(S.school.branding || {}), primary: v('primary'), secondary: v('secondary') || '#173b73' },
    storage: { ...(S.school.storage || {}), provider: f.elements.storageProvider?.value === 'school-google-drive' ? 'school-google-drive' : 'central-google-drive' },
    motto: v('motto'),
    address: v('address'),
    contact: v('contact'),
    website: v('website'),
    logoUrl: v('logoUrl'),
    logoFileId,
    locale: v('locale'),
    timezone: v('timezone'),
    remarkTemplates: v('templates').split('\n').map(x => x.trim()).filter(Boolean),
    policies: { ...(S.school.policies || {}), dateFormat: f.elements.dateFormat?.value || 'medium', lateAfter: v('lateAfter'), loanDays: Number(v('loanDays')), maxLoans: Number(v('maxLoans')), finePerDayMinor: toMinor(v('fine'), S.school.currency), maxUploadMB: Math.min(20, Number(v('maxUploadMB'))), retentionDays: Number(v('retentionDays')) }
  };
  await S.api.update(sch(), patch); Object.assign(S.school, patch); applyBranding(); await audit('settings.update', sid()); toast('Settings saved.'); refresh();
};
FORM['support-add'] = async f => { await S.api.create(`supportRequests/${rid()}`, { by: uid(), email: S.user.email, schoolId: sid(), schoolName: S.school.name, subject: f.elements.subject.value.trim(), message: f.elements.message.value.trim(), status: 'open' }, { serverTime: ['at'] }); toast('Support request sent.'); f.reset(); };

// ===================== Global search =====================
VIEWS.search = async () => heading('Search', 'Searches the records you are allowed to see') + `<div class="panel"><form data-form="search" class="inline-form" novalidate>${field('Search', 'term', { attrs: 'autocomplete="off"' })}<button class="btn primary" type="submit">Search</button></form><div id="search-out"></div></div>`;
FORM.search = async f => {
  const t = f.elements.term.value.trim().toLowerCase(); if (t.length < 2) throw new Error('Type at least 2 characters.'); const hits = [];
  const tryq = async (fn) => { try { return await fn(); } catch { return []; } };
  if (S.isOwner) { (await q0('schools')).filter(s => `${s.name} ${s.id}`.toLowerCase().includes(t)).forEach(s => hits.push(['School', s.name, s.status, '#/schools'])); (await q0('resellers')).filter(r => `${r.businessName} ${r.email} ${r.referralCode}`.toLowerCase().includes(t)).forEach(r => hits.push(['Reseller', r.businessName, r.status, '#/resellers'])); }
  else {
    const [stu, cls, sub, mem, files, exams, pays] = await Promise.all([tryq(() => allStudents()), tryq(classList), tryq(subjList), allowed('users.manage') ? tryq(() => q('members', { limit: 300 })) : [], allowed('files.upload') ? tryq(() => allowed('school.manage') ? q('files', { limit: 300 }) : q('files', { where: [['ownerUid', '==', uid()]] })) : [], allowed('cbt.manage') ? tryq(() => q('exams', { limit: 200 })) : [], allowed('finance.read') ? tryq(() => q('payments', { where: [['ref', '>=', f.elements.term.value.trim()], ['ref', '<=', f.elements.term.value.trim() + '\uf8ff']], limit: 50 })) : []]);
    const has = (...a) => a.join(' ').toLowerCase().includes(t);
    stu.filter(s => has(s.firstName, s.lastName, s.admissionNo)).forEach(s => hits.push(['Student', `${s.firstName} ${s.lastName}`, s.admissionNo, '#/students'])); cls.filter(c => has(c.name)).forEach(c => hits.push(['Class', c.name, c.id, '#/setup'])); sub.filter(c => has(c.name)).forEach(c => hits.push(['Subject', c.name, c.id, '#/setup']));
    mem.filter(m => has(m.email, m.role) && !['student'].includes(m.role)).forEach(m => hits.push([m.role === 'parent' ? 'Parent' : 'Staff', m.email, m.role, '#/people'])); files.filter(x => has(x.name, x.title || '')).forEach(x => hits.push(['Document', x.title || x.name, x.category, '#/documents'])); exams.filter(x => has(x.title)).forEach(x => hits.push(['Examination', x.title, x.classId, '#/cbt'])); pays.forEach(p => hits.push(['Payment', p.ref, p.receiptNo, '#/finance']));
  }
  window.__hits = hits; window.__hpage = 1; renderHits();
};
const q0 = c => S.api.query('', c, { limit: 300 });
function renderHits() { const hits = window.__hits, per = 10, pages = Math.max(1, Math.ceil(hits.length / per)), p = Math.min(window.__hpage, pages), out = document.querySelector('#search-out'); out.innerHTML = `<p id="hit-count">${hits.length} result(s)</p>${tableHTML(['Type', 'Name', 'Detail', ''], hits.slice((p - 1) * per, p * per).map(h => `<tr><td>${esc(h[0])}</td><td>${esc(h[1])}</td><td>${esc(h[2])}</td><td><a href="${esc(h[3])}">Open</a></td></tr>`), 'Nothing found.')}${pages > 1 ? `<div class="inline-form"><button class="btn" data-act="hit-prev" type="button" ${p === 1 ? 'disabled' : ''}>Previous</button><span>Page ${p} of ${pages}</span><button class="btn" data-act="hit-next" type="button" ${p === pages ? 'disabled' : ''}>Next</button></div>` : ''}`; }
Object.assign(ACT, { 'hit-prev'() { window.__hpage--; renderHits(); }, 'hit-next'() { window.__hpage++; renderHits(); } });

// ===================== Platform owner: schools, plans, resellers, announcements, support =====================
VIEWS.schools = async () => {
  const [list, resellers, pAudit, pConfig] = await Promise.all([
    q0('schools'),
    q0('resellers'),
    q0('platformAudit').catch(() => []),
    S.api.get('platform/config').catch(() => null)
  ]);
  list.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  window.__schools = Object.fromEntries(list.map(s => [s.id, s])); window.__resellers = resellers;
  const activeCount = list.filter(s => s.status === 'active').length;
  const pendingCount = list.filter(s => s.status === 'pending').length;
  const suspendedCount = list.filter(s => s.status === 'suspended').length;
  const act = s => ({ pending: ['active'], active: ['suspended'], suspended: ['active'] }[s.status] || []).map(to => `<button class="btn ${to === 'active' ? 'primary' : ''}" data-act="school-${to}" data-id="${esc(s.id)}" type="button">${to === 'active' ? (s.status === 'pending' ? 'Approve' : 'Reactivate') : 'Suspend'}</button>`).join(' ') + (['pending', 'suspended'].includes(s.status) ? ` <button class="btn" data-act="school-delete" data-id="${esc(s.id)}" type="button">Delete</button>` : '') + (s.status !== 'deleted' ? ` <button class="btn" data-act="school-plan" data-id="${esc(s.id)}" type="button">Plan</button>` : '');
  return heading('Schools', 'Approve, suspend, reactivate, register directly, set plans and monitor platform operations')
    + `<div class="stats-grid"><div class="stat-card"><div class="stat-label">Total schools</div><div class="stat-value">${list.length}</div></div><div class="stat-card"><div class="stat-label">Active</div><div class="stat-value">${activeCount}</div></div><div class="stat-card"><div class="stat-label">Pending approval</div><div class="stat-value">${pendingCount}</div></div><div class="stat-card"><div class="stat-label">Resellers</div><div class="stat-value">${resellers.length}</div><div class="stat-foot">Suspended: ${suspendedCount}</div></div></div>`
    + `<div class="panel"><div class="inline-form"><div class="field"><label for="f-pkg">Package for approvals</label><select id="f-pkg">${Object.keys(PACKAGES).map(p => `<option ${p === 'standard' ? 'selected' : ''}>${p}</option>`).join('')}</select></div></div>${tableHTML(['School', 'ID', 'Country', 'Status', 'Plan', 'Expires', 'Reseller', ''], list.map(s => `<tr><td>${esc(s.name)}</td><td>${esc(s.id)}</td><td>${esc(s.country)}</td><td>${statusPill(s.status)}</td><td>${esc(s.subscription?.package || '–')}</td><td>${s.subscription ? esc(new Date(s.subscription.expiresAt).toISOString().slice(0, 10)) : '–'}</td><td>${esc(s.resellerId ? (resellers.find(r => r.id === s.resellerId)?.businessName || s.resellerId) : s.referralCode ? 'ref ' + s.referralCode : '–')}</td><td>${act(s)}</td></tr>`), 'No schools registered yet.')}<div id="plan-editor"></div></div>`
    + `<div class="two-col"><div class="panel"><h2>Register school directly (Owner)</h2><form data-form="owner-school-add" class="inline-form" novalidate>${field('School name', 'ownName')}${field('Type', 'ownType', { options: ['primary', 'secondary', 'combined', 'nursery', 'tertiary'] })}${field('Country', 'ownCountry', { value: 'NG' })}${field('Currency', 'ownCurrency', { options: ['NGN', 'GBP', 'USD', 'GHS', 'KES', 'ZAR'] })}${field('Time zone', 'ownTimezone', { value: 'Africa/Lagos' })}${field('Administrator email', 'ownAdminEmail', { type: 'email' })}${field('Package', 'ownPackage', { options: Object.keys(PACKAGES), value: 'standard' })}<button class="btn primary" type="submit">Create active school</button></form></div>`
    + `<div class="panel"><h2>Platform configuration</h2><form data-form="platform-config" class="inline-form" novalidate>${field('Default package', 'defaultPackage', { options: Object.keys(PACKAGES), value: pConfig?.defaultPackage || 'standard' })}${field('Default trial days', 'trialDays', { type: 'number', value: pConfig?.trialDays ?? 30, attrs: 'min="1"' })}${field('Support email', 'supportEmail', { type: 'email', value: pConfig?.supportEmail || S.user.email, required: false })}<button class="btn primary" type="submit">Save platform settings</button></form></div></div>`
    + `<div class="panel"><h2>Platform audit trail (${pAudit.length})</h2>${tableHTML(['When', 'Action', 'Target', 'By'], pAudit.sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 60).map(a => `<tr><td>${esc(fmtDate(a.at))}</td><td><code>${esc(a.action)}</code></td><td>${esc(a.target)}</td><td>${esc((a.by || '').slice(0, 12))}</td></tr>`), 'No platform audit entries yet.')}</div>`;
};
FORM['owner-school-add'] = async f => {
  const v = n => f.elements[n].value.trim();
  const sc = registerSchool({ name: v('ownName'), type: v('ownType'), country: v('ownCountry'), currency: v('ownCurrency'), timezone: v('ownTimezone'), adminEmail: v('ownAdminEmail') }, new Set(Object.keys(window.__schools || {})));
  const pkg = v('ownPackage') || 'standard';
  const { id, createdAt, ...rest } = sc;
  const inviteCode = rid().toUpperCase();
  const adminEmail = sc.adminEmail.toLowerCase();
  const sub = { package: pkg, status: 'active', expiresAt: Date.now() + 365 * 864e5, graceDays: 7, features: featuresFor({ package: pkg }) };
  await S.api.commit([
    S.api.write(`schools/${id}`, { ...rest, adminEmail, tenantId: id, ownerUid: uid(), status: 'active', subscription: sub, currentSession: '', currentTerm: 1 }, { mustNotExist: true, serverTime: ['createdAt'] }),
    S.api.write(`schools/${id}/invites/${inviteCode}`, { tenantId: id, email: adminEmail, role: 'schoolAdmin', classIds: [], studentIds: [], used: false, ownerIssued: true, createdBy: uid() }, { mustNotExist: true, serverTime: ['createdAt'] }),
    S.api.write(`platformAudit/${rid()}`, { at: Date.now(), by: uid(), role: 'platformOwner', action: 'school.create-direct', target: id, detail: { adminEmail, inviteCode } })
  ]);
  toast(`School "${sc.name}" created. School ID: ${id}. Admin invitation code: ${inviteCode}. Send both to ${adminEmail}; the admin can join after signing up and verifying that email.`);
  refresh();
};
FORM['platform-config'] = async f => {
  await S.api.set('platform/config', {
    defaultPackage: f.elements.defaultPackage.value,
    trialDays: Number(f.elements.trialDays.value || 30),
    supportEmail: f.elements.supportEmail.value.trim(),
    updatedBy: uid()
  }, { serverTime: ['updatedAt'] });
  await S.api.create(`platformAudit/${rid()}`, { at: Date.now(), by: uid(), role: 'platformOwner', action: 'platform.config', target: 'platform/config' });
  toast('Platform configuration saved.');
};
Object.assign(ACT, {
  'school-plan'(el) {
    const s = window.__schools[el.dataset.id], sub = s.subscription || { package: 'standard', status: 'trial', expiresAt: Date.now() + 30 * 864e5, graceDays: 7 };
    document.querySelector('#plan-editor').innerHTML = `<h3>Plan: ${esc(s.name)}</h3><form data-form="plan" novalidate><input type="hidden" name="id" value="${esc(s.id)}"><div class="inline-form">${field('Package', 'package', { options: Object.keys(PACKAGES), value: sub.package })}${field('Status', 'status', { options: ['trial', 'active'], value: sub.status })}${field('Expires', 'expires', { type: 'date', value: new Date(sub.expiresAt).toISOString().slice(0, 10) })}${field('Grace days', 'grace', { type: 'number', value: sub.graceDays ?? 7, attrs: 'min="0"' })}${field('Add days (renewal)', 'renew', { type: 'number', value: 0, attrs: 'min="0"', required: false })}</div><div class="inline-form">${field('Custom features (comma-separated, blank = package default)', 'features', { value: sub.custom?.features?.join(', ') || '', required: false })}${field('Max students', 'lstudents', { type: 'number', value: sub.custom?.limits?.students ?? '', required: false })}${field('Max teachers', 'lteachers', { type: 'number', value: sub.custom?.limits?.teachers ?? '', required: false })}${field('Storage MB', 'lstorage', { type: 'number', value: sub.custom?.limits?.storageMB ?? '', required: false })}${field('Reseller', 'reseller', { options: [['', 'None'], ...window.__resellers.map(r => [r.id, r.businessName])], value: s.resellerId || '', required: false })}</div><button class="btn primary" type="submit">Save plan</button></form>`;
  },
  async 'school-delete'(el) { const s = window.__schools[el.dataset.id], typed = prompt(`This permanently disables "${s.name}". Type the exact school name to confirm:`); if (typed == null) return; confirmDelete(s, typed); const { school, audit: a } = transitionSchool(s, 'deleted', { uid: uid(), role: 'platformOwner', active: true }, can, 'owner delete'); await S.api.commit([S.api.write(`schools/${s.id}`, { status: school.status, statusChangedAt: school.statusChangedAt }, { mask: ['status', 'statusChangedAt'] }), S.api.write(`platformAudit/${rid()}`, a)]); toast('School deleted (data retained until purged by the owner).'); refresh(); },
});
FORM.plan = async f => {
  const v = n => f.elements[n].value.trim(), s = window.__schools[v('id')]; let sub = { ...(s.subscription || {}), package: v('package'), status: v('status'), expiresAt: new Date(v('expires') + 'T23:59:59Z').getTime(), graceDays: Number(v('grace')) };
  if (Number(v('renew')) > 0) sub = renew(sub, Number(v('renew')));
  const custom = {}; if (v('features')) custom.features = v('features').split(',').map(x => x.trim()).filter(Boolean); const lim = {}; if (v('lstudents')) lim.students = Number(v('lstudents')); if (v('lteachers')) lim.teachers = Number(v('lteachers')); if (v('lstorage')) lim.storageMB = Number(v('lstorage')); if (Object.keys(lim).length) custom.limits = lim; if (Object.keys(custom).length) sub.custom = custom; else delete sub.custom;
  sub.features = featuresFor(sub); const patch = { subscription: sub, resellerId: v('reseller') };
  const writes = [S.api.write(`schools/${s.id}`, patch, { mask: ['subscription', 'resellerId'] }), S.api.write(`platformAudit/${rid()}`, { at: Date.now(), by: uid(), role: 'platformOwner', action: 'school.plan', target: s.id, detail: { package: sub.package } })];
  const r = window.__resellers.find(x => x.id === v('reseller')); if (r) { const schools = [...(r.schools || []).filter(x => x.id !== s.id), { id: s.id, name: s.name }]; writes.push(S.api.write(`resellers/${r.id}`, { schools }, { mask: ['schools'] })); }
  await S.api.commit(writes); toast('Plan saved.'); refresh();
};
VIEWS.resellers = async () => {
  const [rs, sales, schools] = await Promise.all([q0('resellers'), q0('resellerSales'), q0('schools')]); window.__resellers = rs; window.__schools = Object.fromEntries(schools.map(s => [s.id, s])); window.__sales = sales;
  return heading('Resellers', 'Commission is set per reseller. Sales are recorded by you after you verify payment.')
    + `<div class="panel"><form data-form="reseller-add" class="inline-form" novalidate>${field('Business name', 'businessName')}${field('Email (they sign in with this)', 'email', { type: 'email' })}${field('Phone', 'phone', { required: false })}${field('Commission %', 'rate', { type: 'number', value: 10, attrs: 'min="0" max="100" step="any"' })}<button class="btn primary" type="submit">Create reseller</button></form></div>`
    + `<div class="panel">${tableHTML(['Business', 'Code', 'Status', 'Commission', 'Schools', 'Earnings', ''], rs.map(r => `<tr><td>${esc(r.businessName)}<div class="hint">${esc(r.email)}</div></td><td>${esc(r.referralCode)}</td><td>${statusPill(r.status)}</td><td>${(r.commissionBps / 100).toFixed(2)}%</td><td>${(r.schools || []).length}</td><td>${money(earnings(sales, r.id))}</td><td><button class="btn" data-act="reseller-status" data-id="${esc(r.id)}" data-to="${r.status === 'active' ? 'suspended' : 'active'}" type="button">${r.status === 'active' ? 'Suspend' : 'Activate'}</button></td></tr>`), 'No resellers yet.')}</div>`
    + `<div class="panel"><h2>Record a verified sale</h2><form data-form="sale-add" class="inline-form" novalidate>${field('Reseller', 'resellerId', { options: rs.filter(r => r.status === 'active').map(r => [r.id, r.businessName]) })}${field('School', 'schoolId', { options: schools.filter(s => s.resellerId).map(s => [s.id, s.name]) })}${field('Amount (NGN)', 'amount')}${field('Payment reference', 'ref')}<button class="btn primary" type="submit">Record sale</button></form>${tableHTML(['Ref', 'Reseller', 'School', 'Sale', 'Commission'], sales.map(s => `<tr><td>${esc(s.ref)}</td><td>${esc(rs.find(r => r.id === s.resellerId)?.businessName || '')}</td><td>${esc(s.schoolId)}</td><td>${money(s.saleMinor)}</td><td>${money(s.commissionMinor)}</td></tr>`), 'No sales yet.')}</div>`;
};
FORM['reseller-add'] = async f => { const v = n => f.elements[n].value.trim(), r = createReseller({ businessName: v('businessName'), email: v('email').toLowerCase(), phone: v('phone') }, new Set(window.__resellers.map(x => x.referralCode))), id = rid(); await S.api.create(`resellers/${id}`, { ...r, commissionBps: Math.round(Number(v('rate')) * 100), status: 'active', schools: [], authUid: null, history: [{ at: Date.now(), status: 'active', by: uid() }] }, { serverTime: ['createdAt'] }); toast(`Reseller created. Code ${r.referralCode}.`); refresh(); };
ACT['reseller-status'] = async el => { const r = window.__resellers.find(x => x.id === el.dataset.id); await S.api.update(`resellers/${r.id}`, { status: el.dataset.to, history: [...(r.history || []), { at: Date.now(), status: el.dataset.to, by: uid() }] }); toast('Reseller updated.'); refresh(); };
FORM['sale-add'] = async f => { const r = window.__resellers.find(x => x.id === f.elements.resellerId.value), s = window.__schools[f.elements.schoolId.value]; if (!r || !s) throw new Error('Choose an active reseller and an assigned school.'); const sale = recordSale(r, s, toMinor(f.elements.amount.value, 'NGN'), f.elements.ref.value.trim(), window.__sales, can, { uid: uid(), role: 'platformOwner', active: true }); try { await S.api.create(`resellerSales/${docId(sale.ref)}`, { ...sale, at: new Date() }); } catch (e) { throw new Error(e.status === 409 ? 'A sale with that reference already exists.' : e.message); } toast('Sale recorded.'); refresh(); };
VIEWS.announce = async () => { const list = await q0('announcements'); return heading('Platform announcements', 'Shown on every school’s dashboard') + `<div class="panel"><form data-form="announce" class="inline-form" novalidate>${field('Title', 'title')}${field('Message', 'body')}<button class="btn primary" type="submit">Publish</button></form>${tableHTML(['Title', 'Message', ''], list.map(a => `<tr><td>${esc(a.title)}</td><td>${esc(a.body)}</td><td><button class="btn" data-act="ann-del" data-id="${esc(a.id)}" type="button">Remove</button></td></tr>`), 'No announcements.')}</div>`; };
FORM.announce = async f => { await S.api.create(`announcements/${rid()}`, { title: f.elements.title.value.trim(), body: f.elements.body.value.trim(), by: uid() }, { serverTime: ['at'] }); toast('Announcement published.'); refresh(); };
ACT['ann-del'] = async el => { await S.api.remove(`announcements/${el.dataset.id}`); toast('Removed.'); refresh(); };
VIEWS.support = async () => { const list = await q0('supportRequests'); return heading('Support requests', 'From school administrators') + `<div class="panel">${tableHTML(['School', 'From', 'Subject', 'Message', 'Status', ''], list.map(r => `<tr><td>${esc(r.schoolName)}</td><td>${esc(r.email)}</td><td>${esc(r.subject)}</td><td>${esc(r.message)}</td><td>${statusPill(r.status)}</td><td>${r.status === 'open' ? `<button class="btn" data-act="support-close" data-id="${esc(r.id)}" type="button">Resolve</button>` : ''}</td></tr>`), 'No requests.')}</div>`; };
ACT['support-close'] = async el => { await S.api.update(`supportRequests/${el.dataset.id}`, { status: 'resolved' }); toast('Resolved.'); refresh(); };
VIEWS.reseller = async () => {
  const r = S.reseller; if (!r) return heading('Reseller dashboard', '') + '<div class="empty-state">No reseller profile found.</div>'; const sales = await S.api.query('', 'resellerSales', { where: [['resellerId', '==', r.id]] }), link = `${location.origin}${location.pathname.replace(/[^/]*$/, '')}?ref=${r.referralCode}`;
  return heading(r.businessName, `Status ${r.status} · commission ${(r.commissionBps / 100).toFixed(2)}%`) + `<div class="stats-grid"><div class="stat-card"><div class="stat-label">Referral code</div><div class="stat-value" id="k-refcode">${esc(r.referralCode)}</div></div><div class="stat-card"><div class="stat-label">Schools</div><div class="stat-value">${(r.schools || []).length}</div></div><div class="stat-card"><div class="stat-label">Earnings</div><div class="stat-value" id="k-earn">${money(earnings(sales, r.id))}</div></div></div><div class="panel"><h2>Your links</h2><p>Registration link: <code>${esc(link)}</code></p><p>Sales page: <code>${esc(link.replace('?ref=', 'sales.html?ref=') + '&name=' + encodeURIComponent(r.businessName))}</code></p></div><div class="panel"><h2>Your schools</h2>${tableHTML(['School', 'ID'], (r.schools || []).map(s => `<tr><td>${esc(s.name)}</td><td>${esc(s.id)}</td></tr>`), 'No schools assigned yet.')}</div><div class="panel"><h2>Sales &amp; commission</h2>${tableHTML(['Ref', 'School', 'Sale', 'Commission'], sales.map(s => `<tr><td>${esc(s.ref)}</td><td>${esc(s.schoolId)}</td><td>${money(s.saleMinor)}</td><td>${money(s.commissionMinor)}</td></tr>`), 'No sales recorded yet.')}</div>`;
};
