import assert from 'node:assert/strict';
import {createHash,randomUUID,createHmac,randomBytes} from 'node:crypto';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
const source=resolve(process.env.GS_SOURCE_ROOT),review=resolve(process.env.GS_NODE_REVIEW_ROOT);
const req=createRequire(resolve(review,'package.json'));const {PGlite}=req('@electric-sql/pglite');const {pgcrypto}=req('@electric-sql/pglite/contrib/pgcrypto');
const chromium=createRequire(resolve(process.env.GS_E2E_ROOT,'package.json'))('playwright').chromium;
const hash=b=>createHash('sha256').update(b).digest('hex'),id=randomUUID,mac=(k,m)=>createHmac('sha256',k).update(m).digest('hex');
const dir=await mkdtemp(join(tmpdir(),'gs-0212-review-'));const dbname='gramsetu_stock_test_'+id().replaceAll('-','').slice(0,12);
const env={...process.env,GS_LOCAL_DB_DIR:dir,GS_REVIEW_TEMP_ROOT:tmpdir(),TMPDIR:tmpdir(),PYTHONDONTWRITEBYTECODE:'1',PYTHONUNBUFFERED:'1'};
let db,server,browser;
try{
 assert.equal(hash(await readFile(process.env.GS_V5_ARCHIVE)),'387b43cd4a0d652014cb520539c1ad85db0c474df1cf3521b9f94fc2cbd22062');
 const name='gramsetu_stock_test_918273645abc';
 let init=await PGlite.create(dir);await init.exec('CREATE DATABASE '+name);await init.close();
 db=await PGlite.create(dir,{database:name,extensions:{pgcrypto}});
 await db.exec(`CREATE ROLE authenticated NOLOGIN;CREATE ROLE anonymous NOLOGIN;CREATE SCHEMA neon_auth;CREATE TABLE neon_auth."user"(id uuid PRIMARY KEY,"emailVerified" boolean,email text);CREATE SCHEMA auth;CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
 const base=JSON.parse(await readFile(new URL('./baseline-sha256.json',import.meta.url)));assert.equal(base.files.length,132);for(const f of base.files){const b=await readFile(join(source,'gramsetu/marketplace/db',f.path));assert.equal(hash(b),f.sha256);await db.exec(b.toString())}
 const prior=JSON.parse(await readFile(new URL('./prior-0205-0245.json',import.meta.url)));for(const [path,d] of Object.entries(prior)){const b=await readFile(join(source,'scripts/gramsetu-commercial-payment/actor-runtime-review',path));assert.equal(hash(b),d);await db.exec(b.toString())}
 const last=await readFile(join(source,'scripts/gramsetu-commercial-payment/actor-runtime-review/0246_city_seller_decline_test.sql'));assert.equal(hash(last),'638eb9bd5180c746295f9892eb3d20b695de9f231a311f151f9225397202adeb');await db.exec(last.toString());console.log('PASS exact 132 + 0205–0246 migrations V5');
 const snap=async()=>JSON.stringify((await db.query("SELECT p.oid::regprocedure::text sig,pg_get_functiondef(p.oid) body,p.proacl::text acl FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='marketplace' ORDER BY 1")).rows);const before=await snap();
 await db.exec(await readFile(new URL('./title.sql',import.meta.url),'utf8'));assert.equal(await snap(),before);assert.ok((await db.query("SELECT pg_get_constraintdef(oid) d FROM pg_constraint WHERE conrelid='gramsetu_franchise_title_test.dispatch_intents'::regclass")).rows.some(x=>x.d==='UNIQUE (profile_id, purchase_id, review_id, operation)'));
 await db.close();db=null;
 const runner=fileURLToPath(new URL('./run-stage.py',import.meta.url));
 function stage(kind,input){const result=execFileSync('python3',[runner,kind],{env,encoding:'utf8',input,timeout:180000});for(const l of result.trim().split('\n'))if(!l.startsWith('GS_STAGE_META '))console.log(l);return result}
 const setup=stage('setup'),metaLine=setup.split('\n').find(l=>l.startsWith('GS_STAGE_META '));assert.ok(metaLine);const m=JSON.parse(metaLine.slice(14));
 db=await PGlite.create(dir,{database:name,extensions:{pgcrypto}});
 const q=async(s,p=[])=>await db.query(s,p),scalar=async(s,p=[])=>Object.values((await q(s,p)).rows[0])[0];
 const roles=['gs_test_title_finance','gs_test_title_ops'],actors=[m.finance,m.ops],verifier=id(),approver=id();
 for(const role of roles){assert.equal(await scalar("SELECT rolcanlogin OR rolinherit OR rolbypassrls OR rolsuper FROM pg_roles WHERE rolname=$1",[role]),false);assert.equal(await scalar("SELECT has_table_privilege($1,'marketplace.inventory_lots','SELECT,INSERT,UPDATE,DELETE')",[role]),false);assert.equal(await scalar("SELECT has_table_privilege($1,'gramsetu_franchise_title_test.finance_confirmation','SELECT,INSERT,UPDATE,DELETE')",[role]),false);assert.equal(await scalar("SELECT has_function_privilege($1,'marketplace.convert_city_commercial_wholesale_title(uuid,uuid,boolean)','EXECUTE')",[role]),false);}
 for(const a of actors.concat([m.buyer,m.staff,m.f.distributor_user]))await q('UPDATE neon_auth."user" SET email=$2,"emailVerified"=true WHERE id=$1',[a,'qa-'+a+'@example.invalid']);
 for(const a of [verifier,approver])await q('INSERT INTO neon_auth."user"(id,email,"emailVerified") VALUES($1,$2,true)',[a,'qa-'+a+'@example.invalid']);
 await q("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES($1,'VERIFIER'),($2,'OPERATIONS_ADMIN')",[verifier,approver]);
 const profileId=id(),authIds=[id(),id()],authority=[randomBytes(32),randomBytes(32)],wires=roles.map(()=>randomBytes(32));
 await new Promise(ok=>setTimeout(ok,1100));const now=Math.floor(Date.now()/1000),until=now+1200;
 for(const [i,a] of [verifier,approver].entries())await q('INSERT INTO gramsetu_test_private.authority_keys VALUES($1,$2,$3,$4,to_timestamp($5),to_timestamp($6))',[authIds[i],a,i?'OPERATIONS_ADMIN':'VERIFIER',authority[i],now,until]);
 const canon=async o=>await scalar('SELECT gramsetu_actor_private.canonical_arg($1::jsonb)',[JSON.stringify(o)]);
 const lanes={};for(const [i,role] of roles.entries())lanes[role]={key_id:'local-title-'+i,transport_review_sha256:hash('title transport '+role),role_review_sha256:hash('title role '+role),allowlist_sha256:await scalar('SELECT gramsetu_actor_private.effective_allowlist_sha($1)',[role]),key_sha256:hash(wires[i]),actors:[actors[i]]};
 const profile={mode:'test',profile_id:profileId,project:'synthetic-local',branch:'br-localfixture',database:name,hostname:'ep-local-native.c-5.ap-southeast-1.aws.neon.tech',origin:'https://gs-title-review.invalid',auth_issuer:'https://ep-local-native.neonauth.c-5.ap-southeast-1.aws.neon.tech',auth_audience:'https://ep-local-native.neonauth.c-5.ap-southeast-1.aws.neon.tech',auth_base:'https://ep-local-native.neonauth.c-5.ap-southeast-1.aws.neon.tech/'+name+'/auth',source_sha:'cc958c5bfaa18a95b9f93c42bb8bf0ad5f6da4d7',archive_sha256:'387b43cd4a0d652014cb520539c1ad85db0c474df1cf3521b9f94fc2cbd22062',deployment_id:'dpl_LOCALTITLEV5',backend_binding_sha256:hash(Buffer.concat(await Promise.all(['title.sql','title-panel.js'].map(n=>readFile(new URL(n,import.meta.url)))))),offer_scope_id:m.scope,pickup_slot_id:m.slot,merchant_account_id:await scalar('SELECT merchant_account_id FROM marketplace.commercial_merchant_seller_scopes WHERE id=(SELECT merchant_scope_id FROM marketplace.city_commercial_offer_scopes WHERE id=$1)',[m.scope]),provider_account_id:m.account,max_quantity:1,valid_from:now,valid_until:until,lanes};
 const profileSha=hash(await canon(profile)),signed='GS-TEST-PROFILE-v1|'+profileSha+'|'+authIds.join('|');
 // Independent cryptographically valid negative admissions in disposable rollback
 // transactions: authority-key domain collision and different exact purchase.
 for(const bad of ['authority-key','different-packet']){
  await db.exec('BEGIN');
  try{
   const badId=id(),candidate=structuredClone(profile);candidate.profile_id=badId;
   const badWires=[...wires];if(bad==='authority-key'){badWires[0]=authority[0];candidate.lanes[roles[0]].key_sha256=hash(authority[0]);}
   const badSha=hash(await canon(candidate)),badSigned='GS-TEST-PROFILE-v1|'+badSha+'|'+authIds.join('|');
   await q('INSERT INTO gramsetu_test_private.profiles VALUES($1,$2::jsonb,$3,$4,$5,$6,$7)',[badId,JSON.stringify(candidate),badSha,...authIds,...authority.map(k=>mac(k,badSigned))]);
   let alt=m.purchase;if(bad==='different-packet'){
    alt=await scalar(`INSERT INTO marketplace.city_commercial_wholesale_purchase_evidence(source_lot_id,source_offer_scope_id,origin_supply_link_id,transfer_id,seller_organisation_id,franchise_organisation_id,franchise_location_id,franchise_merchant_scope_id,mode,accepted_quantity,unit_minor,paid_minor,currency,purchase_contract_sha256,supplier_invoice_sha256,physical_segregation_sha256,payment_reference_sha256,private_evidence_reference,finance_verified_by,payment_reconciled_at,evidence_verified_at,expires_at,title_authorized) SELECT $1,source_offer_scope_id,origin_supply_link_id,(SELECT transfer_id FROM marketplace.inventory_transfer_receipts WHERE destination_lot_id=$1),seller_organisation_id,franchise_organisation_id,franchise_location_id,franchise_merchant_scope_id,mode,accepted_quantity,unit_minor,paid_minor,currency,purchase_contract_sha256,supplier_invoice_sha256,physical_segregation_sha256,$2,$3,finance_verified_by,payment_reconciled_at,evidence_verified_at,expires_at,title_authorized FROM marketplace.city_commercial_wholesale_purchase_evidence WHERE id=$4 RETURNING id`,[m.lot,hash('alternate disposable purchase'),id(),m.purchase]);
   }
   for(const [i,lane] of roles.entries()){const purchase=i===1?alt:m.purchase,msg=['GS-TEST-FRANCHISE-TITLE-ADMISSION-v3',badSha,lane,purchase,m.review,until].join('|');await q('INSERT INTO gramsetu_franchise_title_test.signed_admission VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[badId,lane,purchase,m.review,badWires[i],until,...authority.map(k=>mac(k,msg))]);}
   await db.exec('SET SESSION AUTHORIZATION '+roles[0]);
   await assert.rejects(scalar('SELECT gramsetu_franchise_title_runtime.challenge()'),e=>e.code==='42501');
  }finally{await db.exec('ROLLBACK');await db.exec('SET SESSION AUTHORIZATION postgres;RESET ROLE');}
 }
 console.log('PASS actual dual-signed authority key collision and different exact purchase admissions denied, negative rollback');
 await q('INSERT INTO gramsetu_test_private.profiles VALUES($1,$2::jsonb,$3,$4,$5,$6,$7)',[profileId,JSON.stringify(profile),profileSha,...authIds,...authority.map(k=>mac(k,signed))]);
 let serial=Promise.resolve();
 function call(a,i,op,args,alter={}){const task=serial.then(async()=>{const digest=hash(await canon(args));await db.exec('BEGIN');try{const lane=roles[i];await db.exec('SET SESSION AUTHORIZATION '+lane);const ch=await scalar('SELECT gramsetu_franchise_title_runtime.challenge()');assert.equal(ch.profile_sha256,profileSha);assert.equal(ch.allowlist_sha256,lanes[lane].allowlist_sha256);const ex=alter.expired?Math.floor(Date.now()/1000)-1:Math.floor(Date.now()/1000)+15,session=alter.trustedSession||hash('local-session-'+a),purchase=alter.purchase||m.purchase,reviewId=m.review;
 const fields=['GS-TEST-FRANCHISE-TITLE-v3',profileSha,ch.deployment_id,ch.project,ch.branch,ch.database,ch.lane,ch.key_id,ch.transport_review_sha256,ch.role_review_sha256,ch.allowlist_sha256,ch.xid,ch.pid,a,session,purchase,reviewId,op,digest,ex];const sql='SELECT gramsetu_franchise_title_runtime.execute($1,$2,$3,$4,$5,$6::jsonb,$7,$8)';
 const out=await scalar(sql,[a,alter.session||session,purchase,reviewId,op,JSON.stringify(args),ex,alter.bad?'0'.repeat(64):mac(wires[i],fields.join('|'))]);if(alter.second){await db.exec('SAVEPOINT once');await assert.rejects(scalar(sql,[a,session,purchase,reviewId,op,JSON.stringify(args),ex,mac(wires[i],fields.join('|'))]),e=>e.code==='42501'&&e.message.includes('transaction already consumed'));await db.exec('ROLLBACK TO SAVEPOINT once;RELEASE SAVEPOINT once');}await db.exec('COMMIT');return out;
 }catch(e){await db.exec('ROLLBACK');throw e}finally{await db.exec('SET SESSION AUTHORIZATION postgres;RESET ROLE')}});serial=task.catch(()=>{});return task;}
 await assert.rejects(call(actors[0],0,'READ',{}),e=>e.code==='42501');
 for(const [i,lane] of roles.entries()){const msg=['GS-TEST-FRANCHISE-TITLE-ADMISSION-v3',profileSha,lane,m.purchase,m.review,until].join('|');await q('INSERT INTO gramsetu_franchise_title_test.signed_admission VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[profileId,lane,m.purchase,m.review,wires[i],until,...authority.map(k=>mac(k,msg))]);if(i===0)await assert.rejects(call(actors[0],0,'ADMIT',{}),e=>e.code==='42501');}
 const deny=(...x)=>assert.rejects(call(...x),e=>e.code==='42501');
 await deny(actors[1],1,'APPROVE_RETAIL',{requestId:id(),confirmed:true});await deny(actors[1],1,'CONVERT_TITLE',{requestId:id(),confirmed:true});
 await deny(actors[0],0,'CONVERT_TITLE',{requestId:id(),confirmed:true});await deny(actors[1],1,'CONFIRM_PAID_REVIEW',{requestId:id(),confirmed:true});await deny(m.buyer,0,'READ',{});await deny(m.staff,1,'READ',{});await deny(m.f.distributor_user,1,'READ',{});await deny(actors[0],0,'READ',{}, {bad:true});await deny(actors[0],0,'READ',{}, {expired:true});await deny(actors[0],0,'READ',{}, {purchase:id()});await deny(actors[0],0,'READ',{}, {session:hash('different')});assert.equal((await call(actors[0],0,'READ',{}, {second:true})).financeConfirmed,false);
 const tokens=new Map(actors.concat([m.buyer,m.staff,m.f.distributor_user]).map(a=>[id(),a]));const tokenFor=a=>[...tokens].find(x=>x[1]===a)[0];const ui=await readFile(new URL('./title-panel.js',import.meta.url));
 const requests={};let origin,dropped=false,financePreparedResolve,financeReleaseResolve;const financePrepared=new Promise(ok=>financePreparedResolve=ok),financeRelease=new Promise(ok=>financeReleaseResolve=ok);const json=(res,o)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(o))};const scopePath=i=>'/workspace/ops/franchise-title-'+(i===0?'finance':'ops');
 const opsFor=i=>i===0?['CONFIRM_PAID_REVIEW']:['APPROVE_RETAIL','CONVERT_TITLE'];
 server=createServer(async(r,res)=>{res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');try{const token=(r.headers.cookie||'').match(/^qa=([0-9a-f-]+)$/)?.[1],a=tokens.get(token),i=actors.indexOf(a);if(!a)throw Error();const trustedSession=hash('local-session-token:'+token);
 if(r.method==='GET'&&r.url==='/'){res.setHeader('Content-Type','text/html;charset=utf-8');return res.end(`<!doctype html><html lang=hi><meta charset=utf-8><main id="app"></main><script type=module>import {admitTitleScope,mountFranchiseTitle} from '/title.js';const actor='${a}',expected='${scopePath(i)}';const path=location.hash.slice(1)||expected;const role=path.endsWith('-finance')?'FINANCE':'OPS';async function send(op,args,scope){let r=await fetch('/api/gramsetu/local-test/franchise-title/'+role+'/'+op,{method:'POST',headers:{'Content-Type':'application/json','x-gramsetu-expected-actor':actor,...(scope?{'x-gramsetu-title-scope':scope}:{})},body:JSON.stringify(args)});if(!r.ok||r.headers.get('content-type')!=='application/json')throw Error();const t=await r.text();if(t.length>1000)throw Error();return JSON.parse(t)}const c={enabled:true,mode:'test',actor,path,isCurrent:()=>true,getSession:async()=>{let r=await fetch('/local-session',{cache:'no-store'});return r.ok?r.json():null},admit:p=>send('ADMIT',{}),request:(v,op,args)=>send(op,args,v.scopeSha256)};const v=await admitTitleScope(c);if(v){const link=document.createElement('a');link.textContent='आवंटित स्वामित्व समीक्षा';link.href='#'+v.path;document.querySelector('#app').append(link);await mountFranchiseTitle(document.querySelector('#app'),v)}document.documentElement.dataset.titleReady='true'</script>`)}
 if(r.method==='GET'&&r.url==='/local-session')return json(res,{user:{id:a}});
 if(r.method==='GET'&&r.url==='/title.js'){res.setHeader('Content-Type','application/javascript');return res.end(ui)}
 if(i<0||r.method!=='POST'||r.headers.origin!==origin||r.headers['sec-fetch-site']!=='same-origin'||r.headers['content-type']!=='application/json'||r.headers['x-gramsetu-expected-actor']!==a)throw Error();const prefix='/api/gramsetu/local-test/franchise-title/'+(i===0?'FINANCE':'OPS')+'/';const op=r.url.slice(prefix.length);if(!r.url.startsWith(prefix)||!['ADMIT','READ','ACK',...opsFor(i)].includes(op))throw Error();let b='';for await(const c of r){b+=c;if(b.length>400)throw Error()}const args=JSON.parse(b),keys=Object.keys(args).sort().join(',');if(['ADMIT','READ'].includes(op)?keys!=='':op==='ACK'?keys!=='operation,requestId'||!opsFor(i).includes(args.operation):keys!=='confirmed,requestId'||args.confirmed!==true)throw Error();
 const admission=await call(a,i,'ADMIT',{}, {trustedSession});if(op==='ADMIT')return json(res,admission);
 if(r.headers['x-gramsetu-title-scope']!==admission.scopeSha256)throw Error();
 if(opsFor(i).includes(op)){if(admission.readbackOnly)throw Error();await call(a,i,'PREPARE',{operation:op,requestId:args.requestId},{trustedSession});if(op==='CONFIRM_PAID_REVIEW'){financePreparedResolve({session:trustedSession,requestId:args.requestId});await financeRelease;}}
 const d=await call(a,i,op,args,{trustedSession});if(d.scopeSha256!==admission.scopeSha256)throw Error();if(opsFor(i).includes(op)){requests[op]={args,session:trustedSession};if(op==='APPROVE_RETAIL'&&!dropped){dropped=true;res.destroy();return;}}
 return json(res,d)
 }catch{res.statusCode=403;res.end('unavailable')}});
 await new Promise((ok,fail)=>{server.on('error',fail);server.listen(0,'127.0.0.1',ok)});origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true,executablePath:process.env.GS_CHROMIUM,args:['--no-sandbox']});
 async function pageFor(a,width,{newSession=false,path}={}){const ctx=await browser.newContext({viewport:{width,height:900}});let token=tokenFor(a);if(newSession){token=id();tokens.set(token,a);}await ctx.addCookies([{name:'qa',value:token,url:origin,httpOnly:true,sameSite:'Strict'}]);const page=await ctx.newPage();await page.goto(origin+(path?'#'+path:''));return page}
 const f=await pageFor(actors[0],390),o=await pageFor(actors[1],1440);await f.getByText('वित्त समीक्षा बाकी').waitFor();await o.getByText('वित्त समीक्षा बाकी').waitFor();assert.equal(await o.getByRole('button',{name:'खुदरा अनुमति पुष्ट करें'}).count(),0);
 const wrong=await pageFor(actors[0],390,{path:scopePath(1)});await wrong.locator('html[data-title-ready=true]').waitFor();assert.equal(await wrong.getByRole('heading',{name:'फ्रेंचाइजी स्वामित्व · नियंत्रित परीक्षण'}).count(),0);assert.equal(await wrong.getByText('आवंटित स्वामित्व समीक्षा').count(),0);
 await f.getByRole('button',{name:'वित्त समीक्षा पुष्ट करें'}).click();await f.getByText('स्पष्ट पुष्टि आवश्यक है').waitFor();await f.getByRole('checkbox').check();await f.getByRole('button',{name:'वित्त समीक्षा पुष्ट करें'}).click();
 const pre=await Promise.race([financePrepared,new Promise((_,rej)=>{const t=setTimeout(()=>rej(Error('finance PREPARE timeout')),15000);t.unref()})]);
 try{
  // Actual second browser cookie/session while original native PREPARE is
  // committed but original ACT is deliberately not yet dispatched.
  const f2=await pageFor(actors[0],390,{newSession:true});await f2.getByText('UNKNOWN · केवल सर्वर की वर्तमान स्थिति। नई कार्रवाई बंद।').waitFor();
  assert.equal(await f2.getByRole('button',{name:'वित्त समीक्षा पुष्ट करें'}).count(),0);
  const token=(await f2.context().cookies()).find(x=>x.name==='qa').value,session=hash('local-session-token:'+token);assert.notEqual(session,pre.session);
  const a=await call(actors[0],0,'ADMIT',{}, {trustedSession:session});assert.equal(a.readbackOnly,true);
  assert.equal((await call(actors[0],0,'READ',{}, {trustedSession:session})).financeConfirmed,false);
  await assert.rejects(call(actors[0],0,'PREPARE',{operation:'CONFIRM_PAID_REVIEW',requestId:id()},{trustedSession:session}),e=>e.code==='42501'&&e.message.includes('global operation already prepared'));
  await assert.rejects(call(actors[0],0,'CONFIRM_PAID_REVIEW',{requestId:pre.requestId,confirmed:true},{trustedSession:session}),e=>e.code==='42501');
  assert.equal(await f2.evaluate(async({actor,scope,requestId})=>(await fetch('/api/gramsetu/local-test/franchise-title/FINANCE/CONFIRM_PAID_REVIEW',{method:'POST',headers:{'Content-Type':'application/json','x-gramsetu-expected-actor':actor,'x-gramsetu-title-scope':scope},body:JSON.stringify({requestId,confirmed:true})})).status,{actor:actors[0],scope:a.scopeSha256,requestId:id()}),403);
  assert.equal(await scalar('SELECT count(*)::int FROM gramsetu_franchise_title_test.dispatch_intents'),1);assert.equal(await scalar('SELECT count(*)::int FROM gramsetu_franchise_title_test.finance_confirmation'),0);
  console.log('PASS V3 actual fresh cookie before ACT readback-only, new global PREPARE and old request ACT denied, original intent unchanged');
 }finally{financeReleaseResolve()}
 await f.getByText('वित्त समीक्षा पुष्ट',{exact:true}).waitFor();
 await o.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await o.getByRole('button',{name:'खुदरा अनुमति पुष्ट करें'}).waitFor();await o.getByRole('checkbox').check();await o.getByRole('button',{name:'खुदरा अनुमति पुष्ट करें'}).click();await o.getByText('UNKNOWN · पुष्टि नहीं मिली। केवल स्थिति पढ़ें; दुबारा कार्रवाई न करें।').waitFor();
 await o.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await o.getByText('खुदरा अनुमति पुष्ट',{exact:true}).waitFor();assert.equal(await o.getByRole('button',{name:'समीक्षित स्वामित्व बदलें'}).count(),0);
 await o.reload();await o.getByText('खुदरा अनुमति पुष्ट',{exact:true}).waitFor();await o.getByText('UNKNOWN · केवल सर्वर की वर्तमान स्थिति। नई कार्रवाई बंद।').waitFor();assert.equal(await o.getByRole('button',{name:'समीक्षित स्वामित्व बदलें'}).count(),0);
 const oldSession=requests.APPROVE_RETAIL.session,oldScope=(await call(actors[1],1,'ADMIT',{}, {trustedSession:oldSession})).scopeSha256;
 assert.equal((await call(actors[1],1,'ADMIT',{}, {trustedSession:oldSession})).readbackOnly,true);
 const fresh=await pageFor(actors[1],1440,{newSession:true});await fresh.getByRole('button',{name:'समीक्षित स्वामित्व बदलें'}).waitFor();
 const freshToken=(await fresh.context().cookies()).find(x=>x.name==='qa').value,freshSession=hash('local-session-token:'+freshToken);
 const nextAdmission=await call(actors[1],1,'ADMIT',{}, {trustedSession:freshSession});assert.equal(nextAdmission.readbackOnly,false);assert.notEqual(nextAdmission.scopeSha256,oldScope);
 await assert.rejects(call(actors[1],1,'PREPARE',{operation:'APPROVE_RETAIL',requestId:id()},{trustedSession:freshSession}),e=>e.code==='42501'&&e.message.includes('global operation already prepared'));
 await assert.rejects(call(actors[1],1,'APPROVE_RETAIL',{requestId:requests.APPROVE_RETAIL.args.requestId,confirmed:true},{trustedSession:freshSession}),e=>e.code==='42501');
 assert.equal(await fresh.evaluate(async({actor,scope,requestId})=>(await fetch('/api/gramsetu/local-test/franchise-title/OPS/APPROVE_RETAIL',{method:'POST',headers:{'Content-Type':'application/json','x-gramsetu-expected-actor':actor,'x-gramsetu-title-scope':scope},body:JSON.stringify({requestId,confirmed:true})})).status,{actor:actors[1],scope:nextAdmission.scopeSha256,requestId:id()}),403);
 console.log('PASS V3 actual fresh cookie after lost ACK cannot reprepare prior operation, distinct next operation admitted from exact committed result');

 assert.equal(await fresh.evaluate(async({actor,scope})=>(await fetch('/api/gramsetu/local-test/franchise-title/OPS/READ',{method:'POST',headers:{'Content-Type':'application/json','x-gramsetu-expected-actor':actor,'x-gramsetu-title-scope':scope},body:'{}'})).status,{actor:actors[1],scope:oldScope}),403);
 await fresh.getByRole('checkbox').check();await fresh.getByRole('button',{name:'समीक्षित स्वामित्व बदलें'}).click();await fresh.getByText('स्वामित्व बदला',{exact:true}).waitFor();await fresh.reload();await fresh.getByText('स्वामित्व बदला',{exact:true}).waitFor();
 for(const a of [m.buyer,m.staff,m.f.distributor_user]){const p=await pageFor(a,390);await p.locator('html[data-title-ready=true]').waitFor();assert.equal(await p.getByRole('heading',{name:'फ्रेंचाइजी स्वामित्व · नियंत्रित परीक्षण'}).count(),0);assert.equal(await p.getByText('आवंटित स्वामित्व समीक्षा').count(),0);assert.equal(await p.evaluate(async()=> (await fetch('/api/gramsetu/local-test/franchise-title/OPS/READ',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status),403);assert.equal(await p.evaluate(async()=> (await fetch('/api/gramsetu/rpc/private/convert_city_commercial_wholesale_title',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status),403)}
 for(const [op,{args,session}] of Object.entries(requests)){const i=op==='CONFIRM_PAID_REVIEW'?0:1;const a=actors[i];assert.equal((await call(a,i,op,args,{trustedSession:session})).testOnly,true);await assert.rejects(call(a,i,op,{requestId:id(),confirmed:true},{trustedSession:session}),e=>e.code==='22023')}
 assert.equal(await scalar('SELECT count(*)::int FROM marketplace.city_commercial_wholesale_title_conversions'),1);assert.equal(await scalar('SELECT count(*)::int FROM gramsetu_franchise_title_test.finance_confirmation'),1);
 assert.equal(await scalar('SELECT count(*)::int FROM gramsetu_franchise_title_test.dispatch_intents'),3);assert.equal(await scalar('SELECT count(*)::int FROM gramsetu_franchise_title_test.dispatch_acks'),2);
 await q('INSERT INTO gramsetu_franchise_title_test.signed_revocations VALUES($1,$2)',[profileId,roles[1]]);await fresh.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await fresh.getByRole('heading',{name:'फ्रेंचाइजी स्वामित्व · नियंत्रित परीक्षण'}).waitFor({state:'detached'});assert.equal(await fresh.getByText('आवंटित स्वामित्व समीक्षा').count(),0);await deny(actors[1],1,'READ',{});await deny(actors[0],0,'READ',{});
 console.log('PASS V2 native durable UNKNOWN dispatch latch, same-session refresh/reload readback-only, fresh authorized session, two acknowledged and one unknown; cross-session scope/role/private links and raw RPC ingress denied');
 console.log('PASS actual 390/1440 signed Finance/Ops title panel and exact native fresh transaction replay, outsider and revoke denied');
 await browser.close();browser=null;await new Promise(ok=>server.close(ok));server=null;await db.close();db=null;
 stage('finish',JSON.stringify(m));
 console.log('PASS same disposable committed V5 title, native downstream franchise buyer order/payment/receipt and exact lineage');
}finally{if(browser)await browser.close();if(server)await new Promise(ok=>server.close(ok));if(db)await db.close();await rm(dir,{recursive:true,force:true})}
