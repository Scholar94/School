import { S, esc, slug, docId, toast, field, statusPill, tableHTML, heading } from './state.js';
import { VIEWS, FORM, ACT, addNav, q, base, sid, guard, audit, sch, classList, subjList, studentsFor, scoped } from './views.js';
import { allowed, refresh, memberForCan } from './main.js';
import { shuffle, markAttempt, attemptStatus, startAttempt, integrityFlags } from '../core/cbt.js';
import { questionImageAlt, isSupportedQuestionImage, removeMediaItem, moveMediaItem } from '../core/cbt-media.js';
import { previewImport } from '../core/csv.js';
import { qrSVG } from '../core/qrcode.js';
import * as LN from '../core/lessonnote.js';
import * as HW from '../core/homework.js';
import { balance, format } from '../core/money.js';
import { can } from '../core/permissions.js';
import { TRAITS, compileClass, reportCardHTML } from '../core/reportcard.js';
import { DEFAULT_SCHEME } from '../core/assessment.js';
import { createAssistant, acceptDraft } from '../core/ai.js';
import { writeSafe } from './offline.js';
import {
  uploadFileToDrive, driveGatewayUrl, resolveProtectedImages,
  getProtectedFileBlobUrl, inlineFileChip, openModal, renderDropZone
} from './upload.js';

addNav('portal', 'My portal', 'own.read');
addNav('exams', 'My exams', 'cbt.take', 'cbt');
addNav('cbt', 'CBT & questions', 'cbt.manage', 'cbt');
addNav('notes', 'Lesson notes', 'notes.write|notes.approve');
addNav('homework', 'Homework', 'notes.write');
addNav('remarks', 'Remarks', 'scores.enter');

const reviewer = () => allowed('notes.approve') || allowed('scores.approve');
const uid = () => S.user.uid, rid = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16);
export const money = m => { try { return format(m, S.school?.currency || 'NGN', S.school?.locale === 'en-US' ? 'en-US' : S.school?.locale === 'en-GB' ? 'en-GB' : 'en-NG'); } catch { return String(m); } };
export const fmtDate = ms => ms ? new Date(ms).toLocaleString(S.school?.locale || 'en-NG', { dateStyle: 'medium', timeStyle: 'short', timeZone: S.school?.timezone || undefined }) : '–';
const TYPES = [['mcq', 'Multiple choice'], ['truefalse', 'True / false'], ['fill', 'Fill in the blank'], ['short', 'Short answer'], ['matching', 'Matching'], ['essay', 'Essay (marked manually)']];

// Optional AI-ready local template draft provider (never claims verification; requires teacher review before use)
const draftProvider = {
  async generate(task, input) {
    const subj = input.subject || 'the subject', topic = input.topic || 'the current topic', cls = input.className || 'the class';
    if (task === 'lessonNote') {
      return {
        objectives: `By the end of the lesson on ${topic}, students in ${cls} should be able to explain key concepts, solve worked examples, and apply the principles in class exercises.`,
        materials: `Textbook, chalkboard/whiteboard, worked-example cards, and ${subj} visual aids for ${topic}.`,
        introduction: `Review prior knowledge linked to ${topic} using 3 quick oral questions for ${cls}.`,
        presentation: `1. Define and illustrate ${topic}.\n2. Work through two guided examples step by step.\n3. Address common misconceptions and check understanding.`,
        teacherActivities: `Guides discussion on ${topic}, models worked examples, and circulates to support learners.`,
        studentActivities: `Take notes, participate in guided questioning, and complete pair practice tasks on ${topic}.`,
        evaluation: `Ask 3 short comprehension questions on ${topic} and inspect classwork progress.`,
        summary: `Recap core definitions, formulas/rules, and common pitfalls in ${topic}.`,
        assignment: `Complete 5 practice questions on ${topic} before the next ${subj} lesson.`
      };
    }
    if (task === 'questions') {
      return `Explain the main principle of ${topic} in ${subj} and give one practical example.`;
    }
    if (task === 'reportComment') {
      return `${input.studentName || 'The student'} demonstrated steady engagement in ${cls} this term. Continued revision and timely homework completion will strengthen future performance.`;
    }
    return '';
  }
};
const assistant = createAssistant(draftProvider);

// ===================== CBT: staff =====================
const renderQTable = (qs, sn) => tableHTML(
  ['Subject', 'Type', 'Question', 'Level', 'Status', ''],
  qs.map(x => {
    const canDel = allowed('school.manage') || (!x.approved && x.createdBy === uid());
    const canEdit = !x.approved && (x.createdBy === uid() || allowed('school.manage'));
    return `<tr><td>${esc(sn[x.subjectId] || x.subjectId)}</td><td>${esc(x.type)}</td><td>${esc((x.text || '').slice(0, 80))}${x.imageFileId ? ' <span class="badge-pill">diagram</span>' : ''}</td><td>${esc(x.difficulty)}</td><td>${statusPill(x.approved ? 'approved' : 'pending')}</td><td>${!x.approved && reviewer() ? `<button class="btn" data-act="q-approve" data-id="${esc(x.id)}" type="button">Approve</button> ` : ''}${canEdit ? `<button class="btn" data-act="q-edit" data-id="${esc(x.id)}" type="button">Edit</button> ` : ''}${canDel ? `<button class="btn" data-act="q-del" data-id="${esc(x.id)}" type="button">Delete</button>` : ''}</td></tr>`;
  }),
  'No questions yet.'
);

VIEWS.cbt = async () => {
  const [subjects, classes, qs, exams] = await Promise.all([subjList(), classList(), q('questions', { limit: 500 }), q('exams')]);
  const sn = Object.fromEntries(subjects.map(s => [s.id, s.name])), cn = Object.fromEntries(classes.map(c => [c.id, c.name]));
  window.__cbt = { qs, sn, cn, exams };
  const gwReady = !!driveGatewayUrl();
  return heading('CBT & question bank', 'Questions need approval before they can be used in an exam. Browser monitoring records tab switches only; it cannot see activity outside the browser.')
    + `<div class="panel"><h2 id="q-form-title">Add a question</h2><form data-form="q-add" novalidate><input type="hidden" name="qid" value=""><div class="inline-form">${field('Subject', 'subjectId', { options: subjects.length ? subjects.map(s => [s.id, s.name]) : [['', 'Create a subject first']] })}${field('Topic', 'topic', { required: false })}${field('Type', 'type', { options: TYPES })}${field('Difficulty', 'difficulty', { options: ['easy', 'medium', 'hard'] })}${field('Marks', 'marks', { type: 'number', value: 1, attrs: 'min="1"' })}${field('Negative marks', 'negative', { type: 'number', value: 0, attrs: 'min="0" step="any"' })}</div>${field('Question', 'text', { type: 'textarea' })}<div class="inline-form"><button class="btn" type="button" data-act="ai-q-draft">Suggest draft prompt (needs teacher review)</button></div><div class="inline-form">${field('Image or diagram URL (https, optional)', 'imageUrl', { required: false })}<div id="q-existing-media" class="field" aria-live="polite"></div><div class="field"><label for="f-qImageFile">Upload question images (select multiple)</label><input id="f-qImageFile" name="imageFiles" type="file" accept="image/jpeg,image/png" multiple ${gwReady ? '' : 'disabled'}><small class="hint">Multiple diagrams or photographs are supported.</small></div></div>${field('Matching pairs (matching type only; one per line: left = right)', 'pairs', { type: 'textarea', required: false })}<div class="inline-form">${['A', 'B', 'C', 'D'].map(l => field('Option ' + l, 'opt' + l, { required: false })).join('')}</div><div class="panel" style="padding:12px"><strong>Optional picture for each answer option</strong><div class="inline-form">${['A','B','C','D'].map(l => `<div class="field"><label for="f-qOptionImage${l}">Option ${l} picture</label><input id="f-qOptionImage${l}" name="optionImage${l}" type="file" accept="image/jpeg,image/png" ${gwReady ? '' : 'disabled'}></div>`).join('')}</div></div><div class="inline-form">${field('Correct answer', 'answer', { required: false, hint: 'Multiple choice: A–D. True/false: True or False. Fill/short: the answer (use | between accepted alternatives).' })}<button class="btn primary" type="submit">Save question</button></div></form></div>`
    + `<div class="panel"><h2>Bulk upload</h2><p class="hint">Columns: subject, topic, type, difficulty, question, optionA–D, answer, marks. <a href="templates/questions.csv" download>Template</a>. Preview first; nothing is saved until you confirm.</p><input type="file" accept=".csv" data-qimport aria-label="Question CSV"><div id="q-preview"></div></div>`
    + `<div class="panel"><h2>Question bank (${qs.length})</h2><div class="inline-form"><div class="field"><label for="f-qsearch">Filter questions</label><input id="f-qsearch" data-qsearch placeholder="Search text or topic"></div>${field('Subject filter', 'qsubj', { options: [['', 'All subjects'], ...subjects.map(s => [s.id, s.name])], required: false, attrs: 'data-qsubj' })}</div><div id="q-bank-table">${renderQTable(qs, sn)}</div></div>`
    + `<div class="panel"><h2>Create an exam</h2><form data-form="exam-add" novalidate><div class="inline-form">${field('Title', 'title')}${field('Subject', 'subjectId', { options: subjects.map(s => [s.id, s.name]) })}${field('Class', 'classId', { options: classes.map(c => [c.id, c.name]) })}${field('Duration (minutes)', 'durationMin', { type: 'number', value: 30, attrs: 'min="1"' })}${field('Questions', 'questionCount', { type: 'number', value: 10, attrs: 'min="1"' })}${field('Attempts allowed', 'maxAttempts', { type: 'number', value: 1, attrs: 'min="1"' })}</div><div class="inline-form">${field('Opens', 'opensAt', { type: 'datetime-local' })}${field('Closes', 'closesAt', { type: 'datetime-local' })}${field('Instructions', 'instructions', { required: false })}<div class="field"><label for="f-examMat">Reference material (Drive, optional)</label><input id="f-examMat" name="materialFile" type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" ${gwReady ? '' : 'disabled'}></div><label style="display:flex;align-items:center;gap:6px;padding:8px 0"><input type="checkbox" name="isPractice" value="1"> Practice quiz</label><button class="btn primary" type="submit">Build exam from approved questions</button></div></form></div>`
    + `<div class="panel"><h2>Exams</h2>${tableHTML(['Title', 'Class', 'Window', 'Questions', 'Status', ''], exams.map(e => `<tr><td>${esc(e.title)}${e.isPractice ? ' <span class="badge-pill">practice</span>' : ''}${e.materialFileId ? `<div>${inlineFileChip({ id: e.materialFileId, name: e.materialName || 'Reference' })}</div>` : ''}</td><td>${esc(cn[e.classId] || e.classId)}</td><td>${esc(fmtDate(e.opensAt))} → ${esc(fmtDate(e.closesAt))}</td><td>${e.questionCount}</td><td>${statusPill(e.published ? 'published' : 'draft')}</td><td><button class="btn" data-act="exam-toggle" data-id="${esc(e.id)}" type="button">${e.published ? 'Unpublish' : 'Publish'}</button> <button class="btn" data-act="exam-marking" data-id="${esc(e.id)}" type="button">Marking</button></td></tr>`), 'No exams yet.')}<div id="mark-sheet"></div></div>`;
};

const renderQMediaDraft = () => {
  const box = document.querySelector('#q-existing-media');
  const draft = window.__qMediaDraft;
  if (!box) return;
  if (draft) box.querySelectorAll('[data-qmedia-alt]').forEach(input => {
    const list = input.dataset.kind === 'question' ? draft.questionImages : (draft.optionMedia[input.dataset.letter] || []);
    const item = list[Number(input.dataset.index)]; if (item) item.alt = input.value.trim();
  });
  if (!draft || (!draft.questionImages.length && !Object.values(draft.optionMedia).some(a => a.length))) {
    box.innerHTML = '<small class="hint">No saved image attachments.</small>'; return;
  }
  const row = (item, kind, index, letter = '') => `<div class="inline-form" style="align-items:center;margin:6px 0"><img data-drive-img="${esc(item.fileId)}" alt="${esc(item.alt || item.name || 'Question image')}" loading="lazy" hidden style="max-width:110px;max-height:80px;object-fit:contain"><span>${esc(item.name || 'Image')}</span><input data-qmedia-alt data-kind="${kind}" data-index="${index}" data-letter="${letter}" aria-label="Alternative text" value="${esc(item.alt || '')}" placeholder="Describe this image"><button class="btn" type="button" data-act="q-media-preview" data-file-id="${esc(item.fileId)}">Preview</button><button class="btn" type="button" data-act="q-media-up" data-kind="${kind}" data-index="${index}" data-letter="${letter}" ${index === 0 ? 'disabled' : ''}>Up</button><button class="btn" type="button" data-act="q-media-down" data-kind="${kind}" data-index="${index}" data-letter="${letter}">Down</button><button class="btn" type="button" data-act="q-media-remove" data-kind="${kind}" data-index="${index}" data-letter="${letter}">Remove</button></div>`;
  box.innerHTML = '<strong>Saved image attachments</strong>' + draft.questionImages.map((x, i) => row(x, 'question', i)).join('') + Object.entries(draft.optionMedia).map(([letter, items]) => items.map((x, i) => row(x, 'option', i, letter)).join('')).join('');
  resolveProtectedImages(box).catch(() => {});
};

const filterQBank = () => {
  if (!window.__cbt) return;
  const term = (document.querySelector('[data-qsearch]')?.value || '').toLowerCase();
  const sub = document.querySelector('[data-qsubj]')?.value || '';
  const filtered = window.__cbt.qs.filter(q_ => (!sub || q_.subjectId === sub) && (!term || `${q_.text} ${q_.topic || ''}`.toLowerCase().includes(term)));
  const tbl = document.querySelector('#q-bank-table');
  if (tbl) tbl.innerHTML = renderQTable(filtered, window.__cbt.sn);
};
document.addEventListener('input', e => { if (e.target.matches('[data-qsearch]')) filterQBank(); });
document.addEventListener('change', e => { if (e.target.matches('[data-qsubj]')) filterQBank(); });

FORM['q-add'] = async f => {
  guard(); const v = n => f.elements[n].value.trim(), type = v('type'), marks = Number(v('marks')), negative = Number(v('negative') || 0), qid = v('qid');
  if (!v('subjectId')) throw new Error('Create a subject first.'); if (!v('text')) throw new Error('Enter the question.'); if (!(marks > 0)) throw new Error('Marks must be positive.');
  if (v('imageUrl') && !/^https:\/\//.test(v('imageUrl'))) throw new Error('The image URL must start with https://');
  const previous = qid ? (window.__cbt?.qs.find(x => x.id === qid) || {}) : {};
  let imageFileId = previous.imageFileId || '';
  const mediaDraft = qid && window.__qMediaDraft?.qid === qid ? window.__qMediaDraft : null;
  let questionImages = mediaDraft ? [...mediaDraft.questionImages] : (Array.isArray(previous.questionImages) ? [...previous.questionImages] : []);
  let optionMedia = mediaDraft ? Object.fromEntries(Object.entries(mediaDraft.optionMedia).map(([k, a]) => [k, [...a]])) : { ...(previous.optionMedia || {}) };
  const uploadQuestionImage = async imgFile => {
    if (!isSupportedQuestionImage(imgFile.type)) throw new Error('Question images must be JPEG or PNG files.');
    const up = await uploadFileToDrive(imgFile, { category: 'question-image', module: 'cbt', subjectId: v('subjectId'), audience: ['all'] }, { dedupe: 'reuse' });
    return { fileId: up.id, name: up.name, alt: questionImageAlt(imgFile.name) };
  };
  for (const imgFile of [...(f.elements.imageFiles?.files || [])]) {
    questionImages.push(await uploadQuestionImage(imgFile));
  }
  for (const letter of ['A','B','C','D']) {
    const optionFile = f.elements['optionImage' + letter]?.files?.[0];
    if (optionFile) optionMedia[letter] = [await uploadQuestionImage(optionFile)];
  }
  const mediaBox = f.querySelector('#q-existing-media');
  if (mediaBox) {
    mediaBox.querySelectorAll('[data-qmedia-alt]').forEach(input => {
      const list = input.dataset.kind === 'question' ? questionImages : (optionMedia[input.dataset.letter] || []);
      const item = list[Number(input.dataset.index)]; if (item) item.alt = input.value.trim();
    });
  }
  const doc = { tenantId: sid(), subjectId: v('subjectId'), topic: v('topic'), type, difficulty: v('difficulty'), text: v('text'), marks, negative, approved: false, createdBy: uid(), imageUrl: v('imageUrl'), imageFileId, questionImages, optionMedia };
  if (type === 'matching') { const pairs = Object.fromEntries(v('pairs').split('\n').map(l => l.split('=').map(x => x.trim())).filter(p => p[0] && p[1])); if (Object.keys(pairs).length < 2) throw new Error('Give at least two pairs (left = right).'); doc.pairs = pairs; }
  if (type === 'mcq') { const opts = ['A', 'B', 'C', 'D'].map(l => v('opt' + l)).filter(Boolean); const idx = 'ABCD'.indexOf(v('answer').toUpperCase()); const all = ['A', 'B', 'C', 'D'].map(l => v('opt' + l)); if (opts.length < 2) throw new Error('Give at least two options.'); const normalized = opts.map(x => x.toLocaleLowerCase()); if (new Set(normalized).size !== normalized.length) throw new Error('Each multiple-choice option must be unique so its picture and answer remain correctly associated.'); if (idx < 0 || !all[idx]) throw new Error('The correct answer must be the letter of a filled option (A–D).'); doc.options = opts; doc.answer = all[idx]; }
  else if (type === 'truefalse') { const a = v('answer').toLowerCase(); if (!['true', 'false'].includes(a)) throw new Error('Answer must be True or False.'); doc.options = ['True', 'False']; doc.answer = a === 'true' ? 'True' : 'False'; }
  else if (type === 'fill' || type === 'short') { if (!v('answer')) throw new Error('Enter the correct answer.'); doc.accepted = v('answer').split('|').map(s => s.trim()).filter(Boolean); doc.answer = doc.accepted[0]; }
  if (qid) await S.api.update(`${base('questions')}/${qid}`, doc);
  else await S.api.create(`${base('questions')}/${rid()}`, doc, { serverTime: ['createdAt'] });
  await audit(qid ? 'question.update' : 'question.create', doc.subjectId); toast('Question saved. It needs approval before use.'); refresh();
};

document.addEventListener('change', async e => {
  if (!e.target.matches('[data-qimport]')) return; const file = e.target.files[0], out = document.querySelector('#q-preview'); if (!file) return;
  try {
    const subjects = await subjList(), ids = new Set(subjects.map(s => s.id));
    const p = previewImport(await file.text(), { required: ['subject', 'type', 'question'], unique: 'question', rules: { type: t => TYPES.some(x => x[0] === t), subject: s => ids.has(slug(s)) } });
    if (p.fatal) { out.innerHTML = `<div class="err" role="alert">${esc(p.fatal)}</div>`; return; }
    const noAns = p.valid.filter(r => !['essay', 'matching'].includes(r.type) && !r.answer); p.valid = p.valid.filter(r => !noAns.includes(r)); noAns.forEach(r => p.errors.push({ line: '?', errors: [`“${r.question.slice(0, 40)}” needs an answer`] }));
    window.__qimport = p.valid; out.innerHTML = `<p id="q-summary"><strong>${p.valid.length}</strong> valid, <strong>${p.errors.length}</strong> with errors.</p>${p.errors.length ? tableHTML(['Line', 'Problems'], p.errors.map(x => `<tr><td>${x.line}</td><td>${esc(x.errors.join('; '))}</td></tr>`)) : ''}${p.valid.length ? `<button class="btn primary" data-act="q-import-commit" type="button">Import ${p.valid.length} question(s)</button>` : ''}`;
  } catch (er) { out.innerHTML = `<div class="err">${esc(er.message)}</div>`; }
});

Object.assign(ACT, {
  async 'ai-q-draft'() {
    const f = document.querySelector('form[data-form=q-add]');
    const subj = f.elements.subjectId.selectedOptions[0]?.textContent || '', topic = f.elements.topic.value.trim();
    const d = await assistant.suggest('questions', { subject: subj, topic }, { uid: uid() });
    const reviewed = acceptDraft(d, { uid: uid() }, d.draft);
    f.elements.text.value = reviewed.draft;
    toast('Draft prompt inserted. Review and edit before saving.');
  },
  async 'q-media-preview'(el) {
    const { url } = await getProtectedFileBlobUrl(el.dataset.fileId);
    openModal('Question image preview', `<img src="${esc(url)}" alt="Question image preview" style="display:block;max-width:100%;max-height:75vh;object-fit:contain;margin:auto">`);
  },
  'q-media-remove'(el) {
    const d = window.__qMediaDraft; if (!d) return;
    const list = el.dataset.kind === 'question' ? d.questionImages : d.optionMedia[el.dataset.letter] || [];
    const next = removeMediaItem(list, Number(el.dataset.index)); list.splice(0, list.length, ...next); renderQMediaDraft();
  },
  'q-media-up'(el) {
    const d = window.__qMediaDraft; if (!d) return;
    const list = el.dataset.kind === 'question' ? d.questionImages : d.optionMedia[el.dataset.letter] || [], i = Number(el.dataset.index);
    const next = moveMediaItem(list, i, i - 1); list.splice(0, list.length, ...next); renderQMediaDraft();
  },
  'q-media-down'(el) {
    const d = window.__qMediaDraft; if (!d) return;
    const list = el.dataset.kind === 'question' ? d.questionImages : d.optionMedia[el.dataset.letter] || [], i = Number(el.dataset.index);
    const next = moveMediaItem(list, i, i + 1); list.splice(0, list.length, ...next); renderQMediaDraft();
  },
  'q-edit'(el) {
    const q_ = window.__cbt?.qs.find(x => x.id === el.dataset.id), f = document.querySelector('form[data-form=q-add]');
    if (!q_ || !f) return;
    f.elements.qid.value = q_.id; f.elements.subjectId.value = q_.subjectId; f.elements.topic.value = q_.topic || '';
    window.__qMediaDraft = { qid: q_.id, questionImages: Array.isArray(q_.questionImages) ? q_.questionImages.map(x => ({ ...x })) : [], optionMedia: Object.fromEntries(Object.entries(q_.optionMedia || {}).map(([k, a]) => [k, (Array.isArray(a) ? a : []).map(x => ({ ...x }))])) };
    renderQMediaDraft();
    f.elements.type.value = q_.type; f.elements.difficulty.value = q_.difficulty || 'medium'; f.elements.marks.value = q_.marks || 1;
    f.elements.negative.value = q_.negative || 0; f.elements.text.value = q_.text || ''; f.elements.imageUrl.value = q_.imageUrl || '';
    if (q_.type === 'mcq' && q_.options) {
      ['A', 'B', 'C', 'D'].forEach((l, i) => { f.elements['opt' + l].value = q_.options[i] || ''; });
      const idx = q_.options.indexOf(q_.answer); f.elements.answer.value = idx >= 0 ? 'ABCD'[idx] : '';
    } else if (q_.type === 'matching' && q_.pairs) {
      f.elements.pairs.value = Object.entries(q_.pairs).map(([l, r]) => `${l} = ${r}`).join('\n');
    } else if (q_.accepted) {
      f.elements.answer.value = q_.accepted.join(' | ');
    } else f.elements.answer.value = q_.answer || '';
    document.querySelector('#q-form-title').textContent = 'Edit question';
    renderQMediaDraft();
    f.scrollIntoView({ behavior: 'smooth' });
  },
  async 'q-del'(el) {
    guard(); if (!confirm('Delete this question?')) return;
    await S.api.remove(`${base('questions')}/${el.dataset.id}`);
    await audit('question.delete', el.dataset.id); toast('Question deleted.'); refresh();
  },
  async 'q-import-commit'() {
    guard(); const rows = window.__qimport || [], writes = rows.map(r => { const type = r.type, o = ['A', 'B', 'C', 'D'].map(l => r['option' + l] || ''); const d = { tenantId: sid(), subjectId: slug(r.subject), topic: r.topic || '', type, difficulty: r.difficulty || 'medium', text: r.question, marks: Number(r.marks) || 1, negative: 0, approved: false, createdBy: uid(), imageUrl: /^https:\/\//.test(r.imageUrl || '') ? r.imageUrl : '' };
      if (type === 'matching') d.pairs = Object.fromEntries((r.pairs || '').split('|').map(x => x.split('=').map(y => y.trim())).filter(x => x[0] && x[1])); else if (type === 'mcq') { const i = 'ABCD'.indexOf((r.answer || '').toUpperCase()); d.options = o.filter(Boolean); d.answer = i >= 0 ? o[i] : r.answer; } else if (type === 'truefalse') { d.options = ['True', 'False']; d.answer = /^t/i.test(r.answer) ? 'True' : 'False'; } else if (type !== 'essay') { d.accepted = r.answer.split('|').map(s => s.trim()); d.answer = d.accepted[0]; }
      return S.api.write(`${base('questions')}/${rid()}`, d, { mustNotExist: true, serverTime: ['createdAt'] }); });
    for (let i = 0; i < writes.length; i += 400) await S.api.commit(writes.slice(i, i + 400)); await audit('questions.import', 'csv', { count: rows.length }); toast(`${rows.length} question(s) imported (awaiting approval).`); refresh();
  },
  async 'q-approve'(el) { guard(); await S.api.update(`${base('questions')}/${el.dataset.id}`, { approved: true, approvedBy: uid() }); toast('Question approved.'); refresh(); },
  async 'exam-toggle'(el) { guard(); const e = await S.api.get(`${base('exams')}/${el.dataset.id}`); await S.api.update(`${base('exams')}/${e.id}`, { published: !e.published }); toast(e.published ? 'Exam unpublished.' : 'Exam published to students.'); refresh(); },
});

FORM['exam-add'] = async f => {
  guard(); const v = n => f.elements[n].value, opens = new Date(v('opensAt')).getTime(), closes = new Date(v('closesAt')).getTime(), count = Number(v('questionCount'));
  if (!v('subjectId') || !v('classId')) throw new Error('Choose a subject and class.'); if (!(closes > opens)) throw new Error('The closing time must be after the opening time.');
  const pool = (await q('questions', { where: [['subjectId', '==', v('subjectId')], ['approved', '==', true]] }));
  if (pool.length < count) throw new Error(`Only ${pool.length} approved question(s) exist for this subject; ${count} requested.`);
  let materialFileId = '', materialName = '';
  const matFile = f.elements.materialFile?.files?.[0];
  if (matFile) {
    const up = await uploadFileToDrive(matFile, { category: 'exam-material', module: 'cbt', classId: v('classId'), subjectId: v('subjectId'), audience: ['student', 'subjectTeacher', 'classTeacher'] }, { dedupe: 'reuse' });
    materialFileId = up.id; materialName = up.name;
  }
  const id = `${slug(v('title')).slice(0, 30)}-${rid().slice(0, 5)}`, chosen = shuffle(pool, id).slice(0, count);
  const isPractice = !!f.elements.isPractice?.checked;
  await S.api.commit([
    S.api.write(`${base('exams')}/${id}`, { tenantId: sid(), title: v('title').trim(), subjectId: v('subjectId'), classId: v('classId'), durationMs: Number(v('durationMin')) * 60000, opensAt: opens, closesAt: closes, questionCount: count, maxAttempts: Number(v('maxAttempts')) || 1, instructions: v('instructions'), isPractice, materialFileId, materialName, published: false, createdBy: uid() }, { mustNotExist: true, serverTime: ['createdAt'] }),
    S.api.write(`${base('exams')}/${id}/paper/main`, { tenantId: sid(), questions: chosen.map(c => ({ id: c.id, type: c.type, text: c.text, options: c.options || null, marks: c.marks, imageUrl: c.imageUrl || null, imageFileId: c.imageFileId || '', questionImages: c.questionImages || [], optionMedia: c.optionMedia || {}, left: c.type === 'matching' ? Object.keys(c.pairs) : null, rights: c.type === 'matching' ? shuffle(Object.values(c.pairs), c.id) : null })) }),
    S.api.write(`${base('examKeys')}/${id}`, { tenantId: sid(), questions: chosen.map(c => ({ id: c.id, type: c.type, text: c.text || '', answer: c.answer || '', accepted: c.accepted || null, pairs: c.pairs || null, marks: c.marks, negative: c.negative || 0 })) }),
  ]); await audit('exam.create', id); toast('Exam built. Publish it when ready.'); refresh();
};

const fmtAns = ans => ans == null ? '–' : typeof ans === 'object' ? Object.entries(ans).map(([k, v]) => `${k} → ${v}`).join('; ') : String(ans);

ACT['exam-marking'] = async el => {
  const id = el.dataset.id, [exam, key, paper, attempts, results] = await Promise.all([
    S.api.get(`${base('exams')}/${id}`),
    S.api.get(`${base('examKeys')}/${id}`),
    S.api.get(`${base('exams')}/${id}/paper/main`).catch(() => null),
    q('attempts', { where: [['examId', '==', id]] }),
    q('attemptResults', { where: [['examId', '==', id]] })
  ]);
  const qText = Object.fromEntries((paper?.questions || []).map(q_ => [q_.id, q_.text]));
  window.__mark = { exam, key, attempts, results: Object.fromEntries(results.map(r => [r.id, r])) };
  const rows = attempts.map(a => {
    const r = window.__mark.results[a.id], fl = integrityFlags({ events: a.events || [] }), late = a.submittedAt && a.startedAt && a.submittedAt - a.startedAt > exam.durationMs + 120000;
    const ansDetail = `<details><summary>View answers</summary><ul style="margin:6px 0;padding-left:18px;white-space:normal">${(key?.questions || []).map((kq, idx) => `<li><strong>Q${idx + 1} (${esc(kq.type)}, ${kq.marks}m):</strong> ${esc(qText[kq.id] || kq.text || '')}<br><em>Student answer:</em> ${esc(fmtAns(a.answers?.[kq.id]))}</li>`).join('')}</ul></details>`;
    return `<tr><td>${esc(a.studentEmail)}${ansDetail}</td><td>${a.submittedAt ? 'submitted' : 'in progress'}${late ? ' (late)' : ''}</td><td>${fl.blurs}${fl.suspicious ? ' ⚠' : ''}</td><td>${r?.autoScore ?? '–'}</td><td>${r ? `<input class="grid-input" type="number" step="any" min="0" value="${r.manualScore ?? 0}" data-manual="${esc(a.id)}" aria-label="Manual marks for ${esc(a.studentEmail)}"> <button class="btn" data-act="manual-save" data-id="${esc(a.id)}" type="button">Save</button>` : '–'}</td><td>${r?.finalScore ?? (r ? 'needs marking' : '–')}</td><td>${r ? statusPill(r.published ? 'published' : 'draft') : '–'}</td></tr>`;
  });
  const scored = results.filter(r => r.finalScore != null && r.totalMarks > 0);
  const avgPct = scored.length ? (scored.reduce((s, r) => s + r.finalScore / r.totalMarks * 100, 0) / scored.length).toFixed(1) : null;
  const passPct = scored.length ? Math.round(scored.filter(r => r.finalScore / r.totalMarks >= 0.4).length / scored.length * 100) : null;
  const statsBox = scored.length ? `<div class="banner"><strong>Exam analytics:</strong> ${scored.length} marked · Average ${avgPct}% · Pass rate (≥40%) ${passPct}% · Highest ${Math.max(...scored.map(r => r.finalScore))}/${scored[0].totalMarks}</div>` : '';
  document.querySelector('#mark-sheet').innerHTML = `<h3>Marking: ${esc(exam.title)}</h3>${statsBox}${tableHTML(['Student', 'State', 'Focus losses', 'Auto score', 'Manual marks', 'Final', 'Result'], rows, 'No attempts yet.')}<div class="inline-form"><button class="btn primary" data-act="mark-all" type="button">Mark submitted attempts</button><button class="btn" data-act="publish-results" type="button">Publish results to students</button></div><p class="hint">Marking runs in your browser using the answer key students cannot read. Instant marking at submission needs server code (see Known limitations).</p>`;
};

Object.assign(ACT, {
  async 'mark-all'() {
    guard(); const { exam, key, attempts, results } = window.__mark; const sub = attempts.filter(a => a.submittedAt); if (!sub.length) throw new Error('No submitted attempts to mark yet.');
    const total = key.questions.reduce((a, x) => a + (x.marks || 1), 0);
    await S.api.commit(sub.map(a => { const m = markAttempt(key.questions, a.answers || {}), old = results[a.id], manual = old?.manualScore ?? 0;
      return S.api.write(`${base('attemptResults')}/${a.id}`, { tenantId: sid(), examId: exam.id, attemptId: a.id, studentUid: a.studentUid, studentEmail: a.studentEmail, autoScore: m.autoScore, pendingManual: m.pendingManual, manualScore: manual, totalMarks: total, finalScore: m.pendingManual === 0 ? m.autoScore + manual : (old?.finalScore ?? null), published: old?.published === true }, { serverTime: ['markedAt'] }); }));
    await audit('exam.mark', exam.id, { attempts: sub.length }); toast(`${sub.length} attempt(s) marked.`); await ACT['exam-marking']({ dataset: { id: exam.id } });
  },
  async 'manual-save'(el) { guard(); const { exam, results } = window.__mark, r = results[el.dataset.id], val = Number(document.querySelector(`[data-manual="${el.dataset.id}"]`).value); if (!(val >= 0) || val > r.totalMarks) throw new Error(`Manual marks must be between 0 and ${r.totalMarks}.`); await S.api.update(`${base('attemptResults')}/${r.id}`, { manualScore: val, finalScore: r.autoScore + val }); toast('Manual marks saved.'); await ACT['exam-marking']({ dataset: { id: exam.id } }); },
  async 'publish-results'() { guard(); const { exam, results } = window.__mark, ready = Object.values(results).filter(r => r.finalScore != null && !r.published); if (!ready.length) throw new Error('No marked results are waiting to be published.'); await S.api.commit(ready.map(r => S.api.write(`${base('attemptResults')}/${r.id}`, { published: true }, { mask: ['published'] }))); await audit('exam.publish-results', exam.id, { count: ready.length }); toast(`${ready.length} result(s) published.`); await ACT['exam-marking']({ dataset: { id: exam.id } }); },
});

// ===================== CBT: student taking an exam =====================
VIEWS.exams = async () => {
  const cls = S.member.assignedClasses || [], now = Date.now();
  const exams = (await Promise.all(cls.map(c => q('exams', { where: [['classId', '==', c], ['published', '==', true]] })))).flat();
  const [attempts, results] = await Promise.all([q('attempts', { where: [['studentUid', '==', uid()]] }), q('attemptResults', { where: [['studentUid', '==', uid()], ['published', '==', true]] })]);
  return heading('My exams', 'Your answers save automatically. Leaving the exam tab is recorded.') + `<div class="panel">${tableHTML(['Exam', 'Opens', 'Closes', 'Duration', 'Status', ''], exams.map(e => { const mine = attempts.filter(a => a.examId === e.id), open = mine.find(a => !a.submittedAt), st = attemptStatus(e, open ? { startedAt: open.startedAt } : null, now), done = mine.some(a => a.submittedAt), res = results.find(r => r.examId === e.id);
    const state = res ? `Score ${res.finalScore}/${res.totalMarks}` : done ? 'Submitted: awaiting marking' : st === 'not-open' ? 'Not open yet' : st === 'closed' ? 'Closed' : open ? 'In progress' : 'Available';
    const can_ = (!res || e.isPractice) && (st === 'can-start' || st === 'in-progress') && (open || mine.length < (e.maxAttempts || 1));
    return `<tr><td>${esc(e.title)}${e.isPractice ? ' <span class="badge-pill">practice</span>' : ''}${e.materialFileId ? `<div>${inlineFileChip({ id: e.materialFileId, name: e.materialName || 'Reference material' })}</div>` : ''}</td><td>${esc(fmtDate(e.opensAt))}</td><td>${esc(fmtDate(e.closesAt))}</td><td>${Math.round(e.durationMs / 60000)} min</td><td>${esc(state)}</td><td>${can_ ? `<button class="btn primary" data-act="exam-start" data-id="${esc(e.id)}" type="button">${open ? 'Resume' : 'Start'}</button>` : ''}</td></tr>`; }), 'No exams are available for your class.')}</div>`;
};
let X = null;
const endExam = () => { if (!X) return; clearInterval(X.timer); clearInterval(X.saver); document.removeEventListener('visibilitychange', X.vis); window.removeEventListener('blur', X.blur); window.onbeforeunload = null; X = null; };
async function saveExam(final = false) {
  if (!X) return;
  const session = X, path = `${base('attempts')}/${session.attempt.id}`;
  // Serialize writes: an older autosave must never land after the final submission.
  if (session.savePromise) await session.savePromise.catch(() => {});
  if (final) {
    const submit = S.api.commit([S.api.write(path, { answers: session.answers, events: session.events, submittedAt: new Date() }, { mask: ['answers', 'events', 'submittedAt'], serverTime: ['submittedAt'] })]);
    session.savePromise = submit;
    try { await submit; session.dirty = false; }
    finally { if (session.savePromise === submit) session.savePromise = null; }
  } else if (session.dirty) {
    const answers = structuredClone(session.answers), events = structuredClone(session.events);
    const save = S.api.update(path, { answers, events });
    session.savePromise = save;
    try {
      await save;
      if (JSON.stringify(session.answers) === JSON.stringify(answers) && JSON.stringify(session.events) === JSON.stringify(events)) session.dirty = false;
      session.saved = Date.now();
      const el = document.querySelector('#save-state'); if (el && X === session) el.textContent = session.dirty ? 'Saving…' : 'Saved';
    } finally { if (session.savePromise === save) session.savePromise = null; }
  }
}
const answered = x => x != null && x !== '' && (typeof x !== 'object' || Object.keys(x).length > 0);
const examHTML = () => {
  const qn = X.qs[X.i], a = X.answers[qn.id] ?? (qn.type === 'matching' ? {} : ''), nav = X.qs.map((x, k) => `<button type="button" class="grid-input" style="width:38px;${k === X.i ? 'outline:2px solid #3269d8;' : ''}${answered(X.answers[x.id]) ? 'background:#e9f7f1;' : ''}${X.flags.has(x.id) ? 'border-color:#d58a19;' : ''}" data-act="exam-go" data-i="${k}" aria-label="Question ${k + 1}${answered(X.answers[x.id]) ? ', answered' : ''}${X.flags.has(x.id) ? ', flagged' : ''}">${k + 1}</button>`).join(' ');
  const input = qn.type === 'matching' ? qn.left.map(l => `<div class="inline-form"><span style="min-width:150px">${esc(l)}</span><select class="grid-input" style="width:auto" data-match="${esc(l)}" aria-label="Match for ${esc(l)}"><option value="">Choose…</option>${qn.rights.map(r => `<option ${a[l] === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></div>`).join('') : qn.options ? qn.options.map((o, index) => { const letter = 'ABCD'[index] || ''; const pics = (qn.optionMediaByText?.[o] || qn.optionMedia?.[letter] || []).map((m, k) => `<img data-drive-img="${esc(m.fileId)}" alt="${esc(m.alt || `Picture ${k + 1} for option ${letter}`)}" loading="lazy" style="display:block;max-width:100%;max-height:240px;object-fit:contain;margin:8px 0" hidden>`).join(''); return `<label style="display:block;margin:10px 0;padding:10px;border:1px solid var(--line);border-radius:8px"><input type="radio" name="ans" value="${esc(o)}" ${a === o ? 'checked' : ''} data-ans> ${esc(o)}${pics}</label>`; }).join('') : qn.type === 'essay' ? `<textarea class="grid-input" style="width:100%;min-height:160px" data-ans aria-label="Your answer">${esc(a)}</textarea>` : `<input class="grid-input" style="width:100%" data-ans value="${esc(a)}" aria-label="Your answer">`;
  const diagram = (qn.imageFileId ? `<img data-drive-img="${esc(qn.imageFileId)}" alt="Diagram for question ${X.i + 1}" loading="lazy" style="display:block;max-width:100%;max-height:320px;object-fit:contain;margin:8px 0" hidden>` : qn.imageUrl ? `<img src="${esc(qn.imageUrl)}" alt="Diagram for question ${X.i + 1}" loading="lazy" style="display:block;max-width:100%;max-height:320px;object-fit:contain;margin:8px 0">` : '') + (qn.questionImages || []).map((m, k) => `<img data-drive-img="${esc(m.fileId)}" alt="${esc(m.alt || `Image ${k + 1} for question ${X.i + 1}`)}" loading="lazy" style="display:block;max-width:100%;max-height:320px;object-fit:contain;margin:8px 0" hidden>`).join('');
  return `<div class="panel" id="exam-room"><div class="inline-form" style="justify-content:space-between"><strong>${esc(X.exam.title)}${X.exam.isPractice ? ' (Practice)' : ''}</strong><span>Time left: <strong id="timer" aria-live="off">--:--</strong></span><span id="save-state" class="hint">Saved</span></div><div class="banner">Switching tabs or windows is recorded and reported to your teacher.</div><p><strong>Question ${X.i + 1} of ${X.qs.length}</strong> <span class="hint">(${qn.marks} mark${qn.marks > 1 ? 's' : ''})</span></p><p style="font-size:16px">${esc(qn.text)}</p>${diagram}${input}<div class="inline-form"><button class="btn" data-act="exam-prev" type="button" ${X.i === 0 ? 'disabled' : ''}>Previous</button><button class="btn" data-act="exam-next" type="button" ${X.i === X.qs.length - 1 ? 'disabled' : ''}>Next</button><button class="btn" data-act="exam-flag" type="button">${X.flags.has(qn.id) ? 'Remove flag' : 'Flag for review'}</button><button class="btn primary" data-act="exam-submit" type="button">Submit exam</button></div><div aria-label="Question navigator">${nav}</div></div>`;
};
const paint = () => { const v = document.querySelector('#view'); v.innerHTML = examHTML(); resolveProtectedImages(v); tick(); };
function tick() { if (!X) return; const left = Math.max(0, X.endsAt - Date.now()), el = document.querySelector('#timer'); if (el) el.textContent = `${String(Math.floor(left / 60000)).padStart(2, '0')}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`; if (left <= 0 && !X.submitting) finishExam(true); }
async function finishExam(auto = false) { if (!X || X.submitting) return; X.submitting = true; try { await saveExam(true); const title = X.exam.title, isPractice = !!X.exam.isPractice; endExam(); document.querySelector('#view').innerHTML = heading('Exam submitted', title) + `<div class="okmsg" role="status">${auto ? 'Time is up: your answers were submitted automatically.' : 'Your answers were submitted.'} ${isPractice ? 'Practice attempt recorded.' : 'Results appear under My exams once your teacher publishes them.'}</div>`; } catch (e) { X.submitting = false; toast(e.message, 'err'); } }
document.addEventListener('input', e => { if (X && (e.target.matches('[data-ans]') || e.target.matches('[data-match]'))) { const qn = X.qs[X.i]; if (e.target.matches('[data-match]')) { X.answers[qn.id] = { ...(X.answers[qn.id] || {}), [e.target.dataset.match]: e.target.value }; } else X.answers[qn.id] = e.target.value; X.dirty = true; const nb = document.querySelector(`[data-act=exam-go][data-i="${X.i}"]`); if (nb) { const on = answered(X.answers[qn.id]); nb.style.background = on ? '#e9f7f1' : ''; nb.setAttribute('aria-label', `Question ${X.i + 1}${on ? ', answered' : ''}${X.flags.has(qn.id) ? ', flagged' : ''}`); } const el = document.querySelector('#save-state'); if (el) el.textContent = 'Saving…'; clearTimeout(X.deb); X.deb = setTimeout(() => saveExam().catch(() => { const s = document.querySelector('#save-state'); if (s) s.textContent = 'Not saved: check your connection'; X.dirty = true; }), 1200); } });
Object.assign(ACT, {
  async 'exam-start'(el) {
    const id = el.dataset.id, [exam, paper, mine] = await Promise.all([S.api.get(`${base('exams')}/${id}`), S.api.get(`${base('exams')}/${id}/paper/main`), q('attempts', { where: [['examId', '==', id], ['studentUid', '==', uid()]] })]);
    let att = mine.find(a => !a.submittedAt); const now = Date.now();
    if (!att) { startAttempt(exam, mine, uid(), now); const aid = `${id}_${uid()}_${mine.length + 1}`; try { await S.api.create(`${base('attempts')}/${aid}`, { tenantId: sid(), examId: id, studentUid: uid(), studentEmail: S.user.email, answers: {}, events: [] }, { serverTime: ['startedAt'] }); } catch (e) { throw new Error(e.status === 409 ? 'An attempt was already started. Reload and resume it.' : e.message); } att = await S.api.get(`${base('attempts')}/${aid}`); }
    if (now > exam.closesAt && !att.answers) throw new Error('This exam has closed.');
    const qs = shuffle(paper.questions, id + uid()).map(x => { const originalOptions = x.options || []; const shuffledOptions = originalOptions.length ? shuffle(originalOptions, x.id + uid()) : null; const optionMediaByText = Object.fromEntries((shuffledOptions || []).map(option => [option, x.optionMedia?.['ABCD'[originalOptions.indexOf(option)]] || []])); return { ...x, options: shuffledOptions, optionMediaByText, rights: x.rights ? shuffle(x.rights, x.id + uid()) : null }; });
    endExam(); X = { exam, attempt: att, qs, i: 0, answers: att.answers || {}, events: att.events || [], flags: new Set(), dirty: false, endsAt: Math.min(att.startedAt + exam.durationMs, exam.closesAt) };
    X.vis = () => { if (X) { X.events.push({ type: document.hidden ? 'tab-hidden' : 'tab-visible', at: Date.now() }); X.dirty = true; } }; X.blur = () => { if (X) { X.events.push({ type: 'blur', at: Date.now() }); X.dirty = true; } };
    document.addEventListener('visibilitychange', X.vis); window.addEventListener('blur', X.blur); window.onbeforeunload = () => 'Your exam is in progress.';
    X.timer = setInterval(tick, 1000); X.saver = setInterval(() => saveExam().catch(() => { X.dirty = true; }), 20000); paint();
  },
  'exam-go'(el) { X.i = Number(el.dataset.i); paint(); }, 'exam-next'() { X.i = Math.min(X.qs.length - 1, X.i + 1); paint(); }, 'exam-prev'() { X.i = Math.max(0, X.i - 1); paint(); },
  'exam-flag'() { const id = X.qs[X.i].id; X.flags.has(id) ? X.flags.delete(id) : X.flags.add(id); paint(); },
  async 'exam-submit'() { const un = X.qs.filter(x => !answered(X.answers[x.id])).length; if (!confirm(un ? `${un} question(s) are unanswered. Submit anyway?` : 'Submit your exam now?')) return; await finishExam(false); },
});

// ===================== Student / parent portal =====================
const receipts = {}; window.__receipts = receipts;
const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

VIEWS.portal = async () => {
  const ids = S.member.linkedStudentIds || [], subjects = await subjList(), sn = Object.fromEntries(subjects.map(s => [s.id, s.name])), isStudent = S.member.role === 'student', isParent = S.member.role === 'parent';
  const gwReady = !!driveGatewayUrl();
  const linkForm = isParent ? `<div class="panel"><h2>Link another child</h2><form data-form="parent-claim-code" class="inline-form" novalidate>${field('Parent link code', 'code', { hint: 'Ask the school office for a parent link code (e.g. PAR-XXXXXXXX).' })}<button class="btn primary" type="submit">Link child</button></form></div>` : '';
  if (!ids.length) return heading(isStudent ? 'My portal' : 'My children', '') + `<div class="panel"><div class="empty-state">Your account is not linked to a student record yet. Ask the school office to link it.</div></div>${linkForm}`;

  const [ttAll, eventsAll, sharedFiles, myLoans, myMsgs] = await Promise.all([
    q('timetable').catch(() => []),
    q('events').catch(() => []),
    q('files', { limit: 200 }).catch(() => []),
    q('loans', { where: [['borrowerUid', '==', uid()]] }).catch(() => []),
    isParent ? q('parentMessages', { where: [['parentUid', '==', uid()]] }).catch(() => []) : []
  ]);

  const panels = [];
  window.__portalCards = {};
  window.__portalNotes = {};

  for (const id of ids) {
    const st = await S.api.get(`${sch()}/students/${id}`);
    if (!st) { panels.push(`<div class="panel"><div class="err">Student record ${esc(id)} was not found.</div></div>`); continue; }
    const [scores, att, bills, pays, hw, rem, lnotes] = await Promise.all([
      q('scores', { where: [['studentId', '==', id], ['locked', '==', true]] }),
      q('attendance', { where: [['studentId', '==', id]], limit: 400 }),
      q('bills', { where: [['studentId', '==', id]] }),
      q('payments', { where: [['studentId', '==', id]] }),
      q('homework', { where: [['classId', '==', st.classId], ['status', '==', 'published']] }),
      q('remarks', { where: [['studentId', '==', id], ['approved', '==', true]] }),
      q('lessonNotes', { where: [['classId', '==', st.classId], ['status', '==', 'approved']] }).catch(() => [])
    ]);
    lnotes.forEach(n => { window.__portalNotes[n.id] = n; });
    const present = att.filter(a => a.status === 'present' || a.status === 'late').length, rate = att.length ? Math.round(present / att.length * 1000) / 10 : null;
    pays.forEach(p => { receipts[p.id] = { ...p, studentName: `${st.firstName} ${st.lastName}` }; });
    const sub = isStudent ? await q('submissions', { where: [['studentUid', '==', uid()]] }) : [];
    const ma = await Promise.all(hw.map(h => S.api.get(`${sch()}/modelAnswers/${h.id}`).catch(() => null)));

    // Term progression summary
    const termBuckets = new Map();
    for (const s of scores) {
      const k = `${s.session || ''} · T${s.term || 1}`;
      const arr = termBuckets.get(k) || [];
      arr.push(Number(s.percent ?? s.total ?? 0));
      termBuckets.set(k, arr);
    }
    const avgOverall = scores.length ? (scores.reduce((a, s) => a + Number(s.percent ?? s.total ?? 0), 0) / scores.length).toFixed(1) : '–';
    const curScores = scores.filter(s => s.session === S.school.currentSession && s.term === S.school.currentTerm);
    const compiled = compileClass(S.school.assessmentScheme || DEFAULT_SCHEME, curScores.map(r => ({ studentId: r.studentId, subjectId: r.subjectId, scores: r.scores, locked: r.locked })), [{ id, name: `${st.firstName} ${st.lastName}` }]);
    const okRem = rem.filter(r => r.session === S.school.currentSession && r.term === S.school.currentTerm);
    const clsRem = okRem.find(r => r.kind === 'class');
    window.__portalCards[id] = { st, row: compiled.rows[0] || null, att, clsRem, okRem, sn };

    const classTT = ttAll.filter(t => t.classId === st.classId).sort((a, b) => a.day - b.day || a.start - b.start);
    const classRes = sharedFiles.filter(f => (!f.classId || f.classId === st.classId) && !['school-logo', 'student-photo', 'teacher-photo', 'submission'].includes(f.category));
    const stPhoto = st.photoFileId
      ? `<img class="preview-thumb" data-drive-img="${esc(st.photoFileId)}" alt="${esc(st.firstName)}" hidden>`
      : (st.photoUrl && /^https:\/\//.test(st.photoUrl) ? `<img class="preview-thumb" src="${esc(st.photoUrl)}" alt="${esc(st.firstName)}">` : '');

    panels.push(`<section class="panel" aria-label="${esc(st.firstName)}">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
      <div style="display:flex;align-items:center;gap:10px">${stPhoto}<h2>${esc(st.firstName)} ${esc(st.lastName)} <span class="hint">${esc(st.admissionNo)} · ${esc(st.classId)}</span></h2></div>
      ${compiled.rows[0] ? `<button class="btn primary" data-act="portal-print-card" data-sid="${esc(id)}" type="button">Print report card</button>` : ''}
    </div>
    <div class="stats-grid"><div class="stat-card"><div class="stat-label">Attendance</div><div class="stat-value">${rate ?? '–'}${rate != null ? '%' : ''}</div></div><div class="stat-card"><div class="stat-label">Published results</div><div class="stat-value">${scores.length}</div></div><div class="stat-card"><div class="stat-label">Overall average</div><div class="stat-value">${avgOverall}${avgOverall !== '–' ? '%' : ''}</div></div><div class="stat-card"><div class="stat-label">Fee balance</div><div class="stat-value">${money(bills.reduce((a, b) => a + balance(b.netMinor, pays.filter(p => p.billId === b.id)), 0))}</div></div></div>
    <h3>Results</h3>${tableHTML(['Subject', 'Session', 'Term', 'Total', 'Grade', 'Remark'], scores.map(s => `<tr><td>${esc(sn[s.subjectId] || s.subjectId)}</td><td>${esc(s.session)}</td><td>${s.term}</td><td>${s.total}</td><td>${esc(s.grade)}</td><td>${esc(s.remark)}</td></tr>`), 'No published results yet.')}
    ${termBuckets.size > 1 ? `<h4>Term progression</h4>${tableHTML(['Session · Term', 'Subjects', 'Average %'], [...termBuckets.entries()].map(([k, arr]) => `<tr><td>${esc(k)}</td><td>${arr.length}</td><td>${(arr.reduce((x, y) => x + y, 0) / arr.length).toFixed(1)}%</td></tr>`))}` : ''}
    <h3>Teacher remarks</h3>${tableHTML(['Term', 'Comment', 'Principal'], rem.map(r => `<tr><td>${esc(r.session)} T${r.term}</td><td>${esc(r.text)}</td><td>${esc(r.principalRemark || '')}</td></tr>`), 'No approved remarks yet.')}
    <h3>Attendance (latest)</h3>${tableHTML(['Date', 'Status'], att.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8).map(a => `<tr><td>${esc(a.date)}</td><td>${statusPill(a.status === 'present' ? 'active' : a.status)}</td></tr>`), 'No attendance recorded yet.')}
    <h3>Homework</h3>${tableHTML(['Title', 'Due', 'Model answer', ''], hw.map((h, i) => {
      const mine = sub.filter(s => s.assignmentId === h.id), last = mine.sort((a, b) => b.submittedAt - a.submittedAt)[0];
      const hwMat = h.attachmentFileId ? `<div>${inlineFileChip({ id: h.attachmentFileId, name: h.attachmentName || 'Worksheet' })}</div>` : '';
      const subFile = last?.attachmentFileId ? `<div>${inlineFileChip({ id: last.attachmentFileId, name: last.attachmentName || 'My submission' })}</div>` : '';
      return `<tr><td>${esc(h.title)}<div class="hint">${esc(h.instructions || '')}</div>${hwMat}</td><td>${esc(fmtDate(h.dueAt))}</td><td>${ma[i] ? esc(ma[i].text) : '–'}</td><td>${isStudent ? (last && last.status !== 'returned' ? `${statusPill(last.status)}${last.score != null ? ` ${last.score}/${h.maxScore}` : ''}${last.feedback ? `<div class="hint">${esc(last.feedback)}</div>` : ''}${subFile}` : `<form data-form="hw-submit" data-custom-validation class="inline-form" novalidate><input type="hidden" name="hwId" value="${esc(h.id)}"><input type="hidden" name="sid" value="${esc(id)}"><div class="field"><label for="hw-${esc(h.id)}">Your answer</label><textarea id="hw-${esc(h.id)}" name="content"></textarea></div><div class="field"><label for="hwf-${esc(h.id)}">Or attach file (Drive)</label><input id="hwf-${esc(h.id)}" name="attachment" type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" ${gwReady ? '' : 'disabled'}></div><button class="btn primary" type="submit">Submit</button></form>${last?.feedback ? `<div class="hint">Returned: ${esc(last.feedback)}</div>` : ''}`) : ''}</td></tr>`;
    }), 'No homework right now.')}
    <h3>Learning materials</h3>${tableHTML(['Topic', 'Subject', 'Week', 'Attachment', ''], lnotes.map(n => `<tr><td>${esc(n.content?.topic)}</td><td>${esc(n.content?.subject || '')}</td><td>${esc(n.content?.week)}</td><td>${n.attachmentFileId ? inlineFileChip({ id: n.attachmentFileId, name: n.attachmentName || 'Attachment' }) : '–'}</td><td><button class="btn" data-act="note-portal-view" data-id="${esc(n.id)}" type="button">Read / print</button></td></tr>`), 'No lesson notes shared yet.')}
    <h3>Shared resources</h3>${tableHTML(['Resource', 'Type', 'Access'], classRes.map(f => `<tr><td>${esc(f.title || f.name)}</td><td>${esc(f.category)}</td><td>${inlineFileChip(f)}</td></tr>`), 'No shared files yet.')}
    <h3>Class &amp; exam timetable</h3>${tableHTML(['Day', 'Time', 'Subject', 'Type', 'Room'], classTT.map(t => `<tr><td>${DAYS[t.day] || t.day}</td><td>${hm(t.start)}–${hm(t.end)}</td><td>${esc(sn[t.subjectId] || t.subjectId)}</td><td>${statusPill(t.kind || 'lesson')}</td><td>${esc(t.room || '–')}</td></tr>`), 'No timetable entries for this class yet.')}
    <h3>Fees</h3>${tableHTML(['Bill', 'Net', 'Paid', 'Balance'], bills.map(b => { const p = pays.filter(x => x.billId === b.id); return `<tr><td>${esc(b.structureName)} ${esc(b.session)} T${b.term}</td><td>${money(b.netMinor)}</td><td>${money(b.netMinor - balance(b.netMinor, p))}</td><td>${money(balance(b.netMinor, p))}</td></tr>`; }), 'No bills yet.')}
    ${tableHTML(['Receipt', 'Amount', 'Date', ''], pays.map(p => `<tr><td>${esc(p.receiptNo)}</td><td>${money(p.amountMinor)}</td><td>${esc(fmtDate(p.at))}</td><td><button class="btn" data-act="print-receipt" data-id="${esc(p.id)}" type="button">Print</button></td></tr>`), 'No payments yet.')}
    ${st.qrId ? `<h3>Digital ID</h3><div class="id-card" style="display:inline-block;border:1px solid var(--line);border-radius:12px;padding:14px;background:#fff;color:#102a56;max-width:260px"><strong>${esc(S.school.name)}</strong><div>${esc(st.firstName)} ${esc(st.lastName)}</div><div class="hint">${esc(st.admissionNo)} · ${esc(st.classId)}</div>${qrSVG(st.qrId, { size: 140, label: 'ID card QR code' })}</div>` : ''}</section>`);
  }

  const extra = `
    <div class="panel"><h2>Upcoming school events</h2>${tableHTML(['Date', 'Event', 'Type'], eventsAll.sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(0, 12).map(e => `<tr><td>${esc(e.date)}</td><td>${esc(e.title)}</td><td>${statusPill(e.type)}</td></tr>`), 'No upcoming events.')}</div>
    <div class="panel"><h2>My library loans</h2>${tableHTML(['Book', 'Borrowed', 'Due', 'Status'], myLoans.map(l => `<tr><td>${esc(l.bookTitle || l.bookId)}</td><td>${esc(fmtDate(l.borrowedAt))}</td><td>${esc(fmtDate(l.dueAt))}</td><td>${l.returnedAt ? statusPill('returned') : statusPill(l.dueAt < Date.now() ? 'overdue' : 'on loan')}</td></tr>`), 'No library loans recorded for your account.')}</div>
    ${isParent ? `<div class="panel"><h2>Messages with school &amp; teachers</h2><form data-form="parent-msg" class="inline-form" novalidate>${field('Regarding student', 'studentId', { options: ids.map(i => [i, i]) })}${field('Subject', 'subject')}${field('Message', 'body', { type: 'textarea' })}<button class="btn primary" type="submit">Send message</button></form>${myMsgs.length ? myMsgs.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map(m => `<article style="padding:10px 0;border-bottom:1px solid var(--line)"><strong>${esc(m.subject)}</strong> <span class="hint">(${esc(m.studentId)} · ${esc(fmtDate(m.createdAt))})</span><div>${esc(m.body)}</div>${(m.replies || []).map(r => `<div class="hint" style="margin-top:4px;padding-left:10px;border-left:2px solid var(--line)"><strong>${esc(r.byRole || 'Staff')}:</strong> ${esc(r.text)}</div>`).join('')}</article>`).join('') : '<p class="hint">No messages yet.</p>'}</div>` : ''}
    ${linkForm}`;

  return heading(isStudent ? 'My portal' : 'My children', 'Official school records, homework, resources, timetable and report cards.') + panels.join('') + extra;
};

Object.assign(ACT, {
  async 'portal-print-card'(el) {
    const bundle = window.__portalCards?.[el.dataset.sid];
    if (!bundle?.row) throw new Error('No published results available for report card.');
    const sc = S.school, scheme = sc.assessmentScheme || DEFAULT_SCHEME;
    let photoSrc = '', logoSrc = '';
    if (bundle.st.photoFileId) try { photoSrc = (await getProtectedFileBlobUrl(bundle.st.photoFileId)).url; } catch {}
    if (sc.logoFileId) try { logoSrc = (await getProtectedFileBlobUrl(sc.logoFileId)).url; } catch {}
    document.querySelector('#printArea').innerHTML = reportCardHTML(sc, bundle.row, {
      classTeacher: bundle.clsRem?.text || '',
      principal: bundle.clsRem?.principalRemark || '',
      photoUrl: bundle.st.photoUrl,
      photoSrc,
      logoSrc,
      ratings: bundle.clsRem?.ratings,
      attendance: { present: bundle.att.filter(a => a.status !== 'absent').length, total: bundle.att.length },
      promotion: bundle.row.average >= (sc.promotionRule?.minAverage ?? 40) ? 'Eligible for promotion' : 'Repeat recommended (final decision by the school)',
      subjectNames: bundle.sn,
      subjectRemarks: Object.fromEntries(bundle.okRem.filter(r => r.kind === 'subject').map(r => [r.subjectId, r.text])),
      gradeKey: scheme.grades,
      session: sc.currentSession,
      term: sc.currentTerm
    });
    window.print();
  },
  'note-portal-view'(el) {
    const n = window.__portalNotes?.[el.dataset.id]; if (!n) return;
    const html = `<article class="report-card"><h1>Lesson note</h1><table>${Object.entries(NOTE_LABELS).map(([k, l]) => `<tr><th>${esc(l)}</th><td style="white-space:pre-wrap">${esc(n.content?.[k] || '')}</td></tr>`).join('')}</table></article>`;
    document.querySelector('#printArea').innerHTML = html;
    openModal(n.content?.topic || 'Lesson note', html + '<div class="inline-form" style="margin-top:12px"><button class="btn primary" type="button" data-act="print-modal-area">Print</button></div>');
  },
  'print-modal-area'() { window.print(); }
});

FORM['hw-submit'] = async f => {
  guard(); const hwId = f.elements.hwId.value, sidv = f.elements.sid.value, h = await S.api.get(`${base('homework')}/${hwId}`), mine = await q('submissions', { where: [['assignmentId', '==', hwId], ['studentUid', '==', uid()]] });
  const text = f.elements.content.value.trim();
  const attFile = f.elements.attachment?.files?.[0];
  let attachmentFileId = '', attachmentName = '';
  if (attFile) {
    const up = await uploadFileToDrive(attFile, { category: 'submission', module: 'homework', entityId: hwId, classId: h.classId, subjectId: h.subjectId, studentId: sidv, audience: ['subjectTeacher', 'classTeacher', 'headOfDepartment'] }, { dedupe: 'reuse' });
    attachmentFileId = up.id; attachmentName = up.name;
  }
  const contentText = text || (attachmentName ? `Attached file: ${attachmentName}` : '');
  const returnedPrev = mine.find(s => s.status === 'returned');
  if (returnedPrev) {
    if (!contentText) throw new Error('Write your answer or attach a file first.');
    await S.api.update(`${base('submissions')}/${returnedPrev.id}`, { content: contentText, attachmentFileId, attachmentName, status: 'submitted', submittedAt: Date.now(), late: Date.now() > h.dueAt });
    toast('Updated submission sent.'); refresh(); return;
  }
  const sub = HW.submit(h, mine, { id: sidv }, contentText, Date.now()); if (!sub.content) throw new Error('Write your answer or attach a file first.');
  await S.api.create(`${base('submissions')}/${hwId}_${uid()}_${mine.length + 1}`, { ...sub, tenantId: sid(), studentUid: uid(), teacherUid: h.teacherUid, attachmentFileId, attachmentName, score: null }, { serverTime: ['serverAt'] });
  toast(sub.late ? 'Submitted (late).' : 'Homework submitted.'); refresh();
};

FORM['parent-claim-code'] = async f => {
  guard(); const code = f.elements.code.value.trim().toUpperCase(); if (!code) throw new Error('Enter a parent link code.');
  const inv = await S.api.get(`${base('parentInvites')}/${code}`);
  if (!inv || inv.used) throw new Error('That link code is invalid or already used.');
  if (inv.email && inv.email !== String(S.user.email).toLowerCase()) throw new Error('This link code was issued to another email address.');
  const linked = [...new Set([...(S.member.linkedStudentIds || []), inv.studentId])];
  await S.api.commit([
    S.api.write(`${base('members')}/${uid()}`, { linkedStudentIds: linked, lastInviteCode: code }, { mask: ['linkedStudentIds', 'lastInviteCode'] }),
    S.api.write(`${base('parentInvites')}/${code}`, { used: true, usedBy: uid() }, { mask: ['used', 'usedBy', 'usedAt'], serverTime: ['usedAt'] })
  ]);
  S.member.linkedStudentIds = linked;
  await audit('parent.claim-child', inv.studentId);
  toast('Child linked to your account.'); refresh();
};

FORM['parent-msg'] = async f => {
  guard(); const studentId = f.elements.studentId.value, subject = f.elements.subject.value.trim(), body = f.elements.body.value.trim();
  const st = await S.api.get(`${sch()}/students/${studentId}`).catch(() => null);
  await S.api.create(`${base('parentMessages')}/${rid()}`, {
    tenantId: sid(), senderUid: uid(), parentUid: uid(), parentEmail: S.user.email,
    studentId, classId: st?.classId || '', subject, body, status: 'open', replies: []
  }, { serverTime: ['createdAt'] });
  await audit('parent.message', studentId);
  toast('Message sent to the school.'); refresh();
};

// ===================== Lesson notes =====================
const NOTE_LABELS = { subject: 'Subject', class: 'Class', topic: 'Topic', subtopic: 'Subtopic', week: 'Week', date: 'Date', duration: 'Duration', objectives: 'Learning objectives', previousKnowledge: 'Previous knowledge', materials: 'Instructional materials', introduction: 'Introduction', presentation: 'Lesson presentation', teacherActivities: 'Teacher activities', studentActivities: 'Student activities', evaluation: 'Evaluation', summary: 'Summary', assignment: 'Assignment', references: 'References' };
const SHORT = new Set(['topic', 'subtopic', 'week', 'date', 'duration']);
VIEWS.notes = async () => {
  const mineOnly = !reviewer(); const [classes, subjects] = await Promise.all([scoped(), subjList()]);
  const list = mineOnly ? await q('lessonNotes', { where: [['teacherUid', '==', uid()]] }) : await q('lessonNotes', { where: [['status', '==', 'submitted']] });
  const own = reviewer() && allowed('notes.write') ? await q('lessonNotes', { where: [['teacherUid', '==', uid()]] }) : [];
  window.__notes = Object.fromEntries([...list, ...own].map(n => [n.id, n]));
  const gwReady = !!driveGatewayUrl();
  const rows = [...new Map([...list, ...own].map(n => [n.id, n])).values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).map(n => `<tr><td>${esc(n.content?.topic)}${n.attachmentFileId ? `<div>${inlineFileChip({ id: n.attachmentFileId, name: n.attachmentName || 'Attachment' })}</div>` : ''}</td><td>${esc(n.content?.class)}</td><td>${esc(n.content?.week)}</td><td>${statusPill(n.status)}</td><td>${n.teacherUid === uid() && ['draft', 'rejected', 'revision-requested'].includes(n.status) ? `<button class="btn" data-act="note-edit" data-id="${esc(n.id)}" type="button">Edit</button> ` : ''}<button class="btn" data-act="note-print" data-id="${esc(n.id)}" type="button">View / print</button> <button class="btn" data-act="note-revisions" data-id="${esc(n.id)}" type="button">History (${(n.revisions || []).length})</button>${reviewer() && n.status === 'submitted' && n.teacherUid !== uid() ? ` <button class="btn primary" data-act="note-review" data-to="approved" data-id="${esc(n.id)}" type="button">Approve</button> <button class="btn" data-act="note-review" data-to="revision-requested" data-id="${esc(n.id)}" type="button">Request changes</button> <button class="btn" data-act="note-review" data-to="rejected" data-id="${esc(n.id)}" type="button">Reject</button>` : ''}</td></tr>`);
  const form = allowed('notes.write') ? `<div class="panel"><h2 id="note-form-title">New lesson note</h2><form data-form="note-save" data-custom-validation novalidate><input type="hidden" name="id" value=""><div class="inline-form">${field('Class', 'classId', { options: classes.map(c => [c.id, c.name]) })}${field('Subject', 'subjectId', { options: subjects.map(s => [s.id, s.name]) })}<button class="btn" type="button" data-act="ai-note-draft">Draft outline (teacher review required)</button></div><div class="inline-form">${Object.keys(NOTE_LABELS).filter(k => SHORT.has(k)).map(k => field(NOTE_LABELS[k], k, { required: !['subtopic'].includes(k), type: k === 'date' ? 'date' : 'text' })).join('')}</div>${Object.keys(NOTE_LABELS).filter(k => !SHORT.has(k) && !['subject', 'class'].includes(k)).map(k => field(NOTE_LABELS[k], k, { type: 'textarea', required: !['previousKnowledge', 'references'].includes(k) })).join('')}<div class="inline-form"><div class="field"><label for="f-noteFile">Supporting file attachment (Drive, optional)</label>${gwReady ? renderDropZone({ id: 'noteFile', inputName: 'attachment', label: 'Drop PDF/Slides/Doc or click to attach' }) : '<div class="hint">Drive gateway not configured.</div>'}</div></div><div class="inline-form"><button class="btn" type="submit" name="act" value="draft">Save draft</button><button class="btn primary" type="submit" name="act" value="submit">Submit for approval</button></div></form></div>` : '';
  return heading('Lesson notes', reviewer() ? 'Notes awaiting your review, plus your own' : 'Draft, submit and track your lesson notes') + `<div class="panel">${tableHTML(['Topic', 'Class', 'Week', 'Status', ''], rows, 'No lesson notes yet.')}<div id="note-view"></div></div>` + form;
};
const noteActor = () => ({ ...memberForCan(), uid: uid() });
FORM['note-save'] = async (f, btn) => {
  guard(); const act = btn?.value || 'draft', v = n => f.elements[n].value.trim(), label = n => f.elements[n].selectedOptions[0]?.textContent || '';
  const content = Object.fromEntries(Object.keys(NOTE_LABELS).map(k => [k, k === 'class' ? label('classId') : k === 'subject' ? label('subjectId') : v(k)]));
  const actor = noteActor(), id = v('id');
  let note; if (id) { const doc = window.__notes[id]; note = { ...doc, teacherId: doc.teacherUid }; if (['rejected', 'revision-requested'].includes(note.status)) note = LN.moveNote(note, 'draft', actor, can); note = LN.editNote(note, content, actor); } else note = { ...LN.createNote({ uid: uid(), tenantId: sid() }, content) };
  if (act === 'submit') note = LN.moveNote(note, 'submitted', actor, can);
  let attachmentFileId = id ? (window.__notes[id]?.attachmentFileId || '') : '', attachmentName = id ? (window.__notes[id]?.attachmentName || '') : '';
  const attFile = f.elements.attachment?.files?.[0];
  if (attFile) {
    const up = await uploadFileToDrive(attFile, { category: 'lesson-note', module: 'lesson-notes', classId: v('classId'), subjectId: v('subjectId'), audience: ['student', 'parent', 'subjectTeacher', 'classTeacher', 'headOfDepartment', 'principal'] }, { dedupe: 'reuse' });
    attachmentFileId = up.id; attachmentName = up.name;
  }
  const { teacherId, ...rest } = note; const nid = id || rid();
  const res = await writeSafe(S.api, `${base('lessonNotes')}/${nid}`, { ...rest, tenantId: sid(), teacherUid: uid(), classId: v('classId'), subjectId: v('subjectId'), attachmentFileId, attachmentName, term: S.school.currentTerm, session: S.school.currentSession || '' }, { serverTime: ['updatedAt'] });
  if (res.queued) return;
  await audit(act === 'submit' ? 'note.submit' : 'note.draft', nid); toast(act === 'submit' ? 'Lesson note submitted for approval.' : 'Draft saved.'); refresh();
};
Object.assign(ACT, {
  async 'ai-note-draft'() {
    const f = document.querySelector('form[data-form=note-save]');
    const topic = f.elements.topic.value.trim(); if (!topic) throw new Error('Enter a Topic first so the draft can be tailored.');
    const cls = f.elements.classId.selectedOptions[0]?.textContent || '', subj = f.elements.subjectId.selectedOptions[0]?.textContent || '';
    const res = await assistant.suggest('lessonNote', { topic, className: cls, subject: subj }, { uid: uid() });
    for (const [k, text] of Object.entries(res.draft)) if (f.elements[k] && !f.elements[k].value.trim()) f.elements[k].value = text;
    toast('Draft lesson outline inserted. Review and customize every field before submitting.');
  },
  'note-edit'(el) { const n = window.__notes[el.dataset.id], f = document.querySelector('form[data-form=note-save]'); f.elements.id.value = n.id; f.elements.classId.value = n.classId; f.elements.subjectId.value = n.subjectId; Object.keys(n.content).forEach(k => { if (f.elements[k] && !['class', 'subject'].includes(k)) f.elements[k].value = n.content[k]; }); document.querySelector('#note-form-title').textContent = 'Edit lesson note'; f.scrollIntoView(); },
  'note-print'(el) { const n = window.__notes[el.dataset.id], html = `<article class="report-card"><h1>Lesson note</h1><p>Status: ${esc(n.status)}</p><table>${Object.entries(NOTE_LABELS).map(([k, l]) => `<tr><th>${esc(l)}</th><td style="white-space:pre-wrap">${esc(n.content?.[k] || '')}</td></tr>`).join('')}</table>${(n.reviews || []).map(r => `<p><em>Review: ${esc(r.decision)}${r.comment ? ' – ' + esc(r.comment) : ''}</em></p>`).join('')}<p>Revisions kept: ${(n.revisions || []).length}</p></article>`; document.querySelector('#printArea').innerHTML = html; document.querySelector('#note-view').innerHTML = html; window.print(); },
  'note-revisions'(el) {
    const n = window.__notes[el.dataset.id]; if (!n) return;
    const revs = (n.revisions || []).slice().reverse().map((r, idx) => `<div style="padding:8px 0;border-bottom:1px solid var(--line)"><strong>Revision #${(n.revisions || []).length - idx}</strong> · ${esc(fmtDate(r.at))}<div class="hint">Topic: ${esc(r.content?.topic || '')} · Objectives: ${esc((r.content?.objectives || '').slice(0, 120))}</div></div>`).join('') || '<p class="hint">No saved revisions yet.</p>';
    const reviews = (n.reviews || []).map(r => `<li>${statusPill(r.decision)} ${esc(fmtDate(r.at))} ${r.comment ? '– ' + esc(r.comment) : ''}</li>`).join('') || '<li>No reviews yet.</li>';
    openModal(`History: ${n.content?.topic || 'Lesson note'}`, `<h3>Review trail</h3><ul>${reviews}</ul><h3>Revisions</h3>${revs}`);
  },
  async 'note-review'(el) { guard(); const to = el.dataset.to, doc = window.__notes[el.dataset.id], comment = to === 'approved' ? '' : (prompt('Reason / correction requested (the teacher will see this):') || ''); const note = LN.moveNote({ ...doc, teacherId: doc.teacherUid }, to, noteActor(), can, comment); const { teacherId, ...rest } = note; await S.api.update(`${base('lessonNotes')}/${doc.id}`, { status: rest.status, reviews: rest.reviews }); await audit('note.' + to, doc.id); toast(`Lesson note ${to.replace('-', ' ')}.`); refresh(); },
});

// ===================== Homework (teacher) =====================
VIEWS.homework = async () => {
  const [classes, subjects, list] = await Promise.all([scoped(), subjList(), q('homework', { where: [['teacherUid', '==', uid()]] })]);
  window.__hw = Object.fromEntries(list.map(h => [h.id, h]));
  const gwReady = !!driveGatewayUrl();
  return heading('Homework & assignments', 'Students and parents see published assignments in their portal.')
    + `<div class="panel"><form data-form="hw-add" class="inline-form" novalidate>${field('Title', 'title')}${field('Class', 'classId', { options: classes.map(c => [c.id, c.name]) })}${field('Subject', 'subjectId', { options: subjects.map(s => [s.id, s.name]) })}${field('Deadline', 'dueAt', { type: 'datetime-local' })}${field('Max score', 'maxScore', { type: 'number', value: 10, attrs: 'min="1"' })}${field('Instructions', 'instructions', { required: false })}<div class="field"><label for="f-hwFile">Attachment (Drive, optional)</label><input id="f-hwFile" name="attachment" type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.jpg,.jpeg,.png" ${gwReady ? '' : 'disabled'}></div><button class="btn primary" type="submit">Publish assignment</button></form></div>`
    + `<div class="panel">${tableHTML(['Title', 'Class', 'Due', 'Max', ''], list.map(h => `<tr><td>${esc(h.title)}${h.attachmentFileId ? `<div>${inlineFileChip({ id: h.attachmentFileId, name: h.attachmentName || 'Worksheet' })}</div>` : ''}</td><td>${esc(h.classId)}</td><td>${esc(fmtDate(h.dueAt))}</td><td>${h.maxScore}</td><td><button class="btn" data-act="hw-open" data-id="${esc(h.id)}" type="button">Submissions</button></td></tr>`), 'No assignments yet.')}<div id="hw-sub"></div></div>`;
};
FORM['hw-add'] = async f => {
  guard(); const v = n => f.elements[n].value.trim(), id = rid(); if (!v('classId') || !v('subjectId')) throw new Error('Choose a class and subject.');
  const due = new Date(v('dueAt')).getTime();
  let attachmentFileId = '', attachmentName = '';
  const att = f.elements.attachment?.files?.[0];
  if (att) {
    const up = await uploadFileToDrive(att, { category: 'homework', module: 'homework', entityId: id, classId: v('classId'), subjectId: v('subjectId'), audience: ['student', 'parent'] }, { dedupe: 'reuse' });
    attachmentFileId = up.id; attachmentName = up.name;
  }
  await S.api.create(`${base('homework')}/${id}`, { tenantId: sid(), teacherUid: uid(), title: v('title'), classId: v('classId'), subjectId: v('subjectId'), instructions: v('instructions'), dueAt: due, maxScore: Number(v('maxScore')), attachmentFileId, attachmentName, status: 'published' }, { serverTime: ['createdAt'] });
  await audit('homework.create', id); toast('Assignment published.'); refresh();
};
ACT['hw-open'] = async el => {
  const h = window.__hw[el.dataset.id], subs = await q('submissions', { where: [['assignmentId', '==', h.id]] }); window.__subs = Object.fromEntries(subs.map(s => [s.id, s])); window.__curhw = h;
  document.querySelector('#hw-sub').innerHTML = `<h3>${esc(h.title)}: submissions</h3>${tableHTML(['Student', 'Answer', 'Late', 'State', 'Mark'], subs.map(s => `<tr><td>${esc(s.studentId)}</td><td>${esc(s.content)}${s.attachmentFileId ? `<div>${inlineFileChip({ id: s.attachmentFileId, name: s.attachmentName || 'Submission file' })}</div>` : ''}</td><td>${s.late ? 'late' : ''}</td><td>${statusPill(s.status)}${s.score != null ? ` ${s.score}/${h.maxScore}` : ''}</td><td>${s.status === 'submitted' ? `<input class="grid-input" type="number" step="any" data-hwscore="${esc(s.id)}" aria-label="Score for ${esc(s.studentId)}"> <input class="grid-input" style="width:140px" data-hwfb="${esc(s.id)}" placeholder="Feedback" aria-label="Feedback"> <button class="btn" data-act="hw-mark" data-id="${esc(s.id)}" type="button">Mark</button> <button class="btn" data-act="hw-return" data-id="${esc(s.id)}" type="button">Return</button>` : ''}</td></tr>`), 'No submissions yet.')}<form data-form="hw-model" class="inline-form" novalidate>${field('Model answer (visible to the class once published)', 'text', { type: 'textarea' })}<button class="btn" type="submit">Publish model answer</button></form>`;
};
Object.assign(ACT, {
  async 'hw-mark'(el) { guard(); const s = window.__subs[el.dataset.id], h = window.__curhw, sc = document.querySelector(`[data-hwscore="${s.id}"]`).value; if (sc === '') throw new Error('Enter a score.'); const m = HW.mark(s, { ...h, teacherId: h.teacherUid }, Number(sc), document.querySelector(`[data-hwfb="${s.id}"]`).value, { uid: uid() }); await S.api.update(`${base('submissions')}/${s.id}`, { score: m.score, feedback: m.feedback || '', status: 'marked' }); toast('Marked.'); await ACT['hw-open']({ dataset: { id: h.id } }); },
  async 'hw-return'(el) { guard(); const s = window.__subs[el.dataset.id], fb = document.querySelector(`[data-hwfb="${s.id}"]`).value; const r = HW.returnForCorrection(s, fb); await S.api.update(`${base('submissions')}/${s.id}`, { status: r.status, feedback: r.feedback }); toast('Returned for correction.'); await ACT['hw-open']({ dataset: { id: window.__curhw.id } }); },
});
FORM['hw-model'] = async f => { guard(); const h = window.__curhw, text = f.elements.text.value.trim(); if (!text) throw new Error('Write the model answer.'); await S.api.set(`${base('modelAnswers')}/${h.id}`, { tenantId: sid(), classId: h.classId, text }, { serverTime: ['publishedAt'] }); toast('Model answer published.'); };

// ===================== Remarks =====================
const TEMPLATES = ['Excellent performance; keep it up.', 'Good effort. More consistent revision will lift results further.', 'Needs to pay closer attention in class and complete assignments on time.', 'Polite, cooperative and a positive influence in class.'];
const DETAILS = [['performance', 'Academic performance'], ['behaviour', 'Behaviour'], ['participation', 'Participation'], ['attendance', 'Attendance'], ['homework', 'Homework'], ['strengths', 'Strengths'], ['improvement', 'Needs improvement'], ['recommendation', 'Recommendations']];
VIEWS.remarks = async () => {
  const [classes, subjects] = await Promise.all([scoped(), subjList()]);
  return heading('Student remarks', `Session ${S.school.currentSession || 'not set'} · Term ${S.school.currentTerm}. Teacher remarks are approved before they appear on report cards.`) + `<div class="panel"><form data-form="remarks-load" class="inline-form" novalidate>${field('Class', 'classId', { options: classes.map(c => [c.id, c.name]) })}${field('Remark type', 'subjectId', { options: [['', 'General (class teacher)'], ...subjects.map(s => [s.id, s.name])], required: false })}<button class="btn primary" type="submit">Load</button></form><div id="remark-sheet"></div></div>`;
};
FORM['remarks-load'] = async f => {
  const classId = f.elements.classId.value, subjectId = f.elements.subjectId.value, sc = S.school, tpl = S.school.remarkTemplates?.length ? S.school.remarkTemplates : TEMPLATES;
  if (!sc.currentSession) throw new Error('Ask an administrator to set the academic session first.');
  const [stu, ex] = await Promise.all([studentsFor(classId), q('remarks', { where: [['classId', '==', classId], ['term', '==', sc.currentTerm], ['session', '==', sc.currentSession]] })]);
  window.__remk = { classId, subjectId, ex: Object.fromEntries(ex.filter(r => (r.subjectId || '') === subjectId).map(r => [r.studentId, r])) };
  const principal = allowed('results.publish');
  document.querySelector('#remark-sheet').innerHTML = `<form data-form="remarks-save" data-custom-validation novalidate>${stu.map(s => { const r = window.__remk.ex[s.id]; return `<div class="panel" data-rsid="${esc(s.id)}"><strong>${esc(s.firstName)} ${esc(s.lastName)}</strong> ${r ? statusPill(r.approved ? 'approved' : 'pending') : ''}<div class="inline-form"><div class="field"><label>Template</label><select data-tpl>${['', ...tpl].map(t => `<option value="${esc(t)}">${esc(t || 'Choose a template…')}</option>`).join('')}</select></div>${!r?.approved ? `<button class="btn" type="button" data-act="ai-remark-draft" data-name="${esc(s.firstName + ' ' + s.lastName)}">Draft phrasing (review required)</button>` : ''}</div><div class="field"><label>Comment</label><textarea name="text" ${r?.approved && !principal ? 'disabled' : ''}>${esc(r?.text || '')}</textarea></div><details><summary>Detailed remarks${subjectId ? '' : ' and behavioural / skills ratings'}</summary>${subjectId ? '' : `<div class="inline-form">${TRAITS.map(t => `<div class="field"><label>${t}</label><select name="rt_${t}"><option value="">–</option>${[1, 2, 3, 4, 5].map(n => `<option ${r?.ratings?.[t] === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div>`).join('')}</div>`}<div class="inline-form">${DETAILS.map(([k, l]) => `<div class="field"><label>${l}</label><input name="d_${k}" value="${esc(r?.details?.[k] || '')}" ${r?.approved && !principal ? 'disabled' : ''}></div>`).join('')}</div></details>${principal ? `<div class="field"><label>Principal's remark</label><input name="principal" value="${esc(r?.principalRemark || '')}"></div>${r && !r.approved ? `<button class="btn" type="button" data-act="remark-approve" data-sid="${esc(s.id)}">Approve</button>` : ''}` : ''}</div>`; }).join('') || '<div class="empty-state">No students in this class.</div>'}${stu.length ? '<button class="btn primary" type="submit">Save remarks</button>' : ''}</form>`;
};
document.addEventListener('change', e => { if (e.target.matches('[data-tpl]') && e.target.value) e.target.closest('[data-rsid]').querySelector('[name=text]').value = e.target.value; });
FORM['remarks-save'] = async f => {
  guard(); const { classId, subjectId, ex } = window.__remk, sc = S.school; let n = 0;
  for (const box of f.querySelectorAll('[data-rsid]')) {
    const id = box.dataset.rsid, text = box.querySelector('[name=text]').value.trim(), old = ex[id]; if (!text && !old) continue; if (old?.approved && !allowed('results.publish')) continue;
    const details = Object.fromEntries(DETAILS.map(([k]) => [k, box.querySelector(`[name=d_${k}]`).value.trim()]).filter(([, v]) => v)); const pr = box.querySelector('[name=principal]'), ratings = Object.fromEntries(TRAITS.map(t => [t, Number(box.querySelector(`[name=rt_${t}]`)?.value || 0)]).filter(([, n]) => n));
    const path = `${base('remarks')}/${docId(`${sc.currentSession}_${sc.currentTerm}_${classId}_${id}_${subjectId || 'class'}`)}`;
    if (old && allowed('results.publish') && old.teacherUid !== uid()) { await S.api.update(path, { principalRemark: pr?.value.trim() || '' }); } else await S.api.set(path, { tenantId: sid(), studentId: id, classId, subjectId, kind: subjectId ? 'subject' : 'class', session: sc.currentSession, term: sc.currentTerm, text, details, ratings, principalRemark: old?.principalRemark || '', teacherUid: old?.teacherUid || uid(), approved: false, history: old?.history || [] }, { serverTime: ['updatedAt'] }); n++;
  }
  await audit('remarks.save', classId, { n }); toast(`${n} remark(s) saved.`); await FORM['remarks-load'](document.querySelector('form[data-form=remarks-load]'));
};
Object.assign(ACT, {
  async 'ai-remark-draft'(el) {
    const box = el.closest('[data-rsid]');
    const d = await assistant.suggest('reportComment', { studentName: el.dataset.name, className: window.__remk?.classId }, { uid: uid() });
    box.querySelector('[name=text]').value = acceptDraft(d, { uid: uid() }, d.draft).draft;
    toast('Draft comment inserted. Review and personalize before saving.');
  },
  async 'remark-approve'(el) { guard(); const { ex } = window.__remk, r = ex[el.dataset.sid], box = el.closest('[data-rsid]'); await S.api.update(`${base('remarks')}/${r.id}`, { approved: true, approvedBy: uid(), principalRemark: box.querySelector('[name=principal]').value.trim(), history: [...(r.history || []), { at: Date.now(), by: uid(), text: r.text }] }); await audit('remark.approve', r.id); toast('Remark approved.'); await FORM['remarks-load'](document.querySelector('form[data-form=remarks-load]')); },
});
