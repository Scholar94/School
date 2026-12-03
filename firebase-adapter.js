/** Firebase adapter. Initialises only after the operator supplies their Firebase web config. */
let app, auth, db, tenant;
export async function initializeCloud(config, schoolTenantId) {
  if (!config?.apiKey || !config?.projectId || !config?.appId || String(config.apiKey).startsWith('YOUR_')) throw new Error('Enter valid Firebase web-app configuration first.');
  const [appSdk, authSdk, dbSdk] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js'),
    import('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js')
  ]);
  const appName = 'scholarsuite-' + config.projectId;
  app = appSdk.getApps().find(x => x.name === appName) || appSdk.initializeApp(config, appName);
  auth = authSdk.getAuth(app); db = dbSdk.getFirestore(app); tenant = schoolTenantId;
  return { projectId: config.projectId, tenantId: tenant };
}
export function currentUser(){return auth?.currentUser || null;}
export function tenantId(){return tenant || null;}
export async function signIn(email,password){if(!auth)throw new Error('Connect Firebase first');const sdk=await import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js');return (await sdk.signInWithEmailAndPassword(auth,email,password)).user;}
export async function signOut(){if(auth){const sdk=await import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js');await sdk.signOut(auth);}}
export async function verifyMembership(){
  if(!auth?.currentUser||!db||!tenant)throw new Error('Sign in and configure a school ID first');
  const sdk=await import('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js');
  const snap=await sdk.getDoc(sdk.doc(db,'schools',tenant,'members',auth.currentUser.uid));
  if(!snap.exists()||snap.data().active!==true)throw new Error('This account has no active membership in the configured school. Ask the school owner to provision it.');
  return snap.data();
}
function safeId(v){return String(v||'record').replace(/[^A-Za-z0-9_-]/g,'_').slice(0,120)||'record';}
function stableHash(value){let h=2166136261;for(const c of String(value)){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}return (h>>>0).toString(36);}
function normalise(name, record, index){
  if(Array.isArray(record)){
    if(name==='students')return {id:record[0],studentId:record[0],name:record[1],className:record[2],arm:record[3],gender:record[4],status:record[5]};
    if(name==='teachers')return {id:record[0],staffId:record[0],name:record[1],subject:record[2],classes:record[3],status:record[4]};
    if(name==='parents')return {id:record[0],name:record[1],student:record[2],status:record[3]};
    if(name==='classes')return {id:record[0],name:record[0],studentCount:Number(record[1]||0),subjectCount:Number(record[2]||0)};
  }
  const identity=record.student&&record.subject?[record.student,record.subject,record.term||record.date||record.week||index].join('|'):record.title&&record.className?[record.title,record.className,record.week||record.due||index].join('|'):record.q?[record.q,record.subject||'',record.className||''].join('|'):record.title||record.name||`${name}-${index}`;return {...record,id:record.id||record.ref||`${name}-${stableHash(identity)}`};
}
const collectionMap={students:'students',teachers:'teachers',notes:'lessonNotes',scores:'scores',questions:'questions',attendance:'attendance',payments:'payments',homework:'homework',remarks:'remarks',parents:'parents',books:'books',classes:'classes',examinations:'examinations',events:'events'};
export async function saveSnapshot(snapshot){
  const member=await verifyMembership();
  const adminRoles=['owner','schoolAdmin','principal'];const teacherRoles=['teacher','headOfDepartment','examOfficer'];
  if(!adminRoles.includes(member.role)&&!teacherRoles.includes(member.role)&&!['bursar','accountant'].includes(member.role))throw new Error('This role does not have cloud write permission.');
  const sdk=await import('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js');
  let written=0;
  for(const [localName,collectionName] of Object.entries(collectionMap)){
    let records=Array.isArray(snapshot[localName])?snapshot[localName]:[];
    if(!adminRoles.includes(member.role)){
      if(teacherRoles.includes(member.role)){if(!['notes','scores','remarks','homework','questions','attendance','examinations'].includes(localName))continue;records=records.filter(r=>r&&r.teacherUid===auth.currentUser.uid);}
      else if(['bursar','accountant'].includes(member.role)){if(localName!=='payments')continue;}
    }
    for(let start=0;start<records.length;start+=400){
      const batch=sdk.writeBatch(db);
      records.slice(start,start+400).forEach((raw,i)=>{
        const row=normalise(localName,raw,start+i);const id=safeId(row.id);
        const data={...row,tenantId:tenant,updatedAt:sdk.serverTimestamp()};
        if(localName==='scores'&&data.maxTotal==null)data.maxTotal=100;
        if(localName==='payments'&&data.amountMinor==null)data.amountMinor=Math.round(Number(data.amount||0)*100);
        if(localName==='payments'&&data.status==null)data.status='recorded';
        batch.set(sdk.doc(db,'schools',tenant,collectionName,id),data,{merge:true});written++;
      });
      await batch.commit();
    }
  }
  return {written};
}
export async function uploadDriveFile(file, options={}){
  if(!auth?.currentUser)throw new Error('Sign in to ScholarSuite before uploading.');
  await verifyMembership();
  const url=options.endpoint;
  if(!url||!/^https:\/\//.test(url))throw new Error('Configure the deployed Google Apps Script HTTPS endpoint first.');
  if(file.size>4*1024*1024)throw new Error('This upload endpoint accepts files up to 4 MB.');
  const base64=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=()=>reject(new Error('Could not read file'));r.readAsDataURL(file);});
  const idToken=await auth.currentUser.getIdToken(true);
  const payload={idToken,schoolId:tenant,name:file.name,mimeType:file.type||'application/octet-stream',base64,category:options.category||'documents',className:options.className||'General',session:options.session||'Unassigned Session'};
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(payload)});
  if(!response.ok)throw new Error('Drive gateway returned HTTP '+response.status);
  const result=await response.json();if(!result.ok)throw new Error(result.error||'Drive upload failed');
  const sdk=await import('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js');
  await sdk.setDoc(sdk.doc(db,'schools',tenant,'files',result.fileId),{...result,tenantId:tenant,uploaderUid:auth.currentUser.uid,category:payload.category,createdAt:sdk.serverTimestamp()});
  return result;
}

/** Pulls only collections that contain cloud records; empty collections do not erase demo drafts. */
export async function loadSnapshot(){
  await verifyMembership();
  const sdk=await import('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js');
  // Initialise every mapped collection explicitly. An empty remote collection must
  // clear the demo/local seed for this tenant rather than leave stale browser data.
  const result=Object.fromEntries(Object.keys(collectionMap).map(k=>[k,[]]));
  for(const [localName,collectionName] of Object.entries(collectionMap)){
    const snap=await sdk.getDocs(sdk.collection(db,'schools',tenant,collectionName));
    const rows=snap.docs.map(d=>({id:d.id,...d.data()}));
    if(localName==='students')result.students=rows.map(x=>[x.studentId||x.id,x.name||'',x.className||'',x.arm||'',x.gender||'',x.status||'Active']);
    else if(localName==='teachers')result.teachers=rows.map(x=>[x.staffId||x.id,x.name||'',x.subject||'',x.classes||'',x.status||'Active']);
    else if(localName==='parents')result.parents=rows.map(x=>[x.id,x.name||'',x.student||'',x.status||'Pending']);
    else if(localName==='classes')result.classes=rows.map(x=>[x.name||x.id,String(x.studentCount||0),String(x.subjectCount||0)]);
    else result[localName]=rows;
  }
  return result;
}
