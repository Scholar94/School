/**
 * ScholarSuite School-owned Drive connector (separate from the existing central gateway).
 * Deploy as Web App: Execute as Me; access Anyone. Firebase ID tokens are verified server-side.
 * Script Properties required:
 * OAUTH_CLIENT_ID, OAUTH_CLIENT_SECRET, FIREBASE_PROJECT_ID, FIREBASE_WEB_API_KEY
 * After deployment, set OAUTH_REDIRECT_URI to the exact /exec URL and add it to the OAuth client's
 * Authorized redirect URIs. Do not put secrets in source control.
 *
 * This connector is intentionally additive. It does not modify or replace the central Drive gateway.
 */
var SS_CONNECTOR_NONCE = '';
var SS_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email';

function doGet(e) {
  if (e && e.parameter && e.parameter.code && e.parameter.state) {
    return completeOAuth_(e.parameter.code, e.parameter.state);
  }
  return HtmlService.createHtmlOutput('ScholarSuite School Drive Connector is running.')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function doPost(e) {
  try {
    var raw = e && e.parameter && e.parameter.payload ? e.parameter.payload : ((e && e.postData && e.postData.contents) || '{}');
    var body = JSON.parse(raw);
    SS_CONNECTOR_NONCE = String(body.requestNonce || '');
    var action = String(body.action || '');
    if (action === 'connect-start') return response_(startOAuth_(body));
    if (action === 'connection-status') return response_(connectionStatus_(body));
    if (action === 'upload') return response_(uploadToSchoolDrive_(body));
    if (action === 'download') return response_(downloadFromSchoolDrive_(body));
    if (action === 'delete') return response_(deleteFromSchoolDrive_(body));
    throw new Error('Unsupported connector action');
  } catch (err) {
    return response_({ ok: false, error: String(err && err.message || err) });
  }
}

function startOAuth_(body) {
  var user = verifyFirebaseToken_(body.idToken);
  var schoolId = cleanId_(body.schoolId, 'schoolId');
  var member = verifyMembership_(schoolId, user.localId, body.idToken);
  if (!member.active || !['schoolAdmin', 'principal'].includes(member.role)) throw new Error('Only an active school administrator or principal can connect school storage.');
  var props = PropertiesService.getScriptProperties();
  var clientId = required_(props, 'OAUTH_CLIENT_ID');
  var redirect = required_(props, 'OAUTH_REDIRECT_URI');
  var state = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put('oauth_' + state, JSON.stringify({
    schoolId: schoolId, uid: user.localId, idToken: body.idToken, created: Date.now()
  }), 600);
  var url = 'https://accounts.google.com/o/oauth2/v2/auth?' + [
    'client_id=' + encodeURIComponent(clientId),
    'redirect_uri=' + encodeURIComponent(redirect),
    'response_type=code',
    'scope=' + encodeURIComponent('openid email ' + SS_DRIVE_SCOPE),
    'access_type=offline',
    'prompt=consent',
    'include_granted_scopes=true',
    'state=' + encodeURIComponent(state)
  ].join('&');
  return { ok: true, authUrl: url };
}

function completeOAuth_(code, state) {
  try {
    var cache = CacheService.getScriptCache(), key = 'oauth_' + String(state || '');
    var saved = cache.get(key);
    if (!saved) throw new Error('Connection request expired. Return to ScholarSuite and try again.');
    cache.remove(key);
    var ctx = JSON.parse(saved);
    var user = verifyFirebaseToken_(ctx.idToken);
    var member = verifyMembership_(ctx.schoolId, user.localId, ctx.idToken);
    if (user.localId !== ctx.uid || !member.active || !['schoolAdmin', 'principal'].includes(member.role)) throw new Error('School administrator verification failed.');
    var props = PropertiesService.getScriptProperties();
    var tokenResponse = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
      method: 'post', contentType: 'application/x-www-form-urlencoded',
      payload: {
        code: code,
        client_id: required_(props, 'OAUTH_CLIENT_ID'),
        client_secret: required_(props, 'OAUTH_CLIENT_SECRET'),
        redirect_uri: required_(props, 'OAUTH_REDIRECT_URI'),
        grant_type: 'authorization_code'
      },
      muteHttpExceptions: true
    });
    var token = JSON.parse(tokenResponse.getContentText() || '{}');
    if (tokenResponse.getResponseCode() !== 200 || !token.refresh_token) throw new Error(token.error_description || token.error || 'Google did not return a refresh token. Reconnect and approve access.');
    var profile = UrlFetchApp.fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: 'Bearer ' + token.access_token }, muteHttpExceptions: true
    });
    var account = JSON.parse(profile.getContentText() || '{}');
    var driveToken = token.access_token;
    var root = createOrFindFolder_(driveToken, 'ScholarSuite - ' + ctx.schoolId, '');
    var folderIds = { root: root.id };
    ['School Profile','Students','Teachers','Academic Sessions','Question Bank','Results','Financial Documents','Certificates','Other Documents'].forEach(function(name) {
      folderIds[name] = createOrFindFolder_(driveToken, name, root.id).id;
    });
    // Script Properties are server-side and not exposed to school users or the public app.
    props.setProperty('SCHOOL_DRIVE_' + ctx.schoolId, JSON.stringify({
      refreshToken: token.refresh_token,
      email: String(account.email || ''),
      accountId: String(account.id || ''),
      rootFolderId: root.id,
      folders: folderIds,
      connectedAt: new Date().toISOString(),
      connectedBy: ctx.uid
    }));
    return HtmlService.createHtmlOutput('<!doctype html><html><body><p>Google Drive connected to ScholarSuite. You may close this window and return to ScholarSuite.</p><script>try{if(window.opener)window.opener.postMessage({channel:"scholarsuite-school-drive",ok:true},"https://scholar94.github.io");}catch(e){}</script></body></html>')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  } catch (err) {
    var msg = String(err && err.message || err).replace(/[<>&]/g, '');
    var packet = JSON.stringify({ channel: 'scholarsuite-school-drive', ok: false, error: msg }).replace(/</g, '\\u003c');
    return HtmlService.createHtmlOutput('<!doctype html><html><body><p>ScholarSuite Drive connection failed: ' + msg + '</p><script>try{if(window.opener)window.opener.postMessage(' + packet + ',"https://scholar94.github.io");}catch(e){}</script></body></html>');
  }
}

function connectionStatus_(body) {
  var user = verifyFirebaseToken_(body.idToken), schoolId = cleanId_(body.schoolId, 'schoolId');
  var m = verifyMembership_(schoolId, user.localId, body.idToken);
  if (!m.active || !['schoolAdmin','principal'].includes(m.role)) throw new Error('Administrator access required.');
  var saved = PropertiesService.getScriptProperties().getProperty('SCHOOL_DRIVE_' + schoolId);
  if (!saved) return { ok: true, connected: false };
  var c = JSON.parse(saved);
  return { ok: true, connected: true, email: c.email || '', connectedAt: c.connectedAt || '' };
}

function uploadToSchoolDrive_(body) {
  var ctx = authorizeSchoolAction_(body);
  if (!['schoolAdmin','principal','vicePrincipal','headOfDepartment','classTeacher','subjectTeacher','examOfficer','librarian','bursar','accountant','receptionist'].includes(ctx.member.role) && !(ctx.member.permissions && ctx.member.permissions.uploadFiles === true)) throw new Error('Your school role does not have upload permission.');
  var bytes = Utilities.base64Decode(String(body.base64 || ''));
  if (!bytes.length || bytes.length > 20 * 1024 * 1024) throw new Error('File is empty or exceeds 20 MB.');
  var token = accessToken_(ctx.connection);
  var folderId = String(body.folderId || ctx.connection.rootFolderId);
  if (Object.values(ctx.connection.folders || {}).indexOf(folderId) === -1) throw new Error('The requested upload folder is not part of this school Drive.');
  var metadata = { name: safeName_(body.name), mimeType: String(body.mimeType || 'application/octet-stream'), parents: [folderId] };
  var boundary = 'ss_' + Utilities.getUuid().replace(/-/g, '');
  var bodyBytes = multipartBytes_(boundary, metadata, bytes);
  var res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,parents', {
    method: 'post', contentType: 'multipart/related; boundary=' + boundary,
    payload: bodyBytes, headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true
  });
  var data = JSON.parse(res.getContentText() || '{}');
  if (res.getResponseCode() < 200 || res.getResponseCode() >= 300) throw new Error(data.error && data.error.message || 'Google Drive upload failed.');
  return { ok: true, fileId: data.id, name: data.name, mimeType: data.mimeType, size: Number(data.size || bytes.length), sha256: String(body.sha256 || ''), folderId: folderId, store: 'school-google-drive' };
}

function downloadFromSchoolDrive_(body) {
  var ctx = authorizeSchoolAction_(body), token = accessToken_(ctx.connection);
  var fileRecord = verifyFileRecord_(ctx, body, false);
  var id = cleanDriveId_(fileRecord.driveFileId);
  var res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?alt=media', {
    headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) throw new Error('Could not download the file from the school Drive.');
  var blob = res.getBlob();
  if (blob.getBytes().length > 20 * 1024 * 1024) throw new Error('File is too large to download through the connector.');
  return { ok: true, base64: Utilities.base64Encode(blob.getBytes()), name: String(body.name || 'download'), mimeType: blob.getContentType() };
}

function deleteFromSchoolDrive_(body) {
  var ctx = authorizeSchoolAction_(body), token = accessToken_(ctx.connection);
  var fileRecord = verifyFileRecord_(ctx, body, true);
  var id = cleanDriveId_(fileRecord.driveFileId);
  var res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id), {
    method: 'delete', headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 204 && res.getResponseCode() !== 200) throw new Error('Google Drive did not allow deletion of this file.');
  var pid = required_(PropertiesService.getScriptProperties(), 'FIREBASE_PROJECT_ID');
  var docUrl = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(pid) + '/databases/(default)/documents/schools/' + encodeURIComponent(ctx.schoolId) + '/files/' + encodeURIComponent(cleanId_(body.fileDocId, 'fileDocId'));
  var delDoc = UrlFetchApp.fetch(docUrl, { method: 'delete', headers: { Authorization: 'Bearer ' + body.idToken }, muteHttpExceptions: true });
  if (delDoc.getResponseCode() !== 200) throw new Error('File was removed from Drive, but its ScholarSuite record could not be deleted. Contact your administrator.');
  return { ok: true };
}

function authorizeSchoolAction_(body) {
  var user = verifyFirebaseToken_(body.idToken), schoolId = cleanId_(body.schoolId, 'schoolId');
  var member = verifyMembership_(schoolId, user.localId, body.idToken);
  if (!member.active) throw new Error('School membership is inactive.');
  var connection = PropertiesService.getScriptProperties().getProperty('SCHOOL_DRIVE_' + schoolId);
  if (!connection) throw new Error('This school has not connected its Google Drive.');
  return { user: user, schoolId: schoolId, member: member, connection: JSON.parse(connection) };
}


function verifyFileRecord_(ctx, body, deleting) {
  var fileDocId = cleanId_(body.fileDocId, 'fileDocId');
  var pid = required_(PropertiesService.getScriptProperties(), 'FIREBASE_PROJECT_ID');
  var url = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(pid) + '/databases/(default)/documents/schools/' + encodeURIComponent(ctx.schoolId) + '/files/' + encodeURIComponent(fileDocId);
  var res = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + body.idToken }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('You do not have permission to access this file record.');
  var fields = JSON.parse(res.getContentText()).fields || {};
  var driveId = fields.driveFileId && fields.driveFileId.stringValue;
  if (!driveId || driveId !== String(body.driveFileId || driveId)) throw new Error('File record does not match the requested Drive file.');
  if (deleting && ctx.member.role !== 'schoolAdmin' && ctx.member.role !== 'principal' && (!fields.ownerUid || fields.ownerUid.stringValue !== ctx.user.localId)) throw new Error('Only the file owner or a school administrator can delete this file.');
  return { driveFileId: driveId };
}

function accessToken_(connection) {
  var props = PropertiesService.getScriptProperties();
  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post', contentType: 'application/x-www-form-urlencoded',
    payload: {
      client_id: required_(props, 'OAUTH_CLIENT_ID'),
      client_secret: required_(props, 'OAUTH_CLIENT_SECRET'),
      refresh_token: connection.refreshToken,
      grant_type: 'refresh_token'
    },
    muteHttpExceptions: true
  });
  var data = JSON.parse(res.getContentText() || '{}');
  if (res.getResponseCode() !== 200 || !data.access_token) throw new Error('School Google Drive authorisation expired. A school administrator must reconnect it.');
  return data.access_token;
}

function createOrFindFolder_(token, name, parentId) {
  var q = "mimeType='application/vnd.google-apps.folder' and name='" + name.replace(/'/g, "\\'") + "' and trashed=false";
  if (parentId) q += " and '" + parentId + "' in parents";
  var search = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files?q=' + encodeURIComponent(q) + '&fields=files(id,name)&pageSize=10', {
    headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true
  });
  var data = JSON.parse(search.getContentText() || '{}');
  if (search.getResponseCode() !== 200) throw new Error('Could not inspect the connected school Drive.');
  if (data.files && data.files.length) return data.files[0];
  var created = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
    method: 'post', contentType: 'application/json',
    payload: JSON.stringify({ name: name, mimeType: 'application/vnd.google-apps.folder', ...(parentId ? { parents: [parentId] } : {}) }),
    headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true
  });
  var folder = JSON.parse(created.getContentText() || '{}');
  if (created.getResponseCode() < 200 || created.getResponseCode() >= 300) throw new Error('Could not create ScholarSuite folders in the school Drive.');
  return folder;
}

function verifyFirebaseToken_(idToken) {
  if (!idToken) throw new Error('Firebase ID token required.');
  var key = required_(PropertiesService.getScriptProperties(), 'FIREBASE_WEB_API_KEY');
  var res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(key), {
    method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: idToken }), muteHttpExceptions: true
  });
  var data = JSON.parse(res.getContentText() || '{}');
  if (res.getResponseCode() !== 200 || !data.users || !data.users.length || data.users[0].disabled) throw new Error('Firebase sign-in verification failed.');
  return data.users[0];
}

function verifyMembership_(schoolId, uid, idToken) {
  var pid = required_(PropertiesService.getScriptProperties(), 'FIREBASE_PROJECT_ID');
  var url = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(pid) + '/databases/(default)/documents/schools/' + encodeURIComponent(schoolId) + '/members/' + encodeURIComponent(uid);
  var res = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + idToken }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('No active membership found for this school.');
  var f = (JSON.parse(res.getContentText()).fields || {});
  var perms = {};
  if (f.permissions && f.permissions.mapValue && f.permissions.mapValue.fields) Object.keys(f.permissions.mapValue.fields).forEach(function(k) { perms[k] = f.permissions.mapValue.fields[k].booleanValue === true; });
  return { active: !!(f.active && f.active.booleanValue), role: f.role && f.role.stringValue || '', permissions: perms };
}

function response_(obj) {
  var packet = { channel: 'scholarsuite-drive', nonce: SS_CONNECTOR_NONCE, result: obj };
  var encoded = JSON.stringify(packet).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
  return HtmlService.createHtmlOutput('<!doctype html><html><body><script>var p=' + encoded + ';try{window.parent.postMessage(p,"*")}catch(e){};try{window.top.postMessage(p,"*")}catch(e){}</script></body></html>')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function multipartBytes_(boundary, metadata, bytes) {
  var head = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(metadata) + '\r\n--' + boundary + '\r\nContent-Type: ' + metadata.mimeType + '\r\n\r\n';
  var tail = '\r\n--' + boundary + '--';
  return Utilities.newBlob(head).getBytes().concat(bytes, Utilities.newBlob(tail).getBytes());
}
function cleanId_(v, label) { var s = String(v || ''); if (!/^[A-Za-z0-9_-]{3,80}$/.test(s)) throw new Error('Invalid ' + label); return s; }
function cleanDriveId_(v) { var s = String(v || ''); if (!/^[A-Za-z0-9_-]{10,200}$/.test(s)) throw new Error('Invalid Drive file ID'); return s; }
function safeName_(v) { return String(v || 'upload').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 150); }
function required_(props, key) { var v = props.getProperty(key); if (!v) throw new Error('Missing Script Property: ' + key); return v; }
