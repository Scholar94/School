/** Scheduled tenant-isolated Firestore backups using the deploying Google account's OAuth.
 * Script Properties: FIREBASE_PROJECT_ID, BACKUP_FOLDER_ID, TENANT_IDS (comma-separated).
 * Enable Drive API + Cloud Firestore API; deploying Google account needs Firestore read/write IAM.
 */
const SS_COLLECTIONS=['assignments','attemptResults','attempts','attendance','auditLogs','bills','books','classes','copies','departments','events','examKeys','exams','expenses','feeStructures','files','homework','invites','lessonNotes','loans','members','modelAnswers','notifications','parentInvites','parentMessages','parents','payments','qrIds','remarks','restoreJobs','roles','scores','sessions','students','subjects','submissions','teachers','timetable','visitors'];
// Exclude identity, invitation, role, restore-control and audit collections from privileged restore.
const SS_RESTORE_COLLECTIONS=['assignments','attemptResults','attempts','attendance','bills','books','classes','copies','departments','events','examKeys','exams','expenses','feeStructures','files','homework','lessonNotes','loans','modelAnswers','notifications','parentMessages','parents','payments','qrIds','remarks','scores','sessions','students','subjects','submissions','teachers','timetable','visitors'];
function ssProps_(){const p=PropertiesService.getScriptProperties();const project=p.getProperty('FIREBASE_PROJECT_ID');const folder=p.getProperty('BACKUP_FOLDER_ID');const tenants=(p.getProperty('TENANT_IDS')||'').split(',').map(x=>x.trim()).filter(Boolean);if(!project||!folder||!tenants.length)throw new Error('Set FIREBASE_PROJECT_ID, BACKUP_FOLDER_ID and TENANT_IDS in Script Properties.');return {project,folder,tenants};}
function ssToken_(){return ScriptApp.getOAuthToken();}
function ssListCollection_(project,tenant,collection){let out=[],pageToken='';do{let url=`https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/schools/${encodeURIComponent(tenant)}/${collection}?pageSize=300`;if(pageToken)url+='&pageToken='+encodeURIComponent(pageToken);const r=UrlFetchApp.fetch(url,{headers:{Authorization:'Bearer '+ssToken_()},muteHttpExceptions:true});if(r.getResponseCode()===404)return out;if(r.getResponseCode()!==200)throw new Error(`Firestore read ${tenant}/${collection}: ${r.getResponseCode()} ${r.getContentText()}`);const j=JSON.parse(r.getContentText());(j.documents||[]).forEach(d=>out.push({id:d.name.split('/').pop(),fields:d.fields||{}}));pageToken=j.nextPageToken||'';}while(pageToken);return out;}
function ssListExamPapers_(project,tenant,examId){
  let out=[],pageToken='';
  do{
    let url=`https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/schools/${encodeURIComponent(tenant)}/exams/${encodeURIComponent(examId)}/paper?pageSize=300`;
    if(pageToken)url+='&pageToken='+encodeURIComponent(pageToken);
    const r=UrlFetchApp.fetch(url,{headers:{Authorization:'Bearer '+ssToken_()},muteHttpExceptions:true});
    if(r.getResponseCode()===404)return out;
    if(r.getResponseCode()!==200)throw new Error(`Firestore read ${tenant}/exams/${examId}/paper: ${r.getResponseCode()} ${r.getContentText()}`);
    const j=JSON.parse(r.getContentText());
    (j.documents||[]).forEach(d=>out.push({id:d.name.split('/').pop(),fields:d.fields||{}}));
    pageToken=j.nextPageToken||'';
  }while(pageToken);
  return out;
}
function ssDecode_(v){if(!v||typeof v!=='object')return v;if('stringValue'in v)return v.stringValue;if('integerValue'in v)return Number(v.integerValue);if('doubleValue'in v)return v.doubleValue;if('booleanValue'in v)return v.booleanValue;if('nullValue'in v)return null;if('timestampValue'in v)return v.timestampValue;if('arrayValue'in v)return(v.arrayValue.values||[]).map(ssDecode_);if('mapValue'in v){const o={};Object.entries(v.mapValue.fields||{}).forEach(([k,x])=>o[k]=ssDecode_(x));return o;}return v;}
function ssDecodedFields_(fields){const o={};Object.entries(fields||{}).forEach(([k,v])=>o[k]=ssDecode_(v));return o;}
function ssWriteBackupMetadata_(project,tenant,metadata){
  const url=`https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/schools/${encodeURIComponent(tenant)}/backups?documentId=${encodeURIComponent(metadata.fileId)}`;
  const response=UrlFetchApp.fetch(url,{method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+ssToken_()},payload:JSON.stringify({fields:ssEncodeFields_(metadata)}),muteHttpExceptions:true});
  if(response.getResponseCode()!==200)throw new Error('Could not write backup metadata for '+tenant+': '+response.getResponseCode()+' '+response.getContentText());
}
function runDailyTenantBackups(){const lock=LockService.getScriptLock();if(!lock.tryLock(1000))throw new Error('A ScholarSuite backup run is already in progress.');try{const cfg=ssProps_();const folder=DriveApp.getFolderById(cfg.folder);const stamp=Utilities.formatDate(new Date(),'UTC','yyyyMMdd-HHmmss');const results=[];cfg.tenants.forEach(tenant=>{try{const data={};SS_COLLECTIONS.forEach(c=>{data[c]=ssListCollection_(cfg.project,tenant,c).map(d=>({id:d.id,...ssDecodedFields_(d.fields)}));});const examPapers=[];(data.exams||[]).forEach(exam=>ssListExamPapers_(cfg.project,tenant,exam.id).forEach(p=>examPapers.push({examId:exam.id,id:p.id,...ssDecodedFields_(p.fields)})));const subcollections={examPapers:examPapers};const count=Object.values(data).reduce((n,a)=>n+a.length,0)+examPapers.length;const payload={product:'ScholarSuite Education ERP',schemaVersion:2,backupType:'scheduled-firestore-tenant',tenantId:tenant,createdAt:new Date().toISOString(),createdBy:'scheduled-google-apps-script',collections:SS_COLLECTIONS,data,subcollections:subcollections,integrity:{recordCount:count}};const canonical=JSON.stringify(payload);payload.integrity.sha256=ssSha256_(canonical);const name=`ScholarSuite-${tenant}-${stamp}.json`;const file=folder.createFile(name,JSON.stringify(payload),'application/json');const counts=Object.fromEntries(Object.entries(data).map(([k,v])=>[k,v.length]));counts.examPapers=examPapers.length;const exportedAt=new Date().toISOString();ssWriteBackupMetadata_(cfg.project,tenant,{tenantId:tenant,status:'completed',exportedAt:exportedAt,fileId:file.getId(),fileName:name,recordCount:count,counts:counts,checksum:payload.integrity.sha256});results.push({tenant,status:'completed',fileId:file.getId(),fileName:name,recordCount:count,sha256:payload.integrity.sha256});}catch(e){results.push({tenant,status:'failed',error:String(e.message||e)});}});const summary={at:new Date().toISOString(),results};PropertiesService.getScriptProperties().setProperty('LAST_BACKUP_RESULT',JSON.stringify(summary));return summary;}finally{lock.releaseLock();}}
function ssSha256_(text){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,text,Utilities.Charset.UTF_8).map(b=>(b<0?b+256:b).toString(16).padStart(2,'0')).join('');}
/** Optional retention. Set BACKUP_RETENTION_DAYS to a positive integer; 0 disables deletion. */
function ssDeleteBackupMetadata_(project,tenant,fileId){
  const url=`https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/schools/${encodeURIComponent(tenant)}/backups/${encodeURIComponent(fileId)}`;
  const response=UrlFetchApp.fetch(url,{method:'delete',headers:{Authorization:'Bearer '+ssToken_()},muteHttpExceptions:true});
  if(response.getResponseCode()!==200&&response.getResponseCode()!==404)throw new Error('Could not remove expired backup metadata: '+response.getResponseCode()+' '+response.getContentText());
}
function pruneOldScholarSuiteBackups(){const cfg=ssProps_();const p=PropertiesService.getScriptProperties();const days=Number(p.getProperty('BACKUP_RETENTION_DAYS')||0);if(!Number.isInteger(days)||days<0)throw new Error('BACKUP_RETENTION_DAYS must be a non-negative integer.');if(days===0)return {deleted:0,disabled:true};const folder=DriveApp.getFolderById(cfg.folder);const cutoff=Date.now()-days*86400000;const files=folder.getFiles();let deleted=0;while(files.hasNext()){const f=files.next(),name=f.getName();if(name.startsWith('ScholarSuite-')&&name.endsWith('.json')&&f.getLastUpdated().getTime()<cutoff){const tenant=cfg.tenants.filter(t=>name.startsWith('ScholarSuite-'+t+'-')).sort((x,y)=>y.length-x.length)[0];if(tenant)ssDeleteBackupMetadata_(cfg.project,tenant,f.getId());f.setTrashed(true);deleted++;}}return {deleted,retentionDays:days};}
function installDailyBackupTrigger(){ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='runDailyTenantBackups').forEach(t=>ScriptApp.deleteTrigger(t));ScriptApp.newTrigger('runDailyTenantBackups').timeBased().everyDays(1).atHour(2).create();return 'Daily backup trigger installed (approximately 02:00 in script timezone).';}
/**
 * Privileged recovery: merge missing documents only. Existing live records are never overwritten.
 * Keep this Apps Script project restricted to the trusted backup operators.
 * Pass the exact Drive file ID and repeat the allow-listed tenant ID.
 */
function restoreTenantBackupFromDrive(fileId,confirmTenantId){
  const cfg=ssProps_();
  if(!fileId||!confirmTenantId||!cfg.tenants.includes(confirmTenantId))throw new Error('Restore requires an allow-listed tenant ID and exact Drive file ID.');
  const file=DriveApp.getFileById(fileId),backup=JSON.parse(file.getBlob().getDataAsString());
  if(backup.product!=='ScholarSuite Education ERP'||backup.tenantId!==confirmTenantId||![1,2].includes(backup.schemaVersion))throw new Error('Backup product, schema or tenant validation failed.');
  const expected=backup.integrity&&backup.integrity.recordCount;
  if(expected!=null){
    const actual=Object.values(backup.data||{}).reduce((n,a)=>n+(Array.isArray(a)?a.length:0),0)+((backup.subcollections&&Array.isArray(backup.subcollections.examPapers))?backup.subcollections.examPapers.length:0);
    if(actual!==Number(expected))throw new Error('Backup integrity record count mismatch; restore cancelled.');
  }
  if(backup.integrity&&backup.integrity.sha256){
    const copy=JSON.parse(JSON.stringify(backup)),digest=copy.integrity.sha256;
    delete copy.integrity.sha256;
    if(ssSha256_(JSON.stringify(copy))!==digest)throw new Error('Backup SHA-256 verification failed; restore cancelled.');
  }
  const allowed={};SS_COLLECTIONS.forEach(c=>allowed[c]=true);
  Object.keys(backup.data||{}).forEach(c=>{if(!allowed[c])throw new Error('Backup contains an unsupported collection: '+c);});
  const root='https://firestore.googleapis.com/v1/projects/'+encodeURIComponent(cfg.project)+'/databases/(default)/documents';
  const headers={Authorization:'Bearer '+ssToken_()};
  let writes=[],created=0,skipped=0;
  const seen={};
  function flush_(){
    if(!writes.length)return;
    const batch=writes;writes=[];
    const response=UrlFetchApp.fetch(root+':commit',{method:'post',contentType:'application/json',headers:headers,payload:JSON.stringify({writes:batch}),muteHttpExceptions:true});
    if(response.getResponseCode()!==200)throw new Error('Safe restore commit failed: '+response.getResponseCode()+' '+response.getContentText());
    created+=batch.length;
  }
  SS_RESTORE_COLLECTIONS.forEach(collection=>{
    const rows=(backup.data||{})[collection]||[];
    if(!Array.isArray(rows))throw new Error('Invalid backup collection: '+collection);
    rows.forEach(row=>{
      if(!row||row.id==null||String(row.id)==='')throw new Error('A backup record has no document ID in '+collection);
      const id=String(row.id);
      if(!id||id==='.'||id==='..'||id.includes('/')||id.length>1500||/^__.*__$/.test(id))throw new Error('Invalid document ID in '+collection);
      const key=collection+'/'+id;
      if(seen[key])throw new Error('Two backup records resolve to the same document: '+key);
      seen[key]=true;
      const path='schools/'+encodeURIComponent(confirmTenantId)+'/'+collection+'/'+encodeURIComponent(id);
      const url=root+'/'+path;
      const existing=UrlFetchApp.fetch(url,{headers:headers,muteHttpExceptions:true});
      if(existing.getResponseCode()===200){skipped++;return;}
      if(existing.getResponseCode()!==404)throw new Error('Could not check '+key+': '+existing.getResponseCode()+' '+existing.getContentText());
      const fields=ssEncodeFields_({...row,tenantId:confirmTenantId});
      const name='projects/'+cfg.project+'/databases/(default)/documents/'+path;
      writes.push({update:{name:name,fields:fields},currentDocument:{exists:false}});
      if(writes.length>=400)flush_();
    });
  });
  const papers=(backup.subcollections&&backup.subcollections.examPapers)||[];
  if(!Array.isArray(papers))throw new Error('Invalid exam paper backup section.');
  papers.forEach(paper=>{
    if(!paper||paper.examId==null||paper.id==null)throw new Error('An exam paper backup record is missing its exam or document ID.');
    const examId=String(paper.examId),id=String(paper.id);
    if(!examId||!id||examId==='.'||examId==='..'||id==='.'||id==='..'||examId.includes('/')||id.includes('/')||examId.length>1500||id.length>1500||/^__.*__$/.test(examId)||/^__.*__$/.test(id))throw new Error('Invalid exam paper document ID.');
    const key='exams/'+examId+'/paper/'+id;
    if(seen[key])throw new Error('Two backup records resolve to the same document: '+key);
    seen[key]=true;
    const path='schools/'+encodeURIComponent(confirmTenantId)+'/exams/'+encodeURIComponent(examId)+'/paper/'+encodeURIComponent(id);
    const url=root+'/'+path;
    const existing=UrlFetchApp.fetch(url,{headers:headers,muteHttpExceptions:true});
    if(existing.getResponseCode()===200){skipped++;return;}
    if(existing.getResponseCode()!==404)throw new Error('Could not check '+key+': '+existing.getResponseCode()+' '+existing.getContentText());
    const fields=ssEncodeFields_({...paper,tenantId:confirmTenantId});
    const name='projects/'+cfg.project+'/databases/(default)/documents/'+path;
    writes.push({update:{name:name,fields:fields},currentDocument:{exists:false}});
    if(writes.length>=400)flush_();
  });
  flush_();
  const protectedCollectionsSkipped=SS_COLLECTIONS.filter(c=>!SS_RESTORE_COLLECTIONS.includes(c)&&Array.isArray((backup.data||{})[c])&&(backup.data||{})[c].length>0);
  return {tenantId:confirmTenantId,created:created,skippedExisting:skipped,protectedCollectionsSkipped:protectedCollectionsSkipped,mode:'merge-only',status:'completed'};
}
function ssEncodeValue_(v){if(v===null||v===undefined)return {nullValue:null};if(typeof v==='string')return {stringValue:v};if(typeof v==='boolean')return {booleanValue:v};if(typeof v==='number')return Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v};if(Array.isArray(v))return {arrayValue:{values:v.map(ssEncodeValue_)}};if(typeof v==='object')return {mapValue:{fields:ssEncodeFields_(v)}};return {stringValue:String(v)};}
function ssEncodeFields_(o){const fields={};Object.entries(o).forEach(([k,v])=>{if(k!=='__proto__'&&k!=='tenantId')fields[k]=ssEncodeValue_(v);});fields.tenantId={stringValue:String(o.tenantId||'')};return fields;}
