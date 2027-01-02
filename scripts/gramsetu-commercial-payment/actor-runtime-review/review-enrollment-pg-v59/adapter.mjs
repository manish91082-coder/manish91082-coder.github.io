/** Independently reviewed exact three enrollment transport only. No generic
 * connection object or Client exported; existing core PG package is unchanged. */
import{createHash,createPublicKey,verify}from'node:crypto';
import{readFile}from'node:fs/promises';import{resolve}from'node:path';import{pathToFileURL}from'node:url';
import{createStrictReviewedClient,verifyPinnedPg}from'./strict-pg-client.mjs';
const need=x=>{if(!x)throw Error('GS_ENROLLMENT_PG_CLOSED')},H=/^[a-f0-9]{64}$/,U=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,hash=x=>createHash('sha256').update(x).digest('hex');
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype,exact=(x,k)=>plain(x)&&Object.keys(x).length===k.length&&k.every(n=>Object.hasOwn(x,n));
const canonical=x=>Array.isArray(x)?x.map(canonical):plain(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
export const reviewDigest=x=>hash(JSON.stringify(canonical(x)));
const AR='scripts/gramsetu-commercial-payment/actor-runtime-review/',SOURCE='059632e23da2faede05c0d057bf1ef6523926a1b';
export const ROLES=Object.freeze(['gs_ops_activator_rpc','gs_ops_applicant_rpc','gs_ops_verifier_rpc']);
export const EXACT_ACL=Object.freeze({gs_ops_applicant_rpc:'cdae86597d01fac52d1177499a64cb43be8a8dbff6cbe1ecf0a2722aebc4f76b',gs_ops_verifier_rpc:'14442927ed3bc2f6c1ac58bdf23cced2017dce1cfdb4d483885320864ab19072',gs_ops_activator_rpc:'048ac9b96eef45c741ff4329cd2037d1d68fee68282b60373dbaf2bca83840e0'});
export const PG_ENROLLMENT_SOURCE=Object.freeze({pgVersion:'8.23.1',lockSha256:'20faf8d06233f43533bc69c0f4c46bfdd864942e947aca61a68002f0a8364682',strictClientSha256:'8dbac9d5f24a9cd69f9f34c1a8b26c131319569abaf74555eb92088658172060',connectorPinsSha256:'fc110c9b00b0ed7285dfa14e13222299f53c5b7d005acff171c2680a9d3adbd0',strictBaseSha256:'eade20f79a048b99800f70700b3c35701a9f0fdd40efacb74f6cf112a7617e7f'});
const MINTED=new WeakMap();
export function isReviewedEnrollmentPgConnect(connect,expected){
 const v=MINTED.get(connect);return !!v&&exact(expected,['profileSha','origin','deploymentId','sourceSha','enrollmentPackageSha256','hostReviewSha256','enrollmentActorsSha256'])&&Object.entries(expected).every(([k,x])=>v[k]===x)&&v.current();
}
const fields=['version','mode','sourceSha','origin','deploymentId','archiveSha256','profileSha','artifactManifestSha256','dispatcherPackageSha256','enrollmentPackageSha256','enrollmentActorsSha256','hostReviewSha256','database','hostname',...Object.keys(PG_ENROLLMENT_SOURCE),'rolePins','validFromMs','validUntilMs'];
export function enrollmentTransportDigest(profile,role,enrollmentPackageSha256){
 need(ROLES.includes(role)&&H.test(enrollmentPackageSha256||''));
 return reviewDigest({version:'GS_ENROLLMENT_PG_TRANSPORT_V1',sourceSha:profile.source_sha,deploymentId:profile.deployment_id,database:profile.database,hostname:profile.hostname,role,enrollmentPackageSha256,...PG_ENROLLMENT_SOURCE})
}
const key=x=>{need(typeof x==='string'&&x.startsWith('-----BEGIN PUBLIC KEY-----')&&x.endsWith('-----END PUBLIC KEY-----\n'));const k=createPublicKey(x);need(k.asymmetricKeyType==='ed25519');return k};
const sig=x=>{need(typeof x==='string'&&/^[A-Za-z0-9_-]{86}$/.test(x));return Buffer.from(x,'base64url')};
const validKeys=(keys,sigs,h)=>{need(exact(keys,['tech','operations'])&&exact(sigs,['tech','operations']));const t=key(keys.tech),o=key(keys.operations),msg=Buffer.from('GS-ENROLLMENT-PG-TEST-REVIEW-v1|'+h);need(!t.export({type:'spki',format:'der'}).equals(o.export({type:'spki',format:'der'}))&&verify(null,msg,t,sig(sigs.tech))&&verify(null,msg,o,sig(sigs.operations)))};
const sourceCheck=async(root)=>{
 const bytes=await readFile(new URL('./SOURCE-PINS.sha256',import.meta.url));need(hash(bytes)===PG_ENROLLMENT_SOURCE.connectorPinsSha256);
 for(const line of bytes.toString().trim().split('\n')){const m=/^([a-f0-9]{64})  ([a-zA-Z0-9_/.\-]+)$/.exec(line);need(m&&m[2].startsWith(AR)&&!m[2].split('/').includes('..')&&hash(await readFile(resolve(root,m[2])))===m[1])}
 const base=await readFile(resolve(root,AR+'review-pg-transport/strict-pg-client.mjs')),derived=await readFile(new URL('./strict-pg-client.mjs',import.meta.url));need(hash(base)===PG_ENROLLMENT_SOURCE.strictBaseSha256&&hash(derived)===PG_ENROLLMENT_SOURCE.strictClientSha256&&hash(await readFile(new URL('./package-lock.json',import.meta.url)))===PG_ENROLLMENT_SOURCE.lockSha256);
 const scoped=base.toString().replace(/const ROLE=.*?;\nconst hostRe=/s,"const ROLE=Object.freeze(['gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc']);\nconst hostRe=").replace(/const applicationFor=.*?;\nfunction envNamesAllowed/s,"const applicationFor=role=>'gramsetu-test-enrollment-grant';\nfunction envNamesAllowed");
 need(Buffer.from(scoped).equals(derived));verifyPinnedPg();
};
const frozenEnrollment=async(root,expected)=>{
 // Exact build-issued pin; not any user-supplied file tree or generic module.
 need(expected===ENROLLMENT_PACKAGE_SHA256);
 const bytes=await readFile(resolve(root,'SHA256SUMS'));need(hash(bytes)===expected);const names=new Set();
 for(const line of bytes.toString().trim().split('\n')){const m=/^([a-f0-9]{64})  ([a-zA-Z0-9_/.\-]+)$/.exec(line);need(m&&!m[2].split('/').includes('..')&&!m[2].startsWith('/')&&!names.has(m[2])&&hash(await readFile(resolve(root,m[2])))===m[1]);names.add(m[2])}
 need(['enrollment-http.mjs','pinned-enrollment-driver.mjs','enrollment-routes.json','bounds.mjs','live-native-driver.mjs','live-rpc-contract.mjs'].every(n=>names.has(n)));
 const load=n=>import(pathToFileURL(resolve(root,n)).href);
 const routes=JSON.parse(await readFile(resolve(root,'enrollment-routes.json'),'utf8'));need(plain(routes)&&Object.keys(routes).length===13);return {routes,driver:await load('pinned-enrollment-driver.mjs'),http:await load('enrollment-http.mjs'),bounds:await load('bounds.mjs'),native:await load('live-native-driver.mjs'),contract:await load('live-rpc-contract.mjs')};
};
export const ENROLLMENT_PACKAGE_SHA256='b05a38d85c9d6504125e853a87bcaedc77e47fd11f2b14fa130978f5b1524722';
async function exactNativeRoutes(root,dep){
 const canonicalRoutes=JSON.parse(await readFile(resolve(root,AR+'0210-operational-external-routes.json'),'utf8'));
 const wiring=await readFile(resolve(root,AR+'0210_city_operational_actor_wiring.sql'),'utf8');need(wiring.includes('REVOKE EXECUTE ON FUNCTION gramsetu_ops_runtime.attest_city_commercial_business_role(uuid,text,uuid,boolean) FROM gs_ops_verifier_rpc;')&&wiring.includes('REVOKE EXECUTE ON FUNCTION gramsetu_ops_runtime.bind_city_commercial_pending_role(uuid,uuid,boolean),gramsetu_ops_runtime.activate_city_commercial_business_role(uuid,uuid,boolean) FROM gs_ops_activator_rpc;'));
 const deliverySource=await readFile(resolve(root,AR+'increment-0227/0227_city_delivery_test_operational.sql'),'utf8');
 const extra={
  submit_city_commercial_delivery_enrollment:{lanes:['gs_ops_applicant_rpc'],params:[['p_policy_id','uuid'],['p_terms_sha256','text'],['p_privacy_sha256','text'],['p_payload','jsonb'],['p_consent','jsonb'],['p_request_id','uuid'],['p_confirmed','boolean']],resource_key:'p_policy_id',resource_kind:'enrollment_policy'},
  read_my_city_commercial_delivery_status:{lanes:['gs_ops_applicant_rpc'],params:[],resource_key:null,resource_kind:'self_list'},
  approve_my_city_commercial_delivery_assignment:{lanes:['gs_ops_activator_rpc'],params:[['p_assignment','uuid'],['p_request_id','uuid'],['p_confirmed','boolean']],resource_key:'p_assignment',resource_kind:'assignment'}
 };
 const fields=['lanes','params','resource_key','resource_kind'];
 for(const [name,r]of Object.entries(dep.routes)){
   need(exact(r,fields));
   if(Object.hasOwn(extra,name)){need(reviewDigest(r)===reviewDigest(extra[name])&&deliverySource.includes('GRANT EXECUTE ON FUNCTION gramsetu_ops_runtime.'+name+'('+r.params.map(x=>x[1]).join(',')+') TO '+r.lanes[0]+';'));}
   else{const c=canonicalRoutes[name];need(c&&reviewDigest(r)===reviewDigest(Object.fromEntries(fields.map(k=>[k,c[k]]))))}
   for(const lane of r.lanes){const signature='gramsetu_ops_runtime.'+name+'('+r.params.map(x=>x[1]).join(',')+')',sql='SELECT '+signature.split('(')[0]+'('+r.params.map((x,i)=>'$'+(i+1)+'::'+x[1]).join(',')+') AS value';need(dep.driver.FULL_ACL[lane].includes(signature)&&dep.http.enrollmentSQLAllowlist(lane).get(sql)===r.params.length)}
 }
}
const dsnHash=(v,role,p)=>{try{need(typeof v==='string'&&v.length<=8192);const u=new URL(v),pw=decodeURIComponent(u.password);need(u.protocol==='postgresql:'&&u.hostname===p.hostname&&!u.hostname.includes('-pooler')&&(!u.port||u.port==='5432')&&u.pathname==='/'+p.database&&decodeURIComponent(u.username)===role&&pw.length>0&&pw.length<=4096&&!pw.includes('\0')&&!u.hash&&[...u.searchParams].length===1&&u.searchParams.get('sslmode')==='verify-full');return hash(pw)}catch{throw Error('GS_ENROLLMENT_PG_CLOSED')}};
const text=x=>typeof x==='string'&&x.length>0&&Buffer.byteLength(x)<=4096&&!x.includes('\0');
function safeValues(sql,values,allow,roleAudit,aclAudit){
 need(Array.isArray(values)&&allow.get(sql)===values.length);
 if(sql===roleAudit||sql===aclAudit||!values.length)return;
 const types=[...sql.matchAll(/\$\d+::(uuid|text|bigint|integer|boolean|jsonb)/g)].map(x=>x[1]);need(types.length===values.length);
 for(let i=0;i<types.length;i++){const t=types[i],v=values[i];need(t==='uuid'?((v===null&&sql.includes('gramsetu_ops_runtime.bind_actor')&&i===5)||typeof v==='string'&&U.test(v)):t==='text'?text(v):t==='boolean'?v===true:t==='integer'?Number.isSafeInteger(v)&&v>0&&v<=30:t==='bigint'?Number.isSafeInteger(v)&&v>0:t==='jsonb'?(v===null||plain(v)&&Buffer.byteLength(JSON.stringify(v))<=16384):false)}
}
export async function createReviewedEnrollmentPgConnect(options={}){
 const {enabled=false,sourceRoot,enrollmentRoot,profile,profileSha,review,expectedReviewSha256,reviewPublicKeys,signatures,dsns,hostScope,enrollmentActors,clock=Date.now}=options;
 // Nothing named Client, connect or driver injection may arrive from caller.
 need(Object.keys(options).every(k=>['enabled','sourceRoot','enrollmentRoot','profile','profileSha','review','expectedReviewSha256','reviewPublicKeys','signatures','dsns','hostScope','enrollmentActors','clock'].includes(k))&&enabled===true&&plain(profile)&&profile.mode==='test'&&profile.source_sha===SOURCE&&profile.archive_sha256==='ebd38852591f293624f307b9bc15898040b4d4ec0f3877f283edd9d1629bd104'&&H.test(profileSha||'')&&exact(review,fields)&&review.version==='GS_ENROLLMENT_PG_TEST_REVIEW_V1'&&review.mode==='test'&&H.test(expectedReviewSha256||'')&&reviewDigest(review)===expectedReviewSha256);
 need(typeof sourceRoot==='string'&&sourceRoot.startsWith('/')&&typeof enrollmentRoot==='string'&&enrollmentRoot.startsWith('/'));
 await sourceCheck(sourceRoot);const dep=await frozenEnrollment(enrollmentRoot,review.enrollmentPackageSha256);await exactNativeRoutes(sourceRoot,dep);
 need(dep.contract.digest(profile)===profileSha&&/^dpl_[A-Za-z0-9]+$/.test(profile.deployment_id)&&/^gramsetu_stock_test_[a-f0-9]{12}$/.test(profile.database)&&/^ep-[a-z0-9-]+\.(?:c-[0-9]+\.)?[a-z0-9-]+\.aws\.neon\.tech$/.test(profile.hostname)&&!profile.hostname.includes('-pooler')&&new URL(profile.origin).origin===profile.origin&&profile.origin.startsWith('https://'));
 const scopeKeys=['sourceSha','origin','deploymentId','archiveSha256','profileSha','artifactManifestSha256','dispatcherPackageSha256','enrollmentPackageSha256','enrollmentActorsSha256','hostReviewSha256'];
 need(exact(hostScope,scopeKeys)&&scopeKeys.filter(k=>k.endsWith('Sha256')||k==='profileSha').every(k=>H.test(hostScope[k]))&&hostScope.dispatcherPackageSha256===ENROLLMENT_PACKAGE_SHA256&&hostScope.enrollmentPackageSha256===ENROLLMENT_PACKAGE_SHA256&&hostScope.profileSha===profileSha&&hostScope.archiveSha256===profile.archive_sha256&&hostScope.sourceSha===profile.source_sha&&hostScope.origin===profile.origin&&hostScope.deploymentId===profile.deployment_id&&scopeKeys.every(k=>review[k]===hostScope[k]));
 for(const [k,v]of Object.entries(PG_ENROLLMENT_SOURCE))need(review[k]===v);
 need(review.database===profile.database&&review.hostname===profile.hostname&&Number.isSafeInteger(review.validFromMs)&&Number.isSafeInteger(review.validUntilMs)&&Number.isSafeInteger(profile.valid_from)&&Number.isSafeInteger(profile.valid_until)&&review.validFromMs>=profile.valid_from*1000&&review.validUntilMs<=profile.valid_until*1000&&review.validFromMs<=clock()&&review.validUntilMs>clock()&&review.validUntilMs-review.validFromMs<=900000);
 validKeys(reviewPublicKeys,signatures,expectedReviewSha256);
 need(Array.isArray(review.rolePins)&&review.rolePins.length===3&&review.rolePins.every((r,i)=>exact(r,['role','transportReviewSha256','aclSha256'])&&r.role===ROLES[i]&&H.test(r.transportReviewSha256)&&H.test(r.aclSha256))&&exact(dsns,ROLES));
 need(JSON.stringify([...dep.http.ENROLLMENT_LANES].sort())===JSON.stringify(ROLES)&&dep.http.ENROLLMENT_ROUTES.length===13);
 const pw=new Set(),actors=new Set();
 for(const r of review.rolePins){const lane=profile.lanes?.[r.role];need(lane&&r.transportReviewSha256===enrollmentTransportDigest(profile,r.role,review.enrollmentPackageSha256)&&lane.transport_review_sha256===r.transportReviewSha256&&lane.allowlist_sha256===r.aclSha256&&dep.contract.digest(dep.driver.FULL_ACL[r.role])===r.aclSha256&&r.aclSha256===EXACT_ACL[r.role]&&Array.isArray(lane.actors)&&lane.actors.length===(r.role==='gs_ops_applicant_rpc'?7:1));
  for(const actor of lane.actors){need(U.test(actor)&&!actors.has(actor));actors.add(actor)}pw.add(dsnHash(dsns[r.role],r.role,profile))
 }
 need(pw.size===3&&actors.size===9);
 const appRoles=['BUYER','PRODUCER','SELLER','FRANCHISE','DISTRIBUTOR','DELIVERY'];
 need(exact(enrollmentActors,['applicants','outsider','verifier','operations'])&&exact(enrollmentActors.applicants,appRoles)&&dep.contract.digest(enrollmentActors)===review.enrollmentActorsSha256);
 const actorPolicies=new Map(),policies=new Set(),documents=new Set();for(const role of appRoles){const a=enrollmentActors.applicants[role];need(exact(a,['actor','policyId','termsSha256','privacySha256','documentPolicyIds'])&&U.test(a.actor)&&U.test(a.policyId)&&[a.termsSha256,a.privacySha256].every(x=>H.test(x))&&Array.isArray(a.documentPolicyIds)&&a.documentPolicyIds.length===3&&new Set(a.documentPolicyIds).size===3&&a.documentPolicyIds.every(x=>U.test(x))&&profile.lanes.gs_ops_applicant_rpc.actors.includes(a.actor)&&!actorPolicies.has(a.actor));need(!policies.has(a.policyId)&&a.documentPolicyIds.every(x=>!documents.has(x)));policies.add(a.policyId);for(const x of a.documentPolicyIds)documents.add(x);actorPolicies.set(a.actor,Object.freeze({role,...structuredClone(a)}))}
 for(const [a,l]of [[enrollmentActors.outsider,'gs_ops_applicant_rpc'],[enrollmentActors.verifier,'gs_ops_verifier_rpc'],[enrollmentActors.operations,'gs_ops_activator_rpc']]){need(U.test(a)&&profile.lanes[l].actors.includes(a)&&!actorPolicies.has(a));actorPolicies.set(a,Object.freeze({role:null}))}
 need(actorPolicies.size===9&&policies.size===6&&documents.size===18);

 const admittedProfile=structuredClone(profile),StrictClient=createStrictReviewedClient({hostname:profile.hostname,database:profile.database,roles:ROLES}),deadline=review.validUntilMs,starts=review.validFromMs,reviewCurrent=()=>Number.isSafeInteger(clock())&&clock()>=starts&&clock()<deadline;
 class ReviewedEnrollmentClient extends StrictClient{
  #expired=false;#role;#state=0;#busy=false;#intent=null;#challenge=null;
  constructor(config){need(reviewCurrent());super(config);this.#role=config.user}
  #close(){if(this.#expired)return;this.#expired=true;try{this.connection.stream.destroy()}catch{};try{Promise.resolve(super.end()).catch(()=>{})}catch{}}
  async connect(callback){const remaining=Math.floor(deadline-clock());if(this.#expired||!reviewCurrent()||remaining<1){this.#close();throw Error('GS_ENROLLMENT_PG_CLOSED')}let timer;try{await Promise.race([super.connect(callback),new Promise((_,reject)=>{timer=setTimeout(()=>{this.#close();reject(Error('GS_ENROLLMENT_PG_CLOSED'))},remaining)})]);if(!reviewCurrent()){this.#close();throw Error('GS_ENROLLMENT_PG_CLOSED')}}finally{clearTimeout(timer)}}
  async query(config,values,callback){
   const remaining=Math.floor(deadline-clock());if(this.#expired||this.#busy||!reviewCurrent()||remaining<1){this.#close();throw Error('GS_ENROLLMENT_PG_CLOSED')}this.#busy=true;
   const allow=dep.http.enrollmentSQLAllowlist(this.#role);allow.set(dep.bounds.roleAuditSQL,0);allow.set(dep.native.ROLE_ACL_AUDIT_SQL,0);
   try{need(values===undefined&&callback===undefined&&plain(config)&&Object.keys(config).sort().join(',')==='query_timeout,text,values'&&Number.isSafeInteger(config.query_timeout)&&config.query_timeout>=1&&config.query_timeout<=5000);safeValues(config.text,config.values,allow,dep.bounds.roleAuditSQL,dep.native.ROLE_ACL_AUDIT_SQL);
    const t=config.text,step=[dep.bounds.roleAuditSQL,dep.native.ROLE_ACL_AUDIT_SQL,'BEGIN',...dep.bounds.txSettings,dep.http.CHALLENGE,dep.http.BIND,'ONE_NATIVE_TYPED_OPERATION',dep.http.CONFIRM,'COMMIT'][this.#state];
    need(step==='ONE_NATIVE_TYPED_OPERATION'?(allow.has(t)&&!['BEGIN','COMMIT',...dep.bounds.txSettings,dep.http.CHALLENGE,dep.http.BIND,dep.http.CONFIRM,dep.bounds.roleAuditSQL,dep.native.ROLE_ACL_AUDIT_SQL].includes(t)):step===t);
    if(t===dep.http.CHALLENGE)this.#challenge=config.values[0];
    if(t===dep.http.BIND){const [grant,actor,sid,operation,kind,resource,argsSha,expiry,proof]=config.values,route=dep.routes[operation];
      need(grant===this.#challenge&&route&&route.lanes.includes(this.#role)&&route.resource_kind===kind&&(route.resource_key?U.test(resource||''):resource===null)&&admittedProfile.lanes[this.#role].actors.includes(actor)&&[sid,argsSha,proof].every(x=>H.test(x))&&expiry*1000>clock()&&expiry*1000<=deadline&&expiry*1000<=admittedProfile.valid_until*1000);
      const a=actorPolicies.get(actor);need(a);
      if(this.#role==='gs_ops_applicant_rpc'&&a.role===null)need(['read_my_city_commercial_enrollments','read_my_city_commercial_actor_activations','list_my_city_commercial_membership_documents','read_my_city_commercial_membership_document'].includes(operation));
      if(operation==='activate_my_city_commercial_buyer')need(a.role==='BUYER');
      if(['submit_city_commercial_delivery_enrollment','read_my_city_commercial_delivery_status'].includes(operation))need(a.role==='DELIVERY');
      if(operation==='submit_city_commercial_enrollment')need(a.role!==null&&a.role!=='DELIVERY');
      this.#intent={operation,route,resource,argsSha,actorPolicy:a};}
    if(step==='ONE_NATIVE_TYPED_OPERATION'){const i=this.#intent;need(i&&t==='SELECT gramsetu_ops_runtime.'+i.operation+'('+i.route.params.map((x,j)=>'$'+(j+1)+'::'+x[1]).join(',')+') AS value');
      const args=Object.fromEntries(i.route.params.map((p,j)=>[p[0],config.values[j]]));need(dep.contract.canonicalArgsDigest(args)===i.argsSha&&(!i.route.resource_key||args[i.route.resource_key]===i.resource));
      const ap=i.actorPolicy;
      if(i.operation==='read_city_commercial_enrollment_policy')need(args.p_role===ap.role);
      if(i.operation==='submit_city_commercial_enrollment'||i.operation==='submit_city_commercial_delivery_enrollment')need((i.operation==='submit_city_commercial_delivery_enrollment'||args.p_role===ap.role)&&args.p_policy_id===ap.policyId&&args.p_terms_sha256===ap.termsSha256&&args.p_privacy_sha256===ap.privacySha256);
      if(i.operation==='issue_my_city_commercial_membership_document')need(ap.documentPolicyIds.includes(args.p_document_policy_id));
      if(i.operation==='act_my_city_commercial_enrollment_review')need(this.#role==='gs_ops_verifier_rpc'?args.p_action==='ATTEST':['BIND_PENDING','ACTIVATE'].includes(args.p_action));}
   }catch{this.#close();throw Error('GS_ENROLLMENT_PG_CLOSED')}
   const bounded={...config,query_timeout:Math.min(config.query_timeout,remaining)};let timer,dispatched=false;
   try{const pending=super.query(bounded);dispatched=true;const result=await Promise.race([pending,new Promise((_,reject)=>{timer=setTimeout(()=>{this.#close();reject(Error('GS_ENROLLMENT_PG_UNCONFIRMED'))},remaining)})]);if(this.#expired||!reviewCurrent()){this.#close();throw Error('GS_ENROLLMENT_PG_UNCONFIRMED')}this.#state++;return result}
   catch(e){if(this.#expired||!reviewCurrent()){this.#close();throw Error(dispatched?'GS_ENROLLMENT_PG_UNCONFIRMED':'GS_ENROLLMENT_PG_CLOSED')}throw e}
   finally{clearTimeout(timer);this.#busy=false}
  }
 }
 const roleMap=k=>Object.fromEntries(review.rolePins.map(r=>[r.role,r[k]]));
 const connect=dep.driver.createPinnedEnrollmentConnect({enabled:true,profile:admittedProfile,profileSha,driverReviewSha256:roleMap('transportReviewSha256'),approvedAclSha256:roleMap('aclSha256'),dsns,Client:ReviewedEnrollmentClient});
 // Only scoped lane function, not raw Client constructor, configuration or DSN.
 const scoped=Object.freeze(async lane=>{need(ROLES.includes(lane)&&reviewCurrent());return connect(lane)});
 MINTED.set(scoped,Object.freeze({profileSha,origin:review.origin,deploymentId:review.deploymentId,sourceSha:review.sourceSha,enrollmentPackageSha256:review.enrollmentPackageSha256,hostReviewSha256:review.hostReviewSha256,enrollmentActorsSha256:review.enrollmentActorsSha256,current:reviewCurrent}));
 return scoped;
}
