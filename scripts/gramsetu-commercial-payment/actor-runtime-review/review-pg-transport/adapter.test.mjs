import assert from'node:assert/strict';import test from'node:test';import pg from'pg';
import{createHash,generateKeyPairSync,sign,X509Certificate,pbkdf2Sync,createHmac}from'node:crypto';
import{readFileSync,mkdtempSync,rmSync}from'node:fs';import{tmpdir}from'node:os';import{join,resolve}from'node:path';import{execFileSync}from'node:child_process';import{inspect}from'node:util';import{pathToFileURL}from'node:url';
import{verifyPinnedPg,strictClientConfig,createStrictReviewedClient}from'./strict-pg-client.mjs';import{buildReviewedPgTestDriverInputs,driverReviewDigest,transportReviewDigest,PG_REVIEW_SOURCE}from'./adapter.mjs';
const root=resolve(process.env.GS_SOURCE_ROOT||join(import.meta.dirname,'../../../..')),R='scripts/gramsetu-commercial-payment/actor-runtime-review/',load=n=>import(pathToFileURL(join(root,R,n)).href),H=x=>createHash('sha256').update(x).digest('hex');
const host='ep-localreview.c-5.ap-southeast-1.aws.neon.tech',db='gramsetu_stock_test_918273645abc',customer='gs_live_customer_rpc',seller='gs_live_seller_rpc',roleKeys=[customer,seller,'gs_test_pickup_slot_read','gs_test_pickup_accept_read','gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc','gs_refund_status_discovery'].sort();
const cfg=()=>({host,port:5432,database:db,user:customer,password:'SYNTHETIC_LOCAL_ONLY',ssl:{rejectUnauthorized:true,servername:host,checkServerIdentity:()=>undefined},enableChannelBinding:true,connectionTimeoutMillis:4000,query_timeout:5000,statement_timeout:4000,lock_timeout:1500,idle_in_transaction_session_timeout:5000,options:'-c search_path=pg_catalog,pg_temp',application_name:'gramsetu-test-private-core-rpc'});
const expected={hostname:host,database:db,roles:[customer,seller]};
function certFixture(fn){const t=mkdtempSync(join(tmpdir(),'gs-pg-cert-'));try{const key=join(t,'key.pem'),cert=join(t,'cert.pem');execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN='+host,'-addext','subjectAltName=DNS:'+host,'-keyout',key,'-out',cert],{stdio:'ignore'});return fn(new X509Certificate(readFileSync(cert)).toLegacyObject());}finally{rmSync(t,{recursive:true,force:true})}}
test('exact pinned pg package, strict hostname and config; no env/owner/pooler/SSL override',()=>{
 assert.equal(verifyPinnedPg(),'8.23.1');const c=strictClientConfig(cfg(),expected,[]);assert.equal(c.ssl.rejectUnauthorized,true);assert.equal(c.ssl.minVersion,'TLSv1.2');assert.equal(c.ssl.servername,host);assert.equal(c.sslnegotiation,'postgres');
 certFixture(cert=>{assert.equal(c.ssl.checkServerIdentity('wrong-call-host.invalid',cert),undefined);assert(c.ssl.checkServerIdentity(host,{subject:{CN:'wrong.invalid'},subjectaltname:'DNS:wrong.invalid'}) instanceof Error)});
 for(const bad of [{...cfg(),user:'postgres'},{...cfg(),host:host.replace('.c-5','-pooler.c-5')},{...cfg(),database:'neondb'},{...cfg(),ssl:{...cfg().ssl,rejectUnauthorized:false}},{...cfg(),connectionString:'postgresql://owner@evil.invalid/db'},{...cfg(),password:''},{...cfg(),password:'SYNTHETIC'+String.fromCharCode(0)+'NUL'},{...cfg(),options:'-c role=postgres'},{...cfg(),enableChannelBinding:false}])assert.throws(()=>strictClientConfig(bad,expected,[]));
 for(const name of ['PGPASSWORD','PGREPLICATION','NODE_EXTRA_CA_CERTS','NODE_TLS_REJECT_UNAUTHORIZED'])assert.throws(()=>strictClientConfig(cfg(),expected,[name]));
});
function fakeTLS(c,cert,{authorized=true,encrypted=true}={}){let closed=false;const stream={authorized,encrypted,get destroyed(){return closed},getPeerCertificate:()=>cert,getProtocol:()=> 'TLSv1.3',destroy:()=>{closed=true}};c.connection.stream=stream;return()=>closed;}
test('actual pg SCRAM-PLUS cryptographic exchange through ephemeral protocol double, rejects nonbinding/clear/MD5/untrusted before sending',async()=>{
 const C=createStrictReviewedClient({...expected,roles:roleKeys}),cert=certFixture(x=>x);
 for(const kind of ['nonplus','untrusted','wronghost','clear','md5']){
  const c=new C(cfg());let sent=0,failed=0;const closed=fakeTLS(c,kind==='wronghost'?{subjectaltname:'DNS:evil.invalid'}:cert,{authorized:kind!=='untrusted'});c.connection.on('error',()=>failed++);c.connection.password=()=>sent++;c.connection.sendSASLInitialResponseMessage=()=>sent++;
  if(kind==='clear')c._handleAuthCleartextPassword({});
  else if(kind==='md5')c._handleAuthMD5Password({});
  else c._handleAuthSASL({mechanisms:kind==='nonplus'?['SCRAM-SHA-256']:['SCRAM-SHA-256-PLUS']});
  assert.equal(sent,0);assert.equal(failed,1);assert.equal(closed(),true);
 }
 const originalConnect=pg.Client.prototype.connect,originalEnd=pg.Client.prototype.end,originalQuery=pg.Client.prototype.query;let corruptServerSignature=false,sqlCalls=0;
 try{
  pg.Client.prototype.query=async function(){sqlCalls++;return {rows:[{value:'offline'}]}};
  pg.Client.prototype.connect=async function(){
   fakeTLS(this,cert);let errors=0;this.connection.on('error',()=>errors++);
   let mechanism,first,final;this.connection.sendSASLInitialResponseMessage=(m,r)=>{mechanism=m;first=r};this.connection.sendSCRAMClientFinalMessage=r=>{final=r};
   this._handleAuthSASL({mechanisms:['SCRAM-SHA-256','SCRAM-SHA-256-PLUS']});assert.equal(mechanism,'SCRAM-SHA-256-PLUS');assert(first.startsWith('p=tls-server-end-point,,n=*,r='));
   const nonce=first.split('r=')[1]+'FIXTURE_SERVER_NONCE',salt=Buffer.from('synthetic-salt'),challenge='r='+nonce+',s='+salt.toString('base64')+',i=4096';
   await this._handleAuthSASLContinue({data:challenge});assert.equal(errors,0);assert(final.startsWith('c='));
   const [binding,nr]=final.split(',');assert.equal(nr,'r='+nonce);
   assert.deepEqual(Buffer.from(binding.slice(2),'base64'),Buffer.concat([Buffer.from('p=tls-server-end-point,,'),createHash('sha256').update(cert.raw).digest()]));
   const salted=pbkdf2Sync(cfg().password,salt,4096,32,'sha256'),serverKey=createHmac('sha256',salted).update('Server Key').digest(),authmsg=first.replace('p=tls-server-end-point,,','')+','+challenge+','+binding+','+nr;
   const serverSig=createHmac('sha256',serverKey).update(authmsg).digest('base64');
   this._handleAuthSASLFinal({data:'v='+(corruptServerSignature?Buffer.alloc(32).toString('base64'):serverSig)});
   if(corruptServerSignature){assert.notEqual(this.saslSession,null);assert.equal(errors,1)}
   else{assert.equal(this.saslSession,null);assert.equal(errors,0)}
  };
  pg.Client.prototype.end=async function(){this.connection.stream.destroy()};
  const q={text:'SELECT fixture_only',values:[],query_timeout:5000};
  const c=new C(cfg());await assert.rejects(c.query(q));assert.equal(sqlCalls,0);assert.equal(c._queryQueue.length,0);
  const pending=c.connect();await assert.rejects(c.query(q));assert.equal(sqlCalls,0);assert.equal(c._queryQueue.length,0);
  await pending;assert.equal((await c.query(q)).rows[0].value,'offline');assert.equal(sqlCalls,1);
  await assert.rejects(c.query('SELECT fixture_only'));assert.equal(sqlCalls,1);
  const second=new C(cfg());await assert.rejects(second.connect());await c.end();await assert.rejects(c.query(q));assert.equal(sqlCalls,1);await second.connect();await second.end();
  corruptServerSignature=true;await assert.rejects(new C(cfg()).connect());corruptServerSignature=false;
  const variants=[cfg(),{...cfg(),user:seller},{...cfg(),user:'gs_test_pickup_slot_read',application_name:'gramsetu-test-pickup-read'},{...cfg(),user:'gs_test_pickup_accept_read',application_name:'gramsetu-test-pickup-read'},{...cfg(),user:'gs_ops_aftercare_buyer_rpc',application_name:'gramsetu-test-aftercare-grant'}];
  const clients=variants.map(x=>new C(x));for(let i=0;i<4;i++)await clients[i].connect();await assert.rejects(clients[4].connect());await clients[0].end();await clients[4].connect();for(let i=1;i<5;i++)await clients[i].end();
  // A trusted TLS endpoint accepting without a bound SCRAM exchange still fails.
  pg.Client.prototype.connect=async function(){fakeTLS(this,cert)};
  const unbound=new C(cfg());await assert.rejects(unbound.connect());await assert.rejects(unbound.query(q));assert.equal(sqlCalls,1);
 }finally{pg.Client.prototype.connect=originalConnect;pg.Client.prototype.end=originalEnd;pg.Client.prototype.query=originalQuery}
});
test('two separate signed Tech/Ops and exact native profile + host/role/DSN source binding; no network on assembly',async()=>{
 const {digest,roleAllowlistFingerprint}=await load('live-rpc-contract.mjs'),{PICKUP_READ_ALLOWLIST_SHA}=await load('review-0257-v8/pickup-read-http.mjs'),{refundDiscoveryAclSha256}=await load('increment-0226/refund-status-discovery.mjs');
 const now=Date.now(),profile={mode:'test',source_sha:'08f654279c6596e310c7023c5c4270fb4725dad9',origin:'https://protected.example.invalid',deployment_id:'dpl_LOCALONLY',database:db,hostname:host,archive_sha256:H('synthetic exact closed archive'),valid_from:Math.floor(now/1000)-10,valid_until:Math.floor(now/1000)+600,lanes:{}};
 for(const r of roleKeys)profile.lanes[r]={transport_review_sha256:transportReviewDigest(profile,r),allowlist_sha256:r===customer?roleAllowlistFingerprint('customer'):r===seller?roleAllowlistFingerprint('seller'):r.includes('pickup_')?PICKUP_READ_ALLOWLIST_SHA:r==='gs_refund_status_discovery'?refundDiscoveryAclSha256:H(r+' synthetic ACL')};
 const profileSha=digest(profile),hostScope={sourceSha:profile.source_sha,origin:profile.origin,deploymentId:profile.deployment_id,archiveSha256:profile.archive_sha256,profileSha,artifactManifestSha256:H('synthetic artifact')};
 const review={version:'GS_PG_NODE_TEST_REVIEW_V1',mode:'test',...hostScope,database:db,hostname:host,...PG_REVIEW_SOURCE,rolePins:roleKeys.map(role=>({role,transportReviewSha256:profile.lanes[role].transport_review_sha256,aclSha256:profile.lanes[role].allowlist_sha256})),validFromMs:now-1000,validUntilMs:now+60000};
 const keys=[generateKeyPairSync('ed25519'),generateKeyPairSync('ed25519')],reviewPublicKeys={tech:keys[0].publicKey.export({format:'pem',type:'spki'}).toString(),operations:keys[1].publicKey.export({format:'pem',type:'spki'}).toString()};
 const signed=r=>{const expectedReviewSha256=driverReviewDigest(r),msg=Buffer.from('GS-PG-NODE-TEST-REVIEW-v1|'+expectedReviewSha256);return {expectedReviewSha256,signatures:{tech:sign(null,msg,keys[0].privateKey).toString('base64url'),operations:sign(null,msg,keys[1].privateKey).toString('base64url')}}};
 const dsns=Object.fromEntries(roleKeys.map((r,i)=>[r,'postgresql://'+r+':SYNTHETIC_LOCAL_ONLY_'+i+'@'+host+'/'+db+'?sslmode=verify-full']));
 const options={enabled:true,sourceRoot:root,profile,profileSha,review,...signed(review),reviewPublicKeys,dsns,hostScope,clock:()=>now};
 const v=await buildReviewedPgTestDriverInputs(options);assert.deepEqual(Object.keys(v).sort(),['aftercareDriver','coreDriver','pickupDriver','refundDiscoveryDriver']);assert(!JSON.stringify(v).includes('SYNTHETIC'));assert(!inspect(v).includes('SYNTHETIC'));
 const {createPinnedTestCoreConnect}=await load('review-0256-hardened/pinned-test-driver.mjs'),{createPinnedPickupReadConnect}=await load('review-0257-v8/pinned-pickup-read-driver.mjs'),{createPinnedAftercareConnect}=await load('review-fulfilment-aftercare-http/pinned-aftercare-driver.mjs'),{createPinnedRefundDiscoveryConnect}=await load('review-rich-dispatcher-refund-local/refund-discovery-driver.mjs');
 assert.equal(typeof createPinnedTestCoreConnect({...v.coreDriver,enabled:true,profile,profileSha}),'function');assert.equal(typeof createPinnedPickupReadConnect({...v.pickupDriver,enabled:true,profile,profileSha}),'function');assert.equal(typeof createPinnedAftercareConnect({...v.aftercareDriver,enabled:true,profile,profileSha}),'function');assert.equal(typeof await createPinnedRefundDiscoveryConnect({...v.refundDiscoveryDriver,sourceRoot:root,enabled:true,profile,profileSha}),'function');
 const oldConnect=pg.Client.prototype.connect,oldQuery=pg.Client.prototype.query,oldEnd=pg.Client.prototype.end,cert=certFixture(x=>x);
 let current=now,dispatched=0,seenTimeout=null,hold=false;
 try{
  pg.Client.prototype.connect=async function(){
   fakeTLS(this,cert);this.connection.on('error',()=>{});let first;
   this.connection.sendSASLInitialResponseMessage=(m,r)=>{assert.equal(m,'SCRAM-SHA-256-PLUS');first=r};this.connection.sendSCRAMClientFinalMessage=()=>{};
   this._handleAuthSASL({mechanisms:['SCRAM-SHA-256-PLUS']});
   const nonce=first.split('r=')[1]+'FIXTURE_SERVER',salt=Buffer.from('synthetic-salt'),challenge='r='+nonce+',s='+salt.toString('base64')+',i=4096';
   await this._handleAuthSASLContinue({data:challenge});this._handleAuthSASLFinal({data:'v='+this.saslSession.serverSignature});assert.equal(this.saslSession,null);
  };
  pg.Client.prototype.query=async function(q){dispatched++;seenTimeout=q.query_timeout;if(hold)return new Promise(()=>{});return {rows:[]}};
  pg.Client.prototype.end=async function(){this.connection.stream.destroy()};
  const guarded=await buildReviewedPgTestDriverInputs({...options,clock:()=>current});
  const C=guarded.coreDriver.Client,c=new C(cfg());
  const begin={text:'BEGIN',values:[],query_timeout:5000},commit={text:'COMMIT',values:[],query_timeout:5000};
  await assert.rejects(c.query(begin));assert.equal(dispatched,0);
  await c.connect();current=review.validUntilMs-100;
  await c.query(begin);assert.equal(dispatched,1);assert.equal(seenTimeout,100);
  current=review.validUntilMs;await assert.rejects(c.query(commit),/GS_PG_REVIEW_CLOSED/);assert.equal(dispatched,1);assert.equal(c.connection.stream.destroyed,true);
  // An in-flight COMMIT is not asserted rolled back: deadline forces close
  // and ambiguous result, never retries. Any later query remains closed.
  current=now;const second=new C({...cfg(),user:seller});await second.connect();current=review.validUntilMs-25;hold=true;
  await assert.rejects(second.query(commit),/GS_PG_REVIEW_CLOSED/);assert.equal(dispatched,2);assert.equal(seenTimeout,25);assert.equal(second.connection.stream.destroyed,true);
  await assert.rejects(second.query(commit),/GS_PG_REVIEW_CLOSED/);assert.equal(dispatched,2);
  // Review expiry during stalled connection setup aborts socket, no query.
  current=now;const stalled=new C(cfg());current=review.validUntilMs-20;
  pg.Client.prototype.connect=async function(){fakeTLS(this,cert);return new Promise(()=>{})};
  await assert.rejects(stalled.connect(),/GS_PG_REVIEW_CLOSED/);assert.equal(stalled.connection.stream.destroyed,true);
  await assert.rejects(stalled.query(begin));assert.equal(dispatched,2);
 }finally{pg.Client.prototype.connect=oldConnect;pg.Client.prototype.query=oldQuery;pg.Client.prototype.end=oldEnd}
 for(const x of [
  {...options,enabled:false},
  {...options,profile:{...profile,mode:'live'}},
  {...options,expectedReviewSha256:H('wrong review')},
  {...options,hostScope:{...hostScope,artifactManifestSha256:H('foreign artifact')}},
  {...options,clock:()=>now+61000},
  {...options,reviewPublicKeys:{tech:reviewPublicKeys.tech,operations:reviewPublicKeys.tech}},
  {...options,signatures:{...options.signatures,operations:options.signatures.tech}},
  {...options,dsns:{...dsns,[customer]:dsns[seller]}},
  {...options,dsns:{...dsns,[customer]:dsns[customer].replace('.c-5','-pooler.c-5')}},
  {...options,dsns:{...dsns,[customer]:dsns[customer].replace('SYNTHETIC_LOCAL_ONLY_'+roleKeys.indexOf(customer),'SYNTHETIC_LOCAL_ONLY_'+roleKeys.indexOf(seller))}},
  {...options,dsns:{...dsns,[customer]:dsns[customer]+'&channel_binding=require'}},
  {...options,dsns:{...dsns,[customer]:dsns[customer].replace('SYNTHETIC_LOCAL_ONLY_','SYNTHETIC%00_LOCAL_ONLY_')}},
 ])await assert.rejects(buildReviewedPgTestDriverInputs(x),/GS_PG_REVIEW_CLOSED/);
});
