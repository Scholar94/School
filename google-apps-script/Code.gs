/**
 * ScholarSuite Drive gateway v3: Firebase-authenticated, tenant-scoped, quota-aware uploads.
 * Deploy as a Web App, "Execute as: Me", access "Anyone" (the Firebase ID token is the credential).
 * Script Properties: ROOT_FOLDER_ID, FIREBASE_WEB_API_KEY, FIREBASE_PROJECT_ID, ALLOWED_PARENT_ORIGINS (comma-separated exact origins, e.g. https://scholar94.github.io).
 * Optional: MAX_UPLOAD_MB (default 4, hard cap 20), DEFAULT_SCHOOL_QUOTA_MB (default 500), QUOTA_MB_<schoolId>.
 * Quotas: Apps Script has daily URL-fetch, runtime and Drive-write limits that differ by account type. Check Google's current quota page.
 */
var RESPONSE_NONCE_ = '';
var RESPONSE_ORIGIN_ = '';
var UPLOAD_ROLES_ = [
  'schoolAdmin', 'principal', 'vicePrincipal', 'headOfDepartment',
  'classTeacher', 'subjectTeacher', 'examOfficer', 'librarian',
  'bursar', 'accountant', 'receptionist'
];
var ALLOWED_ = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png'
};

function doPost(e) {
  var lock = LockService.getScriptLock(), locked = false;
  try {
    locked = lock.tryLock(10000);
    if (!locked) throw new Error('Upload service is busy; retry shortly');
    var raw = e && e.parameter && e.parameter.payload ? e.parameter.payload : ((e && e.postData && e.postData.contents) || '{}');
    var body = JSON.parse(raw);
    RESPONSE_NONCE_ = String(body.requestNonce || '');
    RESPONSE_ORIGIN_ = validateParentOrigin_(body.parentOrigin);
    var user = verifyFirebaseToken_(body.idToken);
    var schoolId = cleanId_(body.schoolId, 'schoolId');
    var m = verifyMembership_(schoolId, user.localId, body.idToken);
    if (!m.active) throw new Error('School membership is inactive');
    if (body.action === 'download' || body.action === 'delete') {
      return json_(handleFileAction_(body, schoolId));
    }

    var category = String(body.category || 'other');
    var studentSubmissionOk = m.role === 'student' && category === 'submission';
    if (UPLOAD_ROLES_.indexOf(m.role) < 0 && !studentSubmissionOk && m.permissions.uploadFiles !== true) {
      throw new Error('Your school role does not have upload permission');
    }

    var props = PropertiesService.getScriptProperties();
    var rootId = props.getProperty('ROOT_FOLDER_ID');
    if (!rootId) throw new Error('Drive root folder is not configured');
    var maxMB = Math.min(Number(props.getProperty('MAX_UPLOAD_MB')) || 4, 20);
    var name = String(body.name || 'upload').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 150);
    var ext = (name.split('.').pop() || '').toLowerCase();
    if (!ALLOWED_[ext]) throw new Error('File type is not allowed');
    var mime = ALLOWED_[ext];
    if (body.mimeType && body.mimeType !== mime && !(ext === 'jpg' && body.mimeType === 'image/jpeg')) {
      throw new Error('File content type does not match its extension');
    }

    var encoded = String(body.base64 || '');
    if (!encoded) throw new Error('File is missing');
    if (encoded.length > maxMB * 1024 * 1024 * 1.4) throw new Error('File exceeds the ' + maxMB + ' MB upload limit');
    var bytes = Utilities.base64Decode(encoded);
    if (bytes.length > maxMB * 1024 * 1024) throw new Error('File exceeds the ' + maxMB + ' MB upload limit');
    validateImageSignature_(bytes, mime);

    var hash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes)
      .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); })
      .join('');
    if (body.sha256 && String(body.sha256).toLowerCase() !== hash) {
      throw new Error('File integrity check failed; retry the upload');
    }

    var quotaBytes = (Number(props.getProperty('QUOTA_MB_' + schoolId)) || Number(props.getProperty('DEFAULT_SCHOOL_QUOTA_MB')) || 500) * 1024 * 1024;
    var used = Number(props.getProperty('USAGE_' + schoolId)) || 0;
    if (used + bytes.length > quotaBytes) throw new Error('School storage quota exceeded');

    var segments = buildFolderSegments_(schoolId, user.localId, body);
    var folder = DriveApp.getFolderById(rootId);
    segments.forEach(function (seg, idx) {
      folder = getOrCreateFolder_(folder, idx <= 1 ? seg : safeFolderName_(seg));
    });

    var file = folder.createFile(Utilities.newBlob(bytes, mime, name));
    file.setDescription('ScholarSuite | school=' + schoolId + ' | category=' + safeFolderName_(category) + ' | uploader=' + user.localId + ' | sha256=' + hash);
    props.setProperty('USAGE_' + schoolId, String(used + bytes.length));

    return json_({
      ok: true,
      fileId: file.getId(),
      folderId: folder.getId(),
      folderPath: segments.join('/'),
      name: file.getName(),
      mimeType: mime,
      size: bytes.length,
      sha256: hash,
      createdAt: file.getDateCreated().toISOString(),
      schoolId: schoolId,
      uploaderUid: user.localId,
      usedBytes: used + bytes.length,
      quotaBytes: quotaBytes
    });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    if (locked) { try { lock.releaseLock(); } catch (ignored) {} }
  }
}

function validateImageSignature_(bytes, mime) {
  if (mime !== 'image/png' && mime !== 'image/jpeg') return;
  var isPng = bytes.length >= 8 && (bytes[0] & 255) === 137 && (bytes[1] & 255) === 80 && (bytes[2] & 255) === 78 && (bytes[3] & 255) === 71 && (bytes[4] & 255) === 13 && (bytes[5] & 255) === 10 && (bytes[6] & 255) === 26 && (bytes[7] & 255) === 10;
  var isJpeg = bytes.length >= 3 && (bytes[0] & 255) === 255 && (bytes[1] & 255) === 216 && (bytes[2] & 255) === 255;
  if ((mime === 'image/png' && !isPng) || (mime === 'image/jpeg' && !isJpeg)) {
    throw new Error('Image content does not match its declared JPEG/PNG type');
  }
}

function buildFolderSegments_(schoolId, uid, body) {
  var cat = String(body.category || 'other');
  var session = safeFolderName_(body.session || 'Unassigned Session');
  var term = safeFolderName_(body.term || 'General Term');
  var cls = safeFolderName_(body.className || 'All Classes');
  var sub = safeFolderName_(body.subject || 'General Subject');
  if (cat === 'school-logo' || cat === 'school-profile') return ['SCHOOLS', schoolId, 'SCHOOL PROFILE'];
  if (cat === 'student-photo') return ['SCHOOLS', schoolId, 'STUDENTS', safeFolderName_(body.studentId || uid)];
  if (cat === 'teacher-photo') return ['SCHOOLS', schoolId, 'TEACHERS', safeFolderName_(body.teacherUid || uid)];
  if (cat === 'lesson-note') return ['SCHOOLS', schoolId, 'ACADEMIC SESSIONS', session, term, 'LESSON NOTES', cls, sub];
  if (cat === 'homework') return ['SCHOOLS', schoolId, 'ACADEMIC SESSIONS', session, term, 'ASSIGNMENTS', cls, sub];
  if (cat === 'submission') return ['SCHOOLS', schoolId, 'ACADEMIC SESSIONS', session, term, 'STUDENT SUBMISSIONS', cls, sub, safeFolderName_(body.studentId || uid)];
  if (cat === 'exam-material') return ['SCHOOLS', schoolId, 'ACADEMIC SESSIONS', session, term, 'EXAMINATIONS', cls, sub];
  if (cat === 'question-image') return ['SCHOOLS', schoolId, 'QUESTION BANK', sub];
  if (cat === 'result-doc') return ['SCHOOLS', schoolId, 'RESULTS', session, term, cls];
  if (cat === 'financial') return ['SCHOOLS', schoolId, 'FINANCIAL DOCUMENTS', session, term];
  if (cat === 'certificate') return ['SCHOOLS', schoolId, 'CERTIFICATES'];
  return ['SCHOOLS', schoolId, 'OTHER DOCUMENTS', safeFolderName_(cat)];
}

function verifyFirebaseToken_(idToken) {
  if (!idToken) throw new Error('Firebase ID token required');
  var apiKey = PropertiesService.getScriptProperties().getProperty('FIREBASE_WEB_API_KEY');
  if (!apiKey) throw new Error('FIREBASE_WEB_API_KEY is not configured');
  var response = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(apiKey), {
    method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: idToken }), muteHttpExceptions: true
  });
  if (response.getResponseCode() !== 200) throw new Error('Firebase token verification failed');
  var data = JSON.parse(response.getContentText());
  if (!data.users || !data.users.length || data.users[0].disabled) throw new Error('Firebase user is unavailable');
  return data.users[0];
}

function verifyMembership_(schoolId, uid, idToken) {
  var projectId = PropertiesService.getScriptProperties().getProperty('FIREBASE_PROJECT_ID');
  if (!projectId) throw new Error('FIREBASE_PROJECT_ID is not configured');
  var url = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(projectId) + '/databases/(default)/documents/schools/' + encodeURIComponent(schoolId) + '/members/' + encodeURIComponent(uid);
  var response = UrlFetchApp.fetch(url, { method: 'get', headers: { Authorization: 'Bearer ' + idToken }, muteHttpExceptions: true });
  if (response.getResponseCode() !== 200) throw new Error('No active membership found for this school');
  var f = (JSON.parse(response.getContentText()).fields || {});
  var permissions = {};
  if (f.permissions && f.permissions.mapValue && f.permissions.mapValue.fields) {
    Object.keys(f.permissions.mapValue.fields).forEach(function (k) {
      permissions[k] = f.permissions.mapValue.fields[k].booleanValue === true;
    });
  }
  return {
    active: !!(f.active && f.active.booleanValue === true),
    role: f.role && f.role.stringValue || '',
    permissions: permissions
  };
}

function getOrCreateFolder_(parent, name) {
  var found = parent.getFoldersByName(name);
  return found.hasNext() ? found.next() : parent.createFolder(name);
}
function cleanId_(value, label) {
  var v = String(value || '');
  if (!/^[A-Za-z0-9_-]{3,80}$/.test(v)) throw new Error('Invalid ' + label);
  return v;
}
function safeFolderName_(value) {
  return String(value || 'General').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 80) || 'General';
}
function json_(obj) {
  // Return through HtmlService so the GitHub Pages client can receive the result
  // via postMessage without reading Google's cross-origin ContentService redirect.
  var packet = {
    channel: 'scholarsuite-drive',
    nonce: RESPONSE_NONCE_,
    result: obj
  };
  var encoded = JSON.stringify(packet)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
  Logger.log('Drive gateway response: channel=%s noncePresent=%s ok=%s', packet.channel, !!packet.nonce, !!(obj && obj.ok));
  var html = '<!doctype html><html><head><meta charset="utf-8"></head><body><script>' +
    '(function(){var p=' + encoded + ';' +
    'try{window.parent.postMessage(p,' + JSON.stringify(RESPONSE_ORIGIN_) + ');}catch(e){}' +
    '})();' +
    '</script></body></html>';
  return HtmlService.createHtmlOutput(html)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function validateParentOrigin_(origin) {
  var configured = PropertiesService.getScriptProperties().getProperty('ALLOWED_PARENT_ORIGINS') || '';
  var allowed = configured.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
  var candidate = String(origin || '').trim();
  if (!candidate || allowed.indexOf(candidate) < 0) throw new Error('This ScholarSuite origin is not allowed. Configure ALLOWED_PARENT_ORIGINS in Apps Script properties.');
  return candidate;
}

/**
 * Download/delete use the CALLER's Firebase ID token against Firestore, so Firestore security rules (not this script) decide
 * whether the user may read or delete the file's metadata document. Only then is the Drive file returned or trashed.
 */
function handleFileAction_(body, schoolId) {
  var props = PropertiesService.getScriptProperties(), pid = props.getProperty('FIREBASE_PROJECT_ID');
  if (!pid) throw new Error('Firebase project is not configured');
  var url = 'https://firestore.googleapis.com/v1/projects/' + pid + '/databases/(default)/documents/schools/' + schoolId + '/files/' + encodeURIComponent(cleanId_(body.fileDocId, 'fileDocId'));
  var headers = { Authorization: 'Bearer ' + body.idToken };
  var res = UrlFetchApp.fetch(url, { method: 'get', headers: headers, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('You do not have access to this file');
  var fields = JSON.parse(res.getContentText()).fields || {};
  var driveId = fields.driveFileId && fields.driveFileId.stringValue;
  if (!driveId) throw new Error('File record is incomplete');
  var file = DriveApp.getFileById(driveId);
  if ((file.getDescription() || '').indexOf('school=' + schoolId + ' |') < 0) throw new Error('File does not belong to this school');
  if (body.action === 'download') {
    var blob = file.getBlob();
    if (blob.getBytes().length > 20 * 1024 * 1024) throw new Error('File is too large to download through the gateway');
    return { ok: true, base64: Utilities.base64Encode(blob.getBytes()), name: file.getName(), mimeType: blob.getContentType() };
  }
  var del = UrlFetchApp.fetch(url, { method: 'delete', headers: headers, muteHttpExceptions: true });
  if (del.getResponseCode() !== 200) throw new Error('You are not allowed to delete this file');
  var size = Number(fields.size && fields.size.integerValue) || 0, key = 'USAGE_' + schoolId;
  props.setProperty(key, String(Math.max(0, (Number(props.getProperty(key)) || 0) - size)));
  file.setTrashed(true);
  return { ok: true };
}
