/** Exact 132+0205–0212 closed stack; one disposable local replay, no hosted access. */
import assert from 'node:assert/strict';import {PGlite} from '@electric-sql/pglite';import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';import {readFile,mkdtemp,rm,cp} from 'node:fs/promises';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import {tmpdir} from 'node:os';import {join} from 'node:path';import {fileURLToPath} from 'node:url';
const baselineRoot=new URL('../../../gramsetu/marketplace/db/',import.meta.url),DB='gramsetu_stock_test_918273645abc',D=await mkdtemp(join(tmpdir(),'gs-0212-review-'));
const first=await PGlite.create(D);await first.exec('CREATE DATABASE '+DB);await first.close();let db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});let checkpoint23=null;
const sha=x=>createHash('sha256').update(x).digest('hex');
const v=async(q,p=[])=>Object.values((await db.query(q,p)).rows[0])[0],deny=async(q,p=[])=>assert.rejects(()=>db.query(q,p),e=>e.code==='42501');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const catalog=async()=>({f:(await db.query("SELECT p.oid::regprocedure::text sig,p.prosrc body,pg_get_functiondef(p.oid) def,p.proacl::text acl,pg_get_userbyid(p.proowner) owner,p.prosecdef,p.provolatile,p.proparallel,p.proconfig,p.proisstrict,p.proleakproof,p.procost,p.prorows,p.prorettype::regtype::text result FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='marketplace' ORDER BY sig")).rows,p:(await db.query("SELECT * FROM pg_policies WHERE schemaname='marketplace' ORDER BY tablename,policyname")).rows});
const role=async r=>{await db.exec('RESET SESSION AUTHORIZATION');await db.exec('SET SESSION AUTHORIZATION '+r)};
let closed=false;
try{
 await db.exec(`CREATE ROLE authenticated NOLOGIN;CREATE ROLE anonymous NOLOGIN;CREATE SCHEMA neon_auth;CREATE TABLE neon_auth."user"(id uuid PRIMARY KEY,"emailVerified" boolean,email text);CREATE SCHEMA auth;CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
 const baseline=JSON.parse(await readFile(new URL('./baseline-sha256.json',import.meta.url),'utf8'));
 const files=(await readFile(new URL('checks/p0_checkout_replay_order.txt',baselineRoot),'utf8')).trim().split(/\r?\n/).filter(Boolean);
 assert.equal(baseline.commit,'7b8e179e8fdbce47b08e1633dc6b1db4e3424154');assert.equal(baseline.files.length,132);
 assert(files.length>=132);assert.deepEqual(files.slice(0,132),baseline.files.map(x=>x.path));
 for(const [i,f] of files.slice(0,132).entries()){
  assert.match(f,/^(?:[a-zA-Z0-9_-]+\/)*[0-9]{4}_[a-zA-Z0-9_-]+\.sql$/);
  const b=await readFile(new URL(f,baselineRoot));assert.equal(sha(b),baseline.files[i].sha256,'Baseline content drift '+f);
  await db.exec(b.toString());if((i+1)%30===0)console.log('replayed',i+1);
 }
 const manifest=JSON.parse(await readFile(new URL('./stack-sha256.json',import.meta.url),'utf8'));
 const expectedManifest=[{"path":"0205_city_commercial_server_actor_runtime.sql","sha256":"e2c0d0cc5ac015e1b5959044d48ece432a8244600a41a643e73cab2cc745c470"},{"path":"0206_city_commercial_core_actor_wiring.sql","sha256":"632ca4bde5d4c4d97b277d19e292f31e42abeb262f38bb055e41932d67438173"},{"path":"0207_city_commercial_delivery_membership_documents.sql","sha256":"651309c40e2958c639611acfb5ed5817623b31f0fea902d6d8fa5db1464790c6"},{"path":"0208_city_commercial_source_inbound.sql","sha256":"aef9d4f703fca828d0160b5f1d2b806f25914cf28e8447d53a10663f653b73fb"},{"path":"0209_city_operational_actor_runtime.sql","sha256":"51c1ceed15ff0d71cae177c70bca4637707a0393a56e06bc79fbe6d9f07630e4"},{"path":"0210_city_operational_actor_wiring.sql","sha256":"6a1f4769b011d5e00df29beab247459aae250ce3e5bd281392db34a978aad317"},{"path":"0211_city_commercial_home_online_admission_foundation.sql","sha256":"06637a04f0e627fd227d8aaa2d4ed99ada4736b04cd00be585ba47378e0a65de"},{"path":"0212_city_catalogue_stock_operational_wiring.sql","sha256":"14cc1f8c1fbfbdf2286dbcaf3e8106e4ae4d2fd22cbbf82207c1f84f183fcfcd"}];
 assert.deepEqual(manifest,expectedManifest);
 const sqls=[];for(const x of manifest){const s=await readFile(new URL('./'+x.path,import.meta.url),'utf8');assert.equal(sha(s),x.sha256);sqls.push(s);}
 for(let i=0;i<4;i++){await db.exec(sqls[i]);console.log('replayed',manifest[i].path,manifest[i].sha256)}
 assert.equal(await v('SELECT gramsetu_actor_private.reviewed_actor_wiring()'),false);
 assert.equal(await v('SELECT gramsetu_actor_private.live_core_cutover_enabled()'),false);
 assert.equal(await v('SELECT count(*)::int FROM gramsetu_actor_private.binding'),0);

 {
 const before=await catalog(),contract=JSON.parse(await readFile(new URL('./0209-operational-first-tranche.json',import.meta.url),'utf8')),sql=sqls[4];
 assert.equal(Object.keys(contract).length,14);console.log('0209 SHA',sha(sql));
 const tamper=before.f.find(x=>x.sig==='marketplace.issue_my_city_commercial_membership_document(uuid,uuid,uuid,boolean)');
 await db.exec(tamper.def.replace(tamper.body,tamper.body+'\n-- local source drift\n'));
 await assert.rejects(()=>db.exec(sql),/0209 canonical source drift/);await db.exec('ROLLBACK');await db.exec(tamper.def);
 await db.exec(sql);const after=await catalog();assert.equal(after.f.length,before.f.length);assert.deepEqual(after.p,before.p);
 const underlying=new Set([...Object.values(contract).map(x=>x.signature.replace('gramsetu_ops_runtime.','marketplace.')),'marketplace.current_auth_user_id()']);
 let aclAdds=0;for(const old of before.f){const n=after.f.find(x=>x.sig===old.sig);const {acl,...meta}=n,{acl:prior,...priorMeta}=old;assert.deepEqual(meta,priorMeta,'canonical source/meta changed '+old.sig);
 if(underlying.has(old.sig)){assert(acl.includes('gs_ops_wrapper_owner=X/'));assert.equal(acl.replace(/,gs_ops_wrapper_owner=X\/[^,}]+/,''),prior);aclAdds++}else assert.equal(acl,prior)
 }
 assert.equal(aclAdds,15);
 assert.equal(await v('SELECT gramsetu_ops_private.reviewed_wiring()'),false);assert.equal(await v('SELECT count(*)::int FROM gramsetu_ops_private.lane_binding'),0);assert.equal(await v('SELECT count(*)::int FROM gramsetu_ops_private.operation_grants'),0);assert.equal(await v('SELECT count(*)::int FROM marketplace.city_commercial_live_launch_releases'),0);
 const common=['gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text)','gramsetu_ops_runtime.challenge(uuid)','gramsetu_ops_runtime.confirm_actor()'];
 for(const r of ['gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc']){
  const expected=[...common,...Object.values(contract).filter(x=>x.lanes.includes(r)).map(x=>x.signature)].sort();
  const actual=(await db.query("SELECT p.oid::regprocedure::text sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT IN('pg_catalog','information_schema','pg_toast') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$' AND has_schema_privilege($1,n.oid,'USAGE') AND has_function_privilege($1,p.oid,'EXECUTE') ORDER BY 1",[r])).rows.map(x=>x.sig);assert.deepEqual(actual,expected);
  const digest=sha(JSON.stringify(expected));assert.equal(await v('SELECT gramsetu_ops_private.effective_allowlist_sha($1)',[r]),digest);console.log('EXACT OPS ACL SHA',r,digest,'count',expected.length);
  assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[r]),false);await role(r);
  await deny('SELECT * FROM gramsetu_ops_private.operation_grants');await deny('SELECT * FROM marketplace.orders');await deny('SELECT marketplace.read_my_city_commercial_enrollments()');await deny('SELECT gramsetu_actor_runtime.challenge()');await deny('SELECT gramsetu_ops_runtime.challenge($1)',[A]);
  await db.exec('BEGIN');await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[A]);await db.query("SELECT set_config('gramsetu.ops_actor',$1,true)",[B]);await deny("SELECT gramsetu_ops_runtime.bind_actor($1,$2,$3,'read_my_city_commercial_enrollments','self_list',NULL,$4,$5,$6)",[A,B,'a'.repeat(64),'b'.repeat(64),Math.floor(Date.now()/1000)+10,'c'.repeat(64)]);await db.exec('ROLLBACK');
  await deny('SELECT gramsetu_ops_runtime.confirm_actor()');await role('postgres');
 }
 // Existing shopping roles cannot access operations; all six-wrapper ACLs unchanged.
 for(const [r,digest] of [['gs_live_customer_rpc','989e10fc42d02c43e17c3cf44acab851a77f3aacbd32dbb7f9748406ef2ddc8c'],['gs_live_seller_rpc','b5f6c552d9beca0ccc9787144a4d23189a5d3649a170c08d9306393226d10c59']]){
  assert.equal(await v('SELECT gramsetu_actor_private.effective_allowlist_sha($1)',[r]),digest);await role(r);await deny('SELECT gramsetu_ops_runtime.challenge($1)',[A]);await role('postgres')
 }
 await db.query('INSERT INTO neon_auth."user"(id,"emailVerified") VALUES($1,false),($2,true)',[A,B]);
 assert.equal(await v("SELECT gramsetu_ops_private.staff_lane_current($1,'gs_ops_applicant_rpc')",[A]),false);assert.equal(await v("SELECT gramsetu_ops_private.staff_lane_current($1,'gs_ops_applicant_rpc')",[B]),true);assert.equal(await v("SELECT gramsetu_ops_private.staff_lane_current($1,'gs_ops_verifier_rpc')",[B]),false);
 // Evaluate actual table CHECK predicates for every mutation, and typed assignment lane
 // split from the exact stored function body; never enable or replace closed wiring.
 const checks=(await db.query("SELECT pg_get_expr(conbin,conrelid) AS expr FROM pg_constraint WHERE conrelid='gramsetu_ops_private.operation_grants'::regclass AND contype='c'")).rows.map(x=>x.expr);
 const digestCheck=checks.find(x=>x.includes('approved_args_sha256 IS NOT NULL'));
 assert(digestCheck && digestCheck.includes('read_city_commercial_enrollment_policy'));
 const readOnly=new Set(['read_city_commercial_enrollment_policy','read_my_city_commercial_enrollments','read_my_city_commercial_actor_activations','list_my_city_commercial_membership_documents','read_my_city_commercial_membership_document','list_my_city_commercial_enrollment_review_work']);
 let mutationCount=0;
 for(const n of Object.keys(contract)){
  const q='SELECT '+digestCheck+' FROM (SELECT $1::text AS operation,$2::text AS approved_args_sha256) t';
  assert.equal(await v(q,[n,null]),readOnly.has(n),n+' exact digest guard');
  assert.equal(await v(q,[n,'a'.repeat(64)]),true);
  if(!readOnly.has(n))mutationCount++;
 }
 assert.equal(mutationCount,8);
 const act=(await db.query("SELECT prosrc FROM pg_proc WHERE oid='gramsetu_ops_runtime.act_my_city_commercial_enrollment_review(uuid,uuid,text,boolean)'::regprocedure")).rows[0].prosrc;
 const pred=act.match(/IF p_confirmed IS DISTINCT FROM true OR NOT coalesce\((.*),false\) THEN RAISE EXCEPTION '0209 assignment lane action denied'/)[1];
 for(const lane of ['gs_ops_verifier_rpc','gs_ops_activator_rpc','gs_ops_applicant_rpc']){
  await role(lane);
  for(const action of ['ATTEST','BIND_PENDING','ACTIVATE','OTHER',null]){
   const expected=lane==='gs_ops_verifier_rpc'?action==='ATTEST':lane==='gs_ops_activator_rpc'?['BIND_PENDING','ACTIVATE'].includes(action):false;
   assert.equal(await v('SELECT coalesce(('+pred.replaceAll('p_action','$1::text')+'),false)',[action]),expected,lane+' / '+action);
  }
  await role('postgres');
 }
 console.log('PASS actual catalog mutation-digest CHECK expression (8 write route names, 6 read names), stored typed action predicate all 15 role/action combinations; no wiring enabled.');
 await role('authenticated');await db.exec('BEGIN');await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[A]);assert.equal(await v('SELECT marketplace.current_auth_user_id()'),A);await deny('SELECT gramsetu_ops_runtime.challenge($1)',[A]);await db.exec('ROLLBACK');
 console.log('PASS exact 132+0205+0206+0207+0208+0209 default-closed combined: canonical 492 function source/owner/config unchanged, 47 policies unchanged, only 15 exact NOLOGIN ops wrapper-owner EXECUTE additions, stale doc hash rejects, empty registry and no LIVE release, exact lane ACL digests, unverified account/staff denial, cross-commerce role denial, legacy auth unchanged. Full exact combined local replay; no hosted activation.');
 }
 await db.exec('SET SESSION AUTHORIZATION postgres');
 {
 const before=await catalog(),expected=JSON.parse(await readFile(new URL('./0210-expected-bodies.json',import.meta.url),'utf8')),sql=sqls[5];
 const tamper=before.f.find(x=>x.sig==='marketplace.submit_registration(text,text,jsonb,jsonb,uuid)');
 await db.exec(tamper.def.replace(tamper.body,tamper.body+'\n-- local drift\n'));await assert.rejects(()=>db.exec(sql),/0210 exact source\/owner\/ACL drift/);await db.exec('ROLLBACK');await db.exec(tamper.def);
 await db.exec(sql);const after=await catalog();assert.equal(after.f.length,before.f.length);assert.deepEqual(after.p,before.p);
 let n=0;for(const a of before.f){const b=after.f.find(x=>x.sig===a.sig);let {def,body,...meta}=b,{def:oldDef,body:oldBody,...oldMeta}=a;if(['marketplace.attest_city_commercial_business_role(uuid,text,uuid,boolean)','marketplace.bind_city_commercial_pending_role(uuid,uuid,boolean)','marketplace.activate_city_commercial_business_role(uuid,uuid,boolean)'].includes(a.sig)){assert(oldMeta.acl.includes('gs_ops_wrapper_owner=X/'));assert.equal(meta.acl,oldMeta.acl.replace(/,gs_ops_wrapper_owner=X\/[^,}]+/,''));delete oldMeta.acl;delete meta.acl}assert.deepEqual(meta,oldMeta);if(expected[a.sig]){assert.equal(body,expected[a.sig]);assert.equal(def,oldDef.replace(oldBody,()=>body));n++}else{assert.equal(body,oldBody);assert.equal(def,oldDef)}}
 assert.equal(n,17);for(const [lane,shaExpected] of [['gs_ops_applicant_rpc','516a60a2b05acf2079006ab77e3b0b5cf6121198c3aabfe3520ee4b1be674441'],['gs_ops_verifier_rpc','14442927ed3bc2f6c1ac58bdf23cced2017dce1cfdb4d483885320864ab19072'],['gs_ops_activator_rpc','5eba87f7313a7ba3a1b6297f2ddcfb5848908eab73bc3f42e19c8f6773b81026']])assert.equal(await v('SELECT gramsetu_ops_private.effective_allowlist_sha($1)',[lane]),shaExpected);
 for(const r of ['gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc']){assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[r]),false);await role(r);await deny('SELECT marketplace.current_auth_user_id()');await deny('SELECT gramsetu_ops_runtime.challenge($1)',[A]);await role('postgres')}
 await role('authenticated');await db.exec('BEGIN');await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[A]);await db.query("SELECT set_config('gramsetu.ops_actor',$1,true)",[B]);assert.equal(await v('SELECT marketplace.current_auth_user_id()'),A);await db.exec('ROLLBACK');await role('postgres');
 assert.equal(await v('SELECT gramsetu_ops_private.reviewed_wiring()'),false);assert.equal(await v('SELECT count(*)::int FROM gramsetu_ops_private.operation_grants'),0);
 console.log('PASS 132+0205–0210 exact native source drift, 17 body-only changes, 492 canonical metadata/ACL and 47 policy legacy parity, ops runtime denied/no login/empty and legacy actor unchanged',sha(sql));
 }

 await db.exec('SET SESSION AUTHORIZATION postgres');
 await db.exec(sqls[6]);
 {
 const q=async s=>(await db.query(s)).rows[0];
 const tables=['city_commercial_home_online_admission_reviews','city_commercial_home_online_admission_revocations','city_commercial_home_address_access_reviews','city_commercial_home_action_review_packets','city_commercial_home_action_packet_applications','city_commercial_home_online_private_revocations'];
 for(const t of tables)for(const role of ['anonymous','authenticated','gs_live_customer_rpc','gs_live_seller_rpc']) {
  assert.equal((await q("SELECT has_table_privilege('"+role+"','marketplace."+t+"','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS allowed")).allowed,false);
 }
 for(const role of ['anonymous','authenticated','gs_live_customer_rpc','gs_live_seller_rpc']) assert.equal((await q("SELECT has_function_privilege('"+role+"','marketplace.assess_home_online_admission_foundation(uuid,text)','EXECUTE') AS allowed")).allowed,false);
 assert.equal((await q("SELECT marketplace.assess_home_online_admission_foundation(gen_random_uuid(),repeat('a',40)) AS assessment")).assessment.allowed,false);
 await db.exec("CREATE TEMP TABLE qa_0211_checkout(mode text);CREATE TRIGGER qa_live_guard BEFORE INSERT ON qa_0211_checkout FOR EACH ROW EXECUTE FUNCTION marketplace.guard_home_online_live_checkout_closed();");
 await assert.rejects(db.exec("INSERT INTO qa_0211_checkout VALUES('live')"),e=>e.code==='42501');
 await db.exec("INSERT INTO qa_0211_checkout VALUES('test')");
 assert.equal((await q("SELECT count(*)::int AS n FROM qa_0211_checkout")).n,1);
 console.log('PASS 0211 default closed, private table/function grants absent, direct hypothetical LIVE append denied, TEST unchanged');
 }
 {
 const catalog=async()=>({f:(await db.query("SELECT p.oid::regprocedure::text sig,p.prosrc body,pg_get_functiondef(p.oid) def,p.proacl::text acl,pg_get_userbyid(p.proowner) owner,p.prosecdef,p.provolatile,p.proparallel,p.proconfig,p.proisstrict,p.proleakproof,p.procost,p.prorows,p.prorettype::regtype::text result FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='marketplace' ORDER BY sig")).rows,p:(await db.query("SELECT * FROM pg_policies WHERE schemaname='marketplace' ORDER BY tablename,policyname")).rows});
 const before=await catalog(),expected=JSON.parse(await readFile(new URL('./0212-expected-bodies.json',import.meta.url),'utf8')),manifest=JSON.parse(await readFile(new URL('./0212-external-route-manifest.json',import.meta.url),'utf8')),sql=sqls[7];
 const v=async(q,p=[])=>Object.values((await db.query(q,p)).rows[0])[0],deny=async(q,p=[])=>assert.rejects(()=>db.query(q,p),e=>e.code==='42501');
 const tamper=before.f.find(x=>x.sig==='marketplace.receive_city_commercial_source_inventory(uuid,uuid,uuid,uuid,integer,boolean)');
 await db.exec(tamper.def.replace(tamper.body,()=>tamper.body+'\n-- drift\n'));await assert.rejects(()=>db.exec(sql),/0212 exact source/);await db.exec('ROLLBACK');await db.exec(tamper.def);
 await db.exec(sql);const after=await catalog();assert.equal(after.f.length,before.f.length);assert.deepEqual(after.p,before.p);
 const added=new Set(Object.values(manifest).map(x=>x.canonical_signature));let n=0,g=0;
 for(const a of before.f){const b=after.f.find(x=>x.sig===a.sig);let {def,body,...meta}=b,{def:oldDef,body:oldBody,...oldMeta}=a;if(added.has(a.sig)){assert(meta.acl.includes('gs_ops_wrapper_owner=X/'));assert.equal(meta.acl.replace(/,gs_ops_wrapper_owner=X\/[^,}]+/,''),oldMeta.acl);delete meta.acl;delete oldMeta.acl;g++}assert.deepEqual(meta,oldMeta);if(expected[a.sig]){assert.equal(body,expected[a.sig]);assert.equal(def,oldDef.replace(oldBody,()=>body));n++}else{assert.equal(body,oldBody);assert.equal(def,oldDef)}}
 assert.equal(n,12);assert.equal(g,15);
 const ck=(await db.query("SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conrelid='gramsetu_ops_private.operation_grants'::regclass AND contype='c'")).rows.map(r=>r.d).find(d=>d.includes('approved_args_sha256')&&d.includes('operation = ANY'));
 assert(ck&&ck.includes('approved_args_sha256 IS NOT NULL'));
 for(const name of Object.keys(manifest))assert(!ck.includes("'"+name+"'"),'new read/write digest exception '+name);
 console.log('PASS exact argument digest required for all 15 new read/write operations');

 const common=['gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text)','gramsetu_ops_runtime.challenge(uuid)','gramsetu_ops_runtime.confirm_actor()'];
 const lanes=[...new Set(Object.values(manifest).flatMap(x=>x.lanes))];
 for(const r of lanes){
  const expectedSignatures=[...common,...Object.values(manifest).filter(x=>x.lanes.includes(r)).map(x=>x.signature)].sort();
  const actual=(await db.query("SELECT p.oid::regprocedure::text sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT IN('pg_catalog','information_schema','pg_toast') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$' AND has_schema_privilege($1,n.oid,'USAGE') AND has_function_privilege($1,p.oid,'EXECUTE') ORDER BY 1",[r])).rows.map(x=>x.sig);assert.deepEqual(actual,expectedSignatures);
  const digest=sha(JSON.stringify(expectedSignatures));assert.equal(await v('SELECT gramsetu_ops_private.effective_allowlist_sha($1)',[r]),digest);assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[r]),false);
  await db.exec('SET SESSION AUTHORIZATION '+r);await deny('SELECT * FROM marketplace.inventory_lots');await deny('SELECT * FROM gramsetu_ops_private.operation_grants');await deny('SELECT gramsetu_ops_runtime.challenge($1)',['11111111-1111-4111-8111-111111111111']);await deny('SELECT marketplace.current_auth_user_id()');await db.exec('SET SESSION AUTHORIZATION postgres');
  console.log('ACL',r,digest);
 }
 for(const [r,h] of [['gs_ops_applicant_rpc','516a60a2b05acf2079006ab77e3b0b5cf6121198c3aabfe3520ee4b1be674441'],['gs_ops_verifier_rpc','14442927ed3bc2f6c1ac58bdf23cced2017dce1cfdb4d483885320864ab19072'],['gs_ops_activator_rpc','5eba87f7313a7ba3a1b6297f2ddcfb5848908eab73bc3f42e19c8f6773b81026']])assert.equal(await v('SELECT gramsetu_ops_private.effective_allowlist_sha($1)',[r]),h);
 assert.equal(await v('SELECT gramsetu_ops_private.reviewed_wiring()'),false);assert.equal(await v('SELECT count(*)::int FROM gramsetu_ops_private.operation_grants'),0);assert.equal(await v('SELECT count(*)::int FROM gramsetu_ops_private.lane_binding'),0);
 await db.exec('SET SESSION AUTHORIZATION authenticated');await db.exec('BEGIN');await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)",['11111111-1111-4111-8111-111111111111']);await db.query("SELECT set_config('gramsetu.ops_actor',$1,true)",['22222222-2222-4222-8222-222222222222']);assert.equal(await v('SELECT marketplace.current_auth_user_id()'),'11111111-1111-4111-8111-111111111111');await db.exec('ROLLBACK');await db.exec('SET SESSION AUTHORIZATION postgres');
 console.log('PASS exact 132+0205–0212 closed: 12 canonical body changes, 15 exact NOLOGIN wrapper owner canonical grants, all other metadata/ACL and policies unchanged, 8 lanes exact, existing 3 lanes unchanged, old AUTH actor unchanged with forged GUC, all registries empty',sha(sql),before.f.length,before.p.length);
 }
 await db.exec('SET SESSION AUTHORIZATION postgres');
 assert.equal(await v('SELECT gramsetu_ops_private.reviewed_wiring()'),false);
 assert.equal(await v('SELECT gramsetu_actor_private.reviewed_actor_wiring()'),false);
 assert.equal(await v('SELECT count(*)::int FROM gramsetu_ops_private.lane_binding'),0);
 for(const [lane,h] of [['gs_live_customer_rpc','989e10fc42d02c43e17c3cf44acab851a77f3aacbd32dbb7f9748406ef2ddc8c'],['gs_live_seller_rpc','b5f6c552d9beca0ccc9787144a4d23189a5d3649a170c08d9306393226d10c59']]){
  assert.equal(await v('SELECT gramsetu_actor_private.effective_allowlist_sha($1)',[lane]),h);
  assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[lane]),false);
 }
 console.log('PASS final closed core lane hashes and NOLOGIN unchanged');

 const extRoot=new URL('./increment-0213-0214/',import.meta.url);
 const sql13=await readFile(new URL('0213_city_payment_buyer_preflight.sql',extRoot),'utf8');
 const sql14=await readFile(new URL('0214_city_commercial_home_admission_null_safe.sql',extRoot),'utf8');
 assert.equal(sha(sql13),'3ad0d30ed33619f7402f189cf41167763b9ec482efb53e5dc2f3e20587b0bf4f');
 assert.equal(sha(sql14),'8982209aeb19ec05cc96c7f7fdba2c7390b03a1ca543dd16f8d24e3e1d49ebc2');
 const before13=await catalog();
 await db.exec(sql13);assert.deepEqual(await catalog(),before13);
 const preflightLane='gs_payment_buyer_preflight';
 const pfSigs=['gramsetu_payment_buyer_runtime.authorize(uuid,text,uuid,text,text,text,bigint,text)','gramsetu_payment_buyer_runtime.challenge()'];
 assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[preflightLane]),false);
 assert.equal(await v('SELECT gramsetu_payment_buyer_private.reviewed_wiring()'),false);
 assert.equal(await v('SELECT count(*)::int FROM gramsetu_payment_buyer_private.binding'),0);
 assert.equal(await v('SELECT gramsetu_actor_private.effective_allowlist_sha($1)',[preflightLane]),sha(JSON.stringify(pfSigs)));
 const pfAcl=(await db.query("SELECT p.oid::regprocedure::text sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT IN('pg_catalog','information_schema','pg_toast') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$' AND has_schema_privilege($1,n.oid,'USAGE') AND has_function_privilege($1,p.oid,'EXECUTE') ORDER BY 1",[preflightLane])).rows.map(r=>r.sig);
 assert.deepEqual(pfAcl,pfSigs);
 await role(preflightLane);await deny('SELECT gramsetu_payment_buyer_runtime.challenge()');await deny('SELECT * FROM gramsetu_payment_buyer_private.binding');await deny('SELECT * FROM marketplace.orders');await role('postgres');
 for(const r of ['authenticated','anonymous']){await role(r);await deny('SELECT gramsetu_payment_buyer_runtime.challenge()');await role('postgres');}
 console.log('PASS 0213 exact default closed; canonical metadata parity, only two callable private SQL signatures, no login, registry empty, legacy roles denied');
 const old14=before13.f.find(r=>r.sig==='marketplace.assess_home_online_admission_foundation(uuid,text)');
 assert(old14);await db.exec(sql14);
 const after14=await catalog(),new14=after14.f.find(r=>r.sig===old14.sig);
 assert(new14&&new14.body!==old14.body);
 assert.equal(new14.body,old14.body.replace("IF oldassessment->>'review_status' NOT IN","IF coalesce(oldassessment->>'review_status','') NOT IN"));
 assert.deepEqual(after14.f.map(r=>r.sig===old14.sig?{...r,body:old14.body,def:old14.def}:r),before13.f);assert.deepEqual(after14.p,before13.p);
 const status14=await v("SELECT marketplace.assess_home_online_admission_foundation('11111111-1111-4111-8111-111111111111','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')");
 assert.equal(status14.review_status,'MISSING_CURRENT_REVIEW');
 for(const k of ['allowed','live_home_enabled','address_access_enabled','action_packet_apply_enabled'])assert.equal(status14[k],false);
 console.log('PASS 0214 exact null-safe body-only change, canonical metadata and policies unchanged, admission remains false');

 const nextRoot=new URL('./increment-0215-0217/',import.meta.url);
 const f15=await readFile(new URL('0215_city_reviewed_packet_actions.sql',nextRoot),'utf8'),f16=await readFile(new URL('0216_city_commercial_cash_channels_foundation.sql',nextRoot),'utf8'),f17=await readFile(new URL('0217_city_refund_status_runtime.sql',nextRoot),'utf8');
 assert.equal(sha(f15),'0f25fe6ecf9a9de5f6cbeba116f6d177ee9358c3c4bc56b4241f54d17f4af059');assert.equal(sha(f16),'928212bd09d9d8ad14d740b8d2ba1a5e07ee1119c195fae7a0659cbb58f98f91');assert.equal(sha(f17),'ed603ce00f8a8ed207be61ecccf40a98b475e2c61526b1813e2811fa6fda07b9');
 const c15=await catalog();await db.exec(f15);assert.deepEqual(await catalog(),c15);
 assert.equal(await v('SELECT gramsetu_ops_private.reviewed_wiring()'),false);
 assert.equal(await v('SELECT count(*)::int FROM gramsetu_ops_private.reviewed_packet_actions'),0);
 assert.equal(await v('SELECT count(*)::int FROM gramsetu_ops_private.operation_grants'),0);
 const signatures=async r=>(await db.query("SELECT p.oid::regprocedure::text sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT IN('pg_catalog','information_schema','pg_toast') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$' AND has_schema_privilege($1,n.oid,'USAGE') AND has_function_privilege($1,p.oid,'EXECUTE') ORDER BY 1",[r])).rows.map(x=>x.sig);
 const issuer='gs_ops_packet_issuer';assert.deepEqual(await signatures(issuer),['gramsetu_ops_private.issue_reviewed_packet_action(uuid,uuid)']);
 assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[issuer]),false);
 for(const [r,h] of [['gs_ops_source_receive_rpc','1385e5607496d7aa6f9992b3ae0b3f67e98eeff22d400aae53e0c794725c1fa1'],['gs_ops_source_inspect_rpc','d09f16e4a7ee0d7eae05628eb28a749a6fa0873b67059231d65c94bed04b0794'],['gs_ops_custody_dispatch_rpc','8a0e81c8d8083bfbc73833b86ad881cc2c2f70097c4c9337dcd9de6f832c439c'],['gs_ops_custody_receive_rpc','3d9c1e411cac60fa96583447a785d0073d2135a577406eae05592395512ff5b9']]){
 assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[r]),false);assert.equal(sha(JSON.stringify(await signatures(r))),h);assert.equal(await v('SELECT gramsetu_ops_private.effective_allowlist_sha($1)',[r]),h);
 await role(r);await deny('SELECT * FROM gramsetu_ops_private.reviewed_packet_actions');await role('postgres');
 }
 await role(issuer);await deny("SELECT gramsetu_ops_private.issue_reviewed_packet_action('11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111')");await role('postgres');
 console.log('PASS 0215 exact default closed, canonical parity, sole issuer signature, four exact lanes, raw data denied');
 await db.exec(f16);
 const cashTables=['city_commercial_cash_channel_reviews','city_commercial_cash_channel_revocations','city_commercial_cash_channel_action_reviews','city_commercial_cash_channel_action_revocations'];
 for(const t of cashTables){assert.equal(await v("SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid=to_regclass($1)",['marketplace.'+t]),true);assert.equal(await v("SELECT count(*)::int FROM marketplace."+t),0);
 for(const r of ['anonymous','authenticated','gs_live_customer_rpc','gs_live_seller_rpc'])assert.equal(await v("SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')",[r,'marketplace.'+t]),false);}
 for(const r of ['anonymous','authenticated','gs_live_customer_rpc','gs_live_seller_rpc'])assert.equal(await v("SELECT has_function_privilege($1,'marketplace.assess_city_commercial_cash_channel_foundation(uuid,text)','EXECUTE')",[r]),false);
 const cash=await v("SELECT marketplace.assess_city_commercial_cash_channel_foundation(gen_random_uuid(),repeat('a',40))");for(const k of ['allowed','real_cash_enabled','home_cod_enabled','receipt_issuance_enabled','ledger_posting_enabled'])assert.equal(cash[k],false);
 await db.exec("CREATE TEMP TABLE qa_0216_cash(order_id uuid); CREATE TRIGGER qa_0216_guard BEFORE INSERT ON qa_0216_cash FOR EACH ROW EXECUTE FUNCTION marketplace.guard_cash_center_live_append_closed()");
 await deny("INSERT INTO qa_0216_cash VALUES(gen_random_uuid())");
 console.log('PASS 0216 default closed, four private FORCE-RLS tables, missing-order append denied');
 const c17=await catalog();await db.exec(f17);assert.deepEqual(await catalog(),c17);
 const rr='gs_refund_status_read';const rrSig=['gramsetu_refund_read_runtime.challenge()','gramsetu_refund_read_runtime.status(uuid,text,uuid,uuid,text,text,text,bigint,text)'];assert.deepEqual(await signatures(rr),rrSig);
 assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[rr]),false);assert.equal(await v('SELECT gramsetu_refund_read_private.reviewed_wiring()'),false);assert.equal(await v('SELECT count(*)::int FROM gramsetu_refund_read_private.binding'),0);assert.equal(await v('SELECT count(*)::int FROM gramsetu_refund_read_private.staff_scope'),0);
 await role(rr);await deny('SELECT gramsetu_refund_read_runtime.challenge()');await deny('SELECT * FROM marketplace.refunds');await deny('SELECT * FROM gramsetu_refund_read_private.staff_scope');await role('postgres');
 console.log('PASS 0217 exact default closed, canonical parity, two signatures only, NOLOGIN, empty private registries, no raw data');

 const f18=await readFile(new URL('./increment-0218/0218_city_reviewed_packet_atomic_guard.sql',import.meta.url),'utf8');
 assert.equal(sha(f18),'2ee78f63fe3438ec7f061be4548cebf4b31684d24a64f8c1c099865b14a0fb48');
 const c18=await catalog();
 const opCatalog=async()=> (await db.query("SELECT p.oid::regprocedure::text sig,p.prosrc body,pg_get_functiondef(p.oid) def,p.proacl::text acl,pg_get_userbyid(p.proowner) owner,p.prosecdef,p.provolatile,p.proparallel,p.proconfig,p.proisstrict,p.proleakproof,p.procost,p.prorows,p.prorettype::regtype::text result FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN('gramsetu_ops_runtime','gramsetu_ops_private') ORDER BY sig")).rows;
 const pc18=await opCatalog();
 const triggerCatalog=async()=> (await db.query("SELECT tgname,pg_get_triggerdef(oid) def,tgenabled FROM pg_trigger WHERE tgname IN('custody_packet_revocation_lock','inbound_packet_revocation_lock') ORDER BY tgname")).rows;
 const tr18=await triggerCatalog();assert.equal(tr18.length,2);
 const beforeACL={};for(const r of ['gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc','gs_ops_packet_issuer'])beforeACL[r]=await signatures(r);
 await db.exec(f18);assert.deepEqual(await catalog(),c18);assert.deepEqual(await triggerCatalog(),tr18);
 const after18=await opCatalog();
 const expectedChanges=['gramsetu_ops_runtime.dispatch_city_inventory_custody(uuid,uuid,uuid,integer,boolean)','gramsetu_ops_runtime.inspect_city_commercial_source_inventory(uuid,uuid,integer,integer,boolean)','gramsetu_ops_runtime.receive_city_commercial_source_inventory(uuid,uuid,uuid,uuid,integer,boolean)','gramsetu_ops_runtime.receive_city_inventory_custody(uuid,integer,boolean,boolean)'];
 assert.equal(after18.length,pc18.length+1);
 for(const old of pc18){const now=after18.find(r=>r.sig===old.sig);assert(now);
 if(expectedChanges.includes(old.sig)){assert.notEqual(now.body,old.body);assert.equal(now.body.replace(/PERFORM gramsetu_ops_private.require_current_reviewed_packet\('[a-z_]+',v_actor\); /,''),old.body);assert.deepEqual({...now,body:old.body,def:old.def},old);}else assert.deepEqual(now,old);}
 const guard=after18.find(r=>r.sig==='gramsetu_ops_private.require_current_reviewed_packet(text,uuid)');assert(guard&&guard.prosecdef&&guard.provolatile==='v');
 assert.equal(await v("SELECT has_function_privilege('gs_ops_wrapper_owner','gramsetu_ops_private.require_current_reviewed_packet(text,uuid)','EXECUTE')"),true);
 for(const [r,sigs] of Object.entries(beforeACL)){assert.deepEqual(await signatures(r),sigs);assert.equal(await v("SELECT has_function_privilege($1,'gramsetu_ops_private.require_current_reviewed_packet(text,uuid)','EXECUTE')",[r]),false);assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[r]),false);}
 for(const r of ['anonymous','authenticated'])assert.equal(await v("SELECT has_function_privilege($1,'gramsetu_ops_private.require_current_reviewed_packet(text,uuid)','EXECUTE')",[r]),false);
 assert.equal(await v('SELECT gramsetu_ops_private.reviewed_wiring()'),false);assert.equal(await v('SELECT count(*)::int FROM gramsetu_ops_private.reviewed_packet_actions'),0);
 console.log('PASS 0218 exact reviewed four typed bodies only + one private helper owner grant, prior runtime ACL/revocation triggers and canonical metadata unchanged');

 const f19=await readFile(new URL('./increment-0219/0219_city_commercial_home_failed_attempt_test.sql',import.meta.url),'utf8');
 assert.equal(sha(f19),'db9afeb87fd50e8d2835cc5fbcc1f32a4e1be43e8b3b2185fb151b1de46f7b2c');
 const c19=await catalog();await db.exec(f19);const a19=await catalog();assert.deepEqual(a19.p,c19.p);assert.equal(a19.f.length,c19.f.length+4);
 const dest19='marketplace.read_my_city_commercial_home_destination(uuid)';
 for(const old of c19.f){const now=a19.f.find(r=>r.sig===old.sig);assert(now);if(old.sig===dest19){assert.equal(now.body.replace("IF NOT FOUND OR EXISTS(SELECT 1 FROM marketplace.city_commercial_home_recovery_events WHERE order_id=p_order AND operation='FAILED_ATTEMPT') THEN RETURN NULL; END IF;","IF NOT FOUND THEN RETURN NULL; END IF;"),old.body);assert.deepEqual({...now,body:old.body,def:old.def},old);}else assert.deepEqual(now,old);}
 const recoveryTables=['city_commercial_home_recovery_packets','city_commercial_home_recovery_packet_revocations','city_commercial_home_recovery_events'];
 for(const t of recoveryTables){assert.equal(await v("SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid=to_regclass($1)",['marketplace.'+t]),true);assert.equal(await v('SELECT count(*)::int FROM marketplace.'+t),0);
 for(const r of ['anonymous','authenticated','gs_live_customer_rpc','gs_live_seller_rpc'])assert.equal(await v("SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')",[r,'marketplace.'+t]),false);}
 const recoveryFunctions=['marketplace.apply_my_city_commercial_home_recovery_packet(uuid,uuid,boolean)','marketplace.read_my_city_commercial_home_recovery(uuid)'];
 for(const f of recoveryFunctions){assert.equal(await v("SELECT has_function_privilege('authenticated',$1,'EXECUTE')",[f]),true);for(const r of ['anonymous','gs_live_customer_rpc','gs_live_seller_rpc'])assert.equal(await v("SELECT has_function_privilege($1,$2,'EXECUTE')",[r,f]),false);}
 assert.equal(await v("SELECT count(*)::int FROM pg_trigger WHERE tgname IN('home_failed_attempt_handover_guard','home_recovery_packet_revoke_lock') AND tgenabled='O'"),2);
 await role('authenticated');await deny("SELECT * FROM marketplace.city_commercial_home_recovery_packets");await deny("SELECT marketplace.apply_my_city_commercial_home_recovery_packet('11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111',true)");await role('postgres');
 console.log('PASS 0219 exact one destination body-only change + four new functions, three FORCE-RLS private tables, two pinned enabled guards and only legacy authenticated TEST RPC grants');

 const f20=await readFile(new URL('./increment-0220/0220_city_packet_read_committed_guard.sql',import.meta.url),'utf8');
 assert.equal(sha(f20),'5868f8c70b62d9755432a0b69bdca9a6e4d18b19cf53990ddaf073efd2308863');
 const c20=await catalog(),o20=await opCatalog();await db.exec(f20);assert.deepEqual(await catalog(),c20);assert.deepEqual(await triggerCatalog(),tr18);
 const a20=await opCatalog();assert.equal(a20.length,o20.length);
 const sig20='gramsetu_ops_private.require_current_reviewed_packet(text,uuid)';
 for(const old of o20){const now=a20.find(r=>r.sig===old.sig);assert(now);if(old.sig===sig20){assert.notEqual(now.body,old.body);assert(now.body.includes("current_setting('transaction_isolation',true) IS DISTINCT FROM 'read committed'"));assert(now.body.includes("WHEN 'dispatch_city_inventory_custody' THEN 'gs_ops_custody_dispatch_rpc'"));assert.deepEqual({...now,body:old.body,def:old.def},old);}else assert.deepEqual(now,old);}
 for(const [r,sigs] of Object.entries(beforeACL))assert.deepEqual(await signatures(r),sigs);
 assert.equal(await v('SELECT gramsetu_ops_private.reviewed_wiring()'),false);
 console.log('PASS 0220 exact one helper body-only change, READ COMMITTED/exact physical lane gate, all ACL/canonical metadata/trigger parity preserved');

 const f21=await readFile(new URL('./increment-0221/0221_city_commercial_collection_page.sql',import.meta.url),'utf8');
 const f22=await readFile(new URL('./increment-0222/0222_city_refund_status_discovery.sql',import.meta.url),'utf8');
 assert.equal(sha(f21),'a63745d72b9f80f51dd59e03063430bd8f4b7ea159e571950112f9a4b039ba15');assert.equal(sha(f22),'e26d47c776c68e939ecea52351391793e652ac753ed59cf88ec0f60e622564d8');
 const c21=await catalog();await db.exec(f21);const a21=await catalog();assert.deepEqual(a21.p,c21.p);assert.equal(a21.f.length,c21.f.length+2);
 const new21=['marketplace.city_commercial_collection_cursor(text,text,text,text,text,uuid)','marketplace.list_city_commercial_pickup_collection_page(text,text,text,text,text,text,integer)'];
 assert.deepEqual(a21.f.filter(r=>!new21.includes(r.sig)),c21.f);
 for(const r of ['anonymous','authenticated']){assert.equal(await v("SELECT has_function_privilege($1,$2,'EXECUTE')",[r,new21[0]]),false);assert.equal(await v("SELECT has_function_privilege($1,$2,'EXECUTE')",[r,new21[1]]),true);}
 await role('anonymous');await deny('SELECT * FROM marketplace.city_commercial_offer_scopes');await deny("SELECT marketplace.city_commercial_collection_cursor('456001','ALL','test','','ANY','11111111-1111-4111-8111-111111111111')");
 const browse21=await v("SELECT marketplace.list_city_commercial_pickup_collection_page('456001','ALL','test','','ANY',NULL,12)");
 assert.deepEqual(browse21,{offers:[],limited:false,next_cursor:null});await role('postgres');
 console.log('PASS 0221 exact additive two functions only, prior canonical metadata/RLS unchanged, private helper/table denied, empty public query safe');
 const c22=await catalog();await db.exec(f22);assert.deepEqual(await catalog(),c22);
 const discovery='gs_refund_status_discovery';const dsig=['gramsetu_refund_discovery_runtime.challenge()','gramsetu_refund_discovery_runtime.list_status(uuid,text,text,integer,bigint,text)','gramsetu_refund_discovery_runtime.read_status(uuid,text,text,integer,text,bigint,text)'];
 assert.deepEqual(await signatures(discovery),dsig);
 assert.equal(await v('SELECT gramsetu_actor_private.effective_allowlist_sha($1)',[discovery]),sha(JSON.stringify(dsig)));
 assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[discovery]),false);
 assert.equal(await v('SELECT gramsetu_refund_discovery_private.reviewed_wiring()'),false);
 assert.equal(await v('SELECT count(*)::int FROM gramsetu_refund_discovery_private.binding'),0);
 await role(discovery);await deny('SELECT gramsetu_refund_discovery_runtime.challenge()');await deny('SELECT * FROM marketplace.refunds');await deny('SELECT * FROM gramsetu_refund_discovery_private.binding');await deny('SELECT gramsetu_refund_read_runtime.challenge()');await role('postgres');
 for(const r of ['anonymous','authenticated']){await role(r);await deny('SELECT gramsetu_refund_discovery_runtime.challenge()');await role('postgres');}
 console.log('PASS 0222 exact default closed, three callable signatures only, no login, empty registry, no raw record/0217 runtime access, canonical parity');

 const f23=await readFile(new URL('./increment-0223/0223_city_test_aftercare_typed.sql',import.meta.url),'utf8');
 assert.equal(sha(f23),'bd0b23cb3fae16e65feb5a6eefd33bd8dde4c4a9e29228ac3e10691fe8fbfe83');
 const manifest23=JSON.parse(await readFile(new URL('./increment-0223/0223-route-manifest.json',import.meta.url),'utf8')),lanes23=JSON.parse(await readFile(new URL('./increment-0223/0223-lane-acls.json',import.meta.url),'utf8'));
 assert.equal(Object.keys(manifest23).length,15);assert.equal(lanes23.length,5);
 const c23=await catalog(),o23=await opCatalog();await db.exec(f23);const a23=await catalog(),p23=await opCatalog();
 assert.equal(a23.f.length,c23.f.length);assert.deepEqual(a23.p,c23.p);
 const changedSupport=new Set(['marketplace.list_my_city_commercial_support(integer)','marketplace.read_my_city_commercial_support_case(uuid)','marketplace.open_my_city_commercial_support(uuid,uuid,text,text,boolean)','marketplace.act_my_city_commercial_support(uuid,uuid,integer,text,text,uuid,boolean)','marketplace.list_city_commercial_support_assignees(uuid)','marketplace.guard_city_commercial_support_ticket_update()']);
 const newLanes=lanes23.map(x=>x.lane),newLaneList=newLanes.map(x=>",'"+x+"'").join('');
 const delegated=new Set(Object.values(manifest23).map(v=>v.canonical_signature));delegated.add('marketplace.current_auth_user_id()');
 const parseAcl=x=>new Set((x||'{}').slice(1,-1).split(',').filter(Boolean));
 for(const old of c23.f){const rec=a23.f.find(x=>x.sig===old.sig);assert(rec);let b=old.body;
  if(changedSupport.has(old.sig)){assert.equal((b.match(/auth\.uid\(\)/g)||[]).length,1);b=b.replace('auth.uid()','marketplace.current_auth_user_id()');}
  if(old.sig==='marketplace.current_auth_user_id()'){b=b.replace("'gs_ops_custody_receive_rpc')","'gs_ops_custody_receive_rpc'"+newLaneList+")");}
  assert.equal(rec.body,b,'canonical body '+old.sig);
  const acl=parseAcl(rec.acl),oldAcl=parseAcl(old.acl);if(delegated.has(old.sig))oldAcl.add('gs_ops_aftercare_wrapper_owner=X/'+old.owner);assert.deepEqual([...acl].sort(),[...oldAcl].sort(),'canonical ACL '+old.sig);
  assert.deepEqual({...rec,body:old.body,def:old.def,acl:old.acl},old);
 }
 for(const l of lanes23){const expected=['gramsetu_ops_runtime.challenge(uuid)','gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text)','gramsetu_ops_runtime.confirm_actor()',...Object.values(manifest23).filter(v=>v.lanes.includes(l.lane)).map(v=>v.signature)].sort();
  const actual=await signatures(l.lane);assert.deepEqual(actual,expected);assert.equal(sha(JSON.stringify(actual)),l.sha);assert.equal(await v('SELECT gramsetu_ops_private.effective_allowlist_sha($1)',[l.lane]),l.sha);
  assert.equal(await v("SELECT NOT(rolcanlogin OR rolinherit OR rolbypassrls OR rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication) FROM pg_roles WHERE rolname=$1",[l.lane]),true);
  for(const rel of ['marketplace.orders','marketplace.support_tickets','marketplace.refunds','gramsetu_ops_private.operation_grants'])assert.equal(await v("SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')",[l.lane,rel]),false);
  await role(l.lane);await deny('SELECT * FROM marketplace.support_tickets');await deny('SELECT * FROM marketplace.refunds');await deny("SELECT gramsetu_ops_runtime.challenge('11111111-1111-4111-8111-111111111111')");await role('postgres');
 }
 assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',['gs_ops_aftercare_wrapper_owner']),false);
 assert.equal(await v("SELECT has_schema_privilege('gs_ops_aftercare_wrapper_owner','gramsetu_ops_runtime','CREATE')"),false);
 assert.equal(await v('SELECT gramsetu_ops_private.reviewed_aftercare_test_wiring()'),false);
 assert.equal(await v('SELECT gramsetu_ops_private.reviewed_wiring()'),false);
 assert.equal(await v('SELECT count(*)::int FROM gramsetu_ops_private.operation_grants'),0);
 assert.deepEqual(await triggerCatalog(),tr18);
 for(const old of o23){const rec=p23.find(x=>x.sig===old.sig);assert(rec);if(['gramsetu_ops_private.current_lane()','gramsetu_ops_private.staff_lane_current(uuid,text)','gramsetu_ops_private.current_grant(uuid)'].includes(old.sig)){assert.notEqual(rec.body,old.body);assert.deepEqual({...rec,body:old.body,def:old.def},old);}else if(old.sig==='gramsetu_ops_private.verify_bound(text,text,uuid,jsonb)'){assert.equal(rec.body,old.body);const acl=parseAcl(old.acl);acl.add('gs_ops_aftercare_wrapper_owner=X/'+old.owner);assert.deepEqual([...parseAcl(rec.acl)].sort(),[...acl].sort());assert.deepEqual({...rec,acl:old.acl},old);}else if(['gramsetu_ops_runtime.challenge(uuid)','gramsetu_ops_runtime.bind_actor(uuid,uuid,text,text,text,uuid,text,bigint,text)','gramsetu_ops_runtime.confirm_actor()'].includes(old.sig)){assert.equal(rec.body,old.body);const acl=parseAcl(old.acl);for(const l of newLanes)acl.add(l+'=X/'+old.owner);assert.deepEqual([...parseAcl(rec.acl)].sort(),[...acl].sort());assert.deepEqual({...rec,acl:old.acl},old);}else assert.deepEqual(rec,old);}
 assert.equal(p23.length,o23.length+19);
 console.log('PASS 0223 exact five lanes, 15 scoped typed wrappers, six support auth.uid substitutions + identity lane extension; only exact NOLOGIN owner grants, legacy canonical ACL/metadata otherwise unchanged, no raw access/default false');

 // Preserve one closed prior-state checkpoint for exact legacy 0221 test authorization.
 await db.close();closed=true;
 checkpoint23=await mkdtemp(join(tmpdir(),'gs-0212-review-'));await cp(D,checkpoint23,{recursive:true,errorOnExist:false});
 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});closed=false;
 const f24=await readFile(new URL('./increment-0224/0224_city_commercial_public_collection_runtime.sql',import.meta.url),'utf8');
 assert.equal(sha(f24),'7559229a03a06893242b6360f98b8a132d12cb19a694b304dad581dc5dddd8cd');
 const c24=await catalog();await db.exec(f24);const a24=await catalog();
 assert.equal(a24.f.length,c24.f.length);assert.deepEqual(a24.p,c24.p);
 const generic24='marketplace.list_city_commercial_pickup_collection_page(text,text,text,text,text,text,integer)';
 for(const old of c24.f){const now=a24.f.find(r=>r.sig===old.sig);if(old.sig===generic24){assert.equal(now.body,old.body);const oldAcl=parseAcl(old.acl);oldAcl.delete('anonymous=X/'+old.owner);oldAcl.delete('authenticated=X/'+old.owner);assert.deepEqual([...parseAcl(now.acl)].sort(),[...oldAcl].sort());assert.deepEqual({...now,acl:old.acl},old);}else assert.deepEqual(now,old);}
 const role24='gs_public_collection_rpc',sig24='gramsetu_public_collection_runtime.collection_page(uuid,text,text,text,text,text,text,text,integer)';
 assert.deepEqual(await signatures(role24),[sig24]);assert.equal(await v("SELECT NOT(rolcanlogin OR rolinherit OR rolbypassrls OR rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication) FROM pg_roles WHERE rolname=$1",[role24]),true);
 for(const t of ['review_bindings','review_scopes']){assert.equal(await v("SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid=to_regclass($1)",['gramsetu_public_collection_runtime.'+t]),true);assert.equal(await v('SELECT count(*)::int FROM gramsetu_public_collection_runtime.'+t),0);for(const r of [role24,'anonymous','authenticated'])assert.equal(await v("SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')",[r,'gramsetu_public_collection_runtime.'+t]),false);}
 for(const r of ['anonymous','authenticated',role24])assert.equal(await v("SELECT has_function_privilege($1,$2,'EXECUTE')",[r,generic24]),false);
 await role(role24);await deny('SELECT * FROM marketplace.city_commercial_offer_scopes');await deny("SELECT gramsetu_public_collection_runtime.collection_page('11111111-1111-4111-8111-111111111111',repeat('a',64),'456001','ALL','test','','ANY',NULL,12)");await role('postgres');
 console.log('PASS 0224 exact server-only collection route, one NOLOGIN signature, old generic 0221 grant revoked, prior canonical metadata/body/RLS parity, empty scopes/default denied');
 const prev25=await catalog();
 const s25=await readFile(new URL('./increment-0225/0225_city_signed_test_profile.sql',import.meta.url));assert.equal(sha(s25),'2634a6def32f39a260c43fcca670367495b469cf619b348352ab3862de954616');
 await db.exec(s25.toString());
 assert.deepEqual((await catalog()).p,prev25.p);
 for(const x of ['authority_keys','profiles','profile_revocations','core_keys'])assert.equal(await v('SELECT count(*)::int FROM gramsetu_test_private.'+x),0);
 for(const x of ['gs_live_customer_rpc','gs_live_seller_rpc','gs_ops_packet_issuer','gs_payment_buyer_preflight','gs_refund_status_read','gs_refund_status_discovery']){
 assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[x]),false);
 assert.equal(await v("SELECT has_schema_privilege($1,'gramsetu_test_private','USAGE')",[x]),false);
 }
 for(const f of ['gramsetu_actor_private.reviewed_actor_wiring','gramsetu_ops_private.reviewed_wiring','gramsetu_actor_private.live_core_cutover_enabled'])assert.equal(await v('SELECT '+f+'()'),false);
 console.log('PASS 0225 exact default closed registry and role ACL');
 await db.close();closed=true;
 const env={PATH:process.env.PATH||'/usr/bin:/bin',GS_LOCAL_DB_DIR:D,GS_REVIEW_TEMP_ROOT:tmpdir(),TMPDIR:tmpdir(),PYTHONDONTWRITEBYTECODE:'1',PYTHONUNBUFFERED:'1'};
 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});closed=false;
 const p26=await catalog(),s26=await readFile(new URL('./increment-0226/0226_city_signed_test_payment_aftercare.sql',import.meta.url));assert.equal(sha(s26),'08eeb3ef1e491918292438619af3d14e78f7d848f034ed5bc5f26038ac07af82');await db.exec(s26.toString());assert.deepEqual(await catalog(),p26);
 for(const [roleName,namespace] of [['gs_payment_buyer_preflight','gramsetu_payment_buyer_private'],['gs_refund_status_read','gramsetu_refund_read_private'],['gs_refund_status_discovery','gramsetu_refund_discovery_private']]){
 assert.equal(await v('SELECT '+namespace+'.reviewed_wiring()'),false);assert.equal(await v('SELECT count(*)::int FROM '+namespace+'.binding'),0);assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[roleName]),false);
 }
 console.log('PASS 0226 exact prior canonical source/ACL/RLS preserved and three native closed bindings');
 await db.close();closed=true;
 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});closed=false;
 const before27=await catalog(),s27=await readFile(new URL('./increment-0227/0227_city_delivery_test_operational.sql',import.meta.url));assert.equal(sha(s27),'45158d05eb88bedd627072e669e4d6a5dae08af0f456f4bba0d33810e5ceefb8');await db.exec(s27.toString());
 const after27=await catalog();assert.deepEqual(after27.p,before27.p);assert.equal(after27.f.length,before27.f.length);
 const grants27=['marketplace.submit_city_commercial_delivery_enrollment(uuid,text,text,jsonb,jsonb,uuid,boolean)','marketplace.read_my_city_commercial_delivery_status()'];
 for(const prior of before27.f){const next=after27.f.find(x=>x.sig===prior.sig);assert(next);if(grants27.includes(prior.sig)){const acl=parseAcl(prior.acl);acl.add('gs_ops_wrapper_owner=X/'+prior.owner);assert.deepEqual([...parseAcl(next.acl)].sort(),[...acl].sort());assert.deepEqual({...next,acl:prior.acl},prior);}else assert.deepEqual(next,prior);}
 await role('gs_ops_applicant_rpc');await deny('SELECT * FROM marketplace.city_commercial_enrollments');await role('postgres');
 assert.equal(await v('SELECT count(*)::int FROM gramsetu_ops_private.operation_grants'),0);assert.equal(await v('SELECT gramsetu_ops_private.reviewed_wiring()'),false);
 console.log('PASS 0227 exact canonical ACL delta two wrapper-owner grants and default-closed role');
 await db.close();closed=true;
 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});closed=false;
 const before28=await catalog(),s28=await readFile(new URL('./increment-0228/0228_city_catalogue_current_dashboard_scope.sql',import.meta.url));assert.equal(sha(s28),'adc7d6f50b577138d574dcdfb013569666a1f92bfe4e9451eeb6404a8f77f736');await db.exec(s28.toString());const after28=await catalog();assert.deepEqual(after28.p,before28.p);assert.equal(after28.f.length,before28.f.length);
 for(const old of before28.f){const n=after28.f.find(x=>x.sig===old.sig);if(old.sig==='marketplace.list_my_city_commercial_catalogue_work(integer)'){assert.notEqual(old.body,n.body);assert.deepEqual({...n,body:old.body,def:old.def},old);}else assert.deepEqual(n,old);}
 console.log('PASS 0228 exact single catalogue body-only change; all canonical RLS/ACL and metadata unchanged');
 await db.close();closed=true;
 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});closed=false;
 const before29=await catalog(),s29=await readFile(new URL('./increment-0229/0229_city_signed_test_beneficiary_statements.sql',import.meta.url));assert.equal(sha(s29),'d88ba91b40161b7b55b359ea0f4559c93a1f6314c383e42a22817514cb181616');await db.exec(s29.toString());assert.deepEqual(await catalog(),before29);
 const lane29='gs_test_commercial_statement_read';assert.deepEqual(await signatures(lane29),['gramsetu_statement_runtime.challenge()','gramsetu_statement_runtime.list_statements(uuid,text,text,integer,bigint,text)']);assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[lane29]),false);assert.equal(await v('SELECT count(*)::int FROM gramsetu_statement_private.keys'),0);assert.equal(await v("SELECT has_table_privilege($1,'gramsetu_statement_private.keys','SELECT')",[lane29]),false);
 await role(lane29);await deny('SELECT * FROM marketplace.city_commercial_settlement_allocations');await assert.rejects(()=>db.query('SELECT gramsetu_statement_runtime.challenge()'),e=>['42501','P0002'].includes(e.code));await role('postgres');
 console.log('PASS 0229 exact sole two read signatures, NOLOGIN, private key registry empty, canonical metadata/ACL/RLS parity');
 await db.close();closed=true;


 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});closed=false;
 const before30=await catalog(),s30=await readFile(new URL('./increment-0230/0230_city_delivery_assigned_worklist_test.sql',import.meta.url));assert.equal(sha(s30),'44e1945aefe409a7befff0eb3fd7bc30c8428117ec5144e2b1381bf9ac2e0205');await db.exec(s30.toString());assert.deepEqual(await catalog(),before30);
 console.log('PASS 0230 exact assigned worklist source/ACL guard and canonical parity');
 await db.close();closed=true;
 execFileSync('python3',[fileURLToPath(new URL('./increment-0230/actual-delivery-projection.py',import.meta.url))],{env,stdio:'inherit',timeout:300000});
 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});closed=false;
 const before31=await catalog(),s31=await readFile(new URL('./increment-0231/0231_city_test_return_grant_issuer.sql',import.meta.url));assert.equal(sha(s31),'3aa772900ec4a71f181db4e4faddaaf4411e94ff88864c328c730d3c830c571d');await db.exec(s31.toString());assert.deepEqual(await catalog(),before31);
 const l31='gs_test_ops_grant_issuer';assert.deepEqual(await signatures(l31),['gramsetu_return_issue_runtime.challenge()','gramsetu_return_issue_runtime.issue_return(uuid,uuid,text,uuid,text,bigint,text)']);assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[l31]),false);
 for(const t of ['keys','packets','receipts','revocations']){assert.equal(await v('SELECT count(*)::int FROM gramsetu_return_issue_private.'+t),0);assert.equal(await v("SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')",[l31,'gramsetu_return_issue_private.'+t]),false);}
 assert.equal(await v("SELECT has_table_privilege($1,'gramsetu_ops_private.operation_grants','INSERT')",[l31]),false);await role(l31);await assert.rejects(()=>db.query('SELECT gramsetu_return_issue_runtime.challenge()'),e=>['42501','P0002'].includes(e.code));await role('postgres');
 console.log('PASS 0231 exact sole two issuer signatures and isolated NOLOGIN/default closed registry, canonical parity');
 await db.close();closed=true;
 execFileSync('python3',[fileURLToPath(new URL('./increment-0231/native-headless.py',import.meta.url))],{env,stdio:'inherit',timeout:300000});
 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});closed=false;
 const before32=await catalog(),s32=await readFile(new URL('./increment-0232/0232_city_test_pickup_coverage_projection.sql',import.meta.url));assert.equal(sha(s32),'f5220d591f8da78f8b0e14c410eaa3fefc42052abc6d607f3fa49d3e3cf077e6');await db.exec(s32.toString());const after32=await catalog();assert.deepEqual(after32.p,before32.p);assert.equal(after32.f.length,before32.f.length);
 for(const old of before32.f){const n=after32.f.find(x=>x.sig===old.sig);if(old.sig==='marketplace.read_my_city_commercial_actor_activations()'){assert.notEqual(old.body,n.body);assert.equal(old.provolatile,'s');assert.equal(n.provolatile,'v');assert.deepEqual({...n,body:old.body,def:old.def,provolatile:old.provolatile},old);}else assert.deepEqual(n,old);}
 console.log('PASS 0232 exact own activation body + STABLE-to-VOLATILE change only, canonical ACL/other metadata/RLS preserved');
 await db.close();closed=true;
 execFileSync('python3',[fileURLToPath(new URL('./increment-0232/test-coverage-0232.py',import.meta.url))],{env,stdio:'inherit',timeout:300000});
 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});closed=false;
 const before33=await catalog(),s33=await readFile(new URL('./increment-0233/0233_city_test_offer_box_preview.sql',import.meta.url));assert.equal(sha(s33),'d55da0cdf9d709006a7d4cb3413d94ccf1e971b4ad0f1697af9ff92c1e58dc03');await db.exec(s33.toString());assert.deepEqual(await catalog(),before33);
 const l33='gs_test_commercial_offer_preview';assert.deepEqual(await signatures(l33),['gramsetu_offer_preview_runtime.challenge()','gramsetu_offer_preview_runtime.review_cart(uuid,text,text,text,text,bigint,text)']);assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[l33]),false);
 for(const t of ['keys','campaigns','seller_consent','boxes','revocations']){assert.equal(await v('SELECT count(*)::int FROM gramsetu_offer_preview_private.'+t),0);assert.equal(await v("SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')",[l33,'gramsetu_offer_preview_private.'+t]),false);}
 await role(l33);await assert.rejects(()=>db.query('SELECT gramsetu_offer_preview_runtime.challenge()'),e=>['42501','P0002'].includes(e.code));await role('postgres');
 console.log('PASS 0233 exact sole two preview signatures, NOLOGIN empty registry and canonical ACL/metadata/RLS parity');
 await db.close();closed=true;
 execFileSync('python3',[fileURLToPath(new URL('./increment-0233/exercise_increment_0233.py',import.meta.url))],{env,stdio:'inherit',timeout:300000});

 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});closed=false;
 const before34=await catalog(),s34=await readFile(new URL('./increment-0234/0234_city_test_profile_pickup_coverage_scope.sql',import.meta.url));assert.equal(sha(s34),'749e3720a216626b7836c3e27b3a3b1f511ab539c41eca75e77538abae081c68');await db.exec(s34.toString());const after34=await catalog();assert.deepEqual(after34.p,before34.p);assert.equal(after34.f.length,before34.f.length);
 for(const old of before34.f){const n=after34.f.find(x=>x.sig===old.sig);if(old.sig==='marketplace.read_my_city_commercial_actor_activations()'){assert.notEqual(old.body,n.body);assert.equal(old.provolatile,'v');assert.equal(n.provolatile,'v');assert.deepEqual({...n,body:old.body,def:old.def},old);}else assert.deepEqual(n,old);}
 assert.equal(await v('SELECT count(*)::int FROM gramsetu_test_private.profiles'),0);
 console.log('PASS 0234 exact 0232 coverage body-only profile scope fence; ACL, volatility, catalog metadata and RLS preserved');
 await db.close();closed=true;
 execFileSync('python3',[fileURLToPath(new URL('./increment-0234/test-coverage-0234.py',import.meta.url))],{env,stdio:'inherit',timeout:300000});

 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});closed=false;
 const before35=await catalog(),s35=await readFile(new URL('./increment-0235/0235_city_test_saved_address_read.sql',import.meta.url));assert.equal(sha(s35),'5e3936006cf76416f3bedf384045e071e1a38f88b408c3a33f33d0a235863333');await db.exec(s35.toString());assert.deepEqual(await catalog(),before35);
 const l35='gs_test_saved_address_read';assert.deepEqual(await signatures(l35),['gramsetu_address_read_runtime.challenge()','gramsetu_address_read_runtime.list_reviews(uuid,text,integer,bigint,text)']);assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[l35]),false);assert.equal(await v('SELECT count(*)::int FROM gramsetu_address_read_private.keys'),0);
 for(const t of ['gramsetu_address_read_private.keys','marketplace.customer_addresses','marketplace.city_commercial_home_address_reviews','marketplace.city_commercial_home_address_confirmations'])assert.equal(await v("SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')",[l35,t]),false);
 await role(l35);await deny('SELECT * FROM marketplace.customer_addresses');await assert.rejects(()=>db.query('SELECT gramsetu_address_read_runtime.challenge()'),e=>['42501','P0002'].includes(e.code));await role('postgres');
 console.log('PASS 0235 exact two read signatures, NOLOGIN empty registry, private raw address/review/confirmation denied and canonical ACL/metadata/RLS parity');
 await db.close();closed=true;
 execFileSync('python3',[fileURLToPath(new URL('./increment-0235/exercise_increment_0235.py',import.meta.url))],{env,stdio:'inherit',timeout:300000});

 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});closed=false;
 const before36=await catalog(),s36=await readFile(new URL('./increment-0236/0236_city_signed_test_ops_health.sql',import.meta.url));assert.equal(sha(s36),'a58824c7a5e7002bdbd926caa8308db8d9c80c370675591080602ac0db369699');await db.exec(s36.toString());assert.deepEqual(await catalog(),before36);
 const l36='gs_test_commercial_ops_health';assert.deepEqual(await signatures(l36),['gramsetu_ops_health_runtime.challenge()','gramsetu_ops_health_runtime.read_health(uuid,text,text,text,integer,bigint,text)']);assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[l36]),false);assert.equal(await v("SELECT has_function_privilege($1,'marketplace.read_city_commercial_ops_health(text,text,integer)','EXECUTE')",[l36]),false);
 for(const t of ['keys','assignments','revocations']){assert.equal(await v('SELECT count(*)::int FROM gramsetu_ops_health_private.'+t),0);assert.equal(await v("SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')",[l36,'gramsetu_ops_health_private.'+t]),false);}
 await role(l36);await deny('SELECT * FROM marketplace.orders');await assert.rejects(()=>db.query('SELECT gramsetu_ops_health_runtime.challenge()'),e=>['42501','P0002'].includes(e.code));await role('postgres');
 console.log('PASS 0236 sole two health read signatures, NOLOGIN empty assignment/key registries, no raw/global RPC, canonical ACL/metadata/RLS parity');
 await db.close();closed=true;
 execFileSync('python3',[fileURLToPath(new URL('./increment-0236/exercise_increment_0236.py',import.meta.url))],{env,stdio:'inherit',timeout:300000});
 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});closed=false;
 const before37=await catalog(),s37=await readFile(new URL('./increment-0237/0237_city_test_wishlist.sql',import.meta.url));assert.equal(sha(s37),'79c9c27c89bd0555a4996fa7d34a7b60d59658bf80ba46742d71f8c1dbeb8b32');await db.exec(s37.toString());assert.deepEqual(await catalog(),before37);
 const l37='gs_test_wishlist';assert.deepEqual(await signatures(l37),['gramsetu_wishlist_runtime.act(uuid,text,text,text,uuid,bigint,text)','gramsetu_wishlist_runtime.challenge()']);assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[l37]),false);
 for(const t of ['keys','saved','requests']){assert.equal(await v('SELECT count(*)::int FROM gramsetu_wishlist_private.'+t),0);assert.equal(await v("SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')",[l37,'gramsetu_wishlist_private.'+t]),false);}
 await role(l37);await deny('SELECT * FROM marketplace.inventory_lots');await assert.rejects(()=>db.query('SELECT gramsetu_wishlist_runtime.challenge()'),e=>['42501','P0002'].includes(e.code));await role('postgres');
 console.log('PASS 0237 sole two wishlist signatures, NOLOGIN empty private registries, no raw inventory or direct commerce, canonical ACL/metadata/RLS parity');
 await db.close();closed=true;
 execFileSync('python3',[fileURLToPath(new URL('./increment-0237/exercise_increment_0237.py',import.meta.url))],{env,stdio:'inherit',timeout:300000});

 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});closed=false;
 const before38=await catalog(),s38=await readFile(new URL('./increment-0238/0238_city_signed_test_ops_work_read.sql',import.meta.url));assert.equal(sha(s38),'6011cc333cc898e230956e4b893e79cb3efc234f1646bfe6a867218de2a632da');await db.exec(s38.toString());assert.deepEqual(await catalog(),before38);
 const l38='gs_test_commercial_ops_work_read';assert.deepEqual(await signatures(l38),['gramsetu_ops_work_runtime.challenge()','gramsetu_ops_work_runtime.logistics(uuid,text,integer,bigint,text)','gramsetu_ops_work_runtime.orders(uuid,text,integer,bigint,text)']);assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[l38]),false);assert.equal(await v('SELECT count(*)::int FROM gramsetu_ops_work_private.keys'),0);
 for(const t of ['gramsetu_ops_work_private.keys','gramsetu_ops_health_private.assignments','marketplace.orders','marketplace.stock_reservations'])assert.equal(await v("SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')",[l38,t]),false);
 await role(l38);await deny('SELECT * FROM marketplace.orders');await assert.rejects(()=>db.query('SELECT gramsetu_ops_work_runtime.challenge()'),e=>['42501','P0002'].includes(e.code));await role('postgres');
 console.log('PASS 0238 sole three read signatures, NOLOGIN empty private registry, no raw order/stock access, canonical metadata/ACL/RLS parity');
 await db.close();closed=true;
 execFileSync('python3',[fileURLToPath(new URL('./increment-0238/exercise_increment_0238.py',import.meta.url))],{env,stdio:'inherit',timeout:300000});
 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});closed=false;
 const before39=await catalog(),s39=await readFile(new URL('./increment-0239/0239_city_test_ops_media_metadata.sql',import.meta.url));assert.equal(sha(s39),'465a4e554a77fb531f5018682d37d6532d1518adfd8294aa6b28e610b4b7f224');await db.exec(s39.toString());assert.deepEqual(await catalog(),before39);
 const l39='gs_test_media_review';assert.deepEqual(await signatures(l39),['gramsetu_media_review_runtime.challenge()','gramsetu_media_review_runtime.list_metadata(uuid,text,bigint,text)']);assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[l39]),false);assert.equal(await v('SELECT count(*)::int FROM gramsetu_media_review_private.keys'),0);
 for(const t of ['gramsetu_media_review_private.keys','gramsetu_ops_health_private.assignments','marketplace.product_media','marketplace.city_commercial_catalogue_evidence_manifests','marketplace.city_commercial_catalogue_artifact_locators'])assert.equal(await v("SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')",[l39,t]),false);
 await role(l39);await deny('SELECT * FROM marketplace.product_media');await assert.rejects(()=>db.query('SELECT gramsetu_media_review_runtime.challenge()'),e=>['42501','P0002'].includes(e.code));await role('postgres');
 console.log('PASS 0239 sole two read signatures, NOLOGIN empty private registry, no raw media or private locators, canonical metadata/ACL/RLS parity');
 await db.close();closed=true;
 execFileSync('python3',[fileURLToPath(new URL('./increment-0239/exercise_increment_0239.py',import.meta.url))],{env,stdio:'inherit',timeout:300000});
 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});closed=false;
 const before40=await catalog(),s40=await readFile(new URL('./increment-0240/0240_city_signed_test_ops_audit.sql',import.meta.url));assert.equal(sha(s40),'a3c02f796dfd694017ade2e1d18ccfb5a104ebcd959a6dee878ae2f9d12c1f98');await db.exec(s40.toString());assert.deepEqual(await catalog(),before40);
 const l40='gs_test_ops_audit_read';assert.deepEqual(await signatures(l40),['gramsetu_ops_audit_runtime.challenge()','gramsetu_ops_audit_runtime.read_audit(uuid,text,integer,bigint,text)'].sort());assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[l40]),false);assert.equal(await v('SELECT count(*)::int FROM gramsetu_ops_audit_private.keys'),0);
 for(const t of ['gramsetu_ops_audit_private.keys','marketplace.orders','marketplace.stock_reservations'])assert.equal(await v("SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')",[l40,t]),false);
 await role(l40);await deny('SELECT * FROM marketplace.orders');await assert.rejects(()=>db.query('SELECT gramsetu_ops_audit_runtime.challenge()'),e=>['42501','P0002'].includes(e.code));await role('postgres');
 console.log('PASS 0240 exact two signatures, NOLOGIN, empty key registry, no canonical raw tables, marketplace source and ACL parity');
 await db.close();closed=true;
 execFileSync('python3',[fileURLToPath(new URL('./increment-0240/exercise_increment_0240.py',import.meta.url))],{env,stdio:'inherit',timeout:300000});
 for(const fixture of ['health','work']) execFileSync('python3',[fileURLToPath(new URL('./increment-0241/expiry-seam-'+fixture+'.py',import.meta.url))],{env:{...env,GS_EXPIRY_EXPECT_DENIED:'0'},stdio:'inherit',timeout:300000});
 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});closed=false;
 const opCatalog41=async()=> (await db.query("SELECT oid::regprocedure::text sig,pg_get_functiondef(oid) def,proacl::text acl,pg_get_userbyid(proowner) owner,proconfig,provolatile,prosecdef FROM pg_proc WHERE pronamespace IN ('gramsetu_ops_health_runtime'::regnamespace,'gramsetu_ops_work_private'::regnamespace) ORDER BY 1")).rows;
 const before41=await catalog(),opsBefore41=await opCatalog41(),s41=await readFile(new URL('./increment-0241/0241_city_ops_end_profile_expiry.sql',import.meta.url));assert.equal(sha(s41),'1d0a05838b9d3d4f9c5f40cb2cd7b7c06026dee3e80fbd27982e6a10d65743be');await db.exec(s41.toString());assert.deepEqual(await catalog(),before41);
 const opsAfter41=await opCatalog41();let changed41=0;for(let i=0;i<opsBefore41.length;i++){const a=opsBefore41[i],b=opsAfter41[i];const {def:prior,...pm}=a,{def:now,...nm}=b;assert.deepEqual(pm,nm);if(prior!==now){assert.equal(now.replace(" OR floor(extract(epoch FROM clock_timestamp()))>=(m->>'valid_until')::bigint",''),prior);changed41++}}assert.equal(changed41,2);
 await db.close();closed=true;
 for(const fixture of ['health','work']) execFileSync('python3',[fileURLToPath(new URL('./increment-0241/expiry-seam-'+fixture+'.py',import.meta.url))],{env:{...env,GS_EXPIRY_EXPECT_DENIED:'1'},stdio:'inherit',timeout:300000});
 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});closed=false;
 const before42=await catalog(),s42=await readFile(new URL('./increment-0242/0242_city_test_training_assessment.sql',import.meta.url));assert.equal(sha(s42),'8212c801c02c8a8257342f001895d6c2e0bd6a7c6960fe0d1a71d59bda8483b6');await db.exec(s42.toString());assert.deepEqual(await catalog(),before42);
 const l42='gs_test_training_assessment';assert.deepEqual(await signatures(l42),['gramsetu_training_runtime.challenge()','gramsetu_training_runtime.assess(uuid,text,text,text,integer,text,integer[],uuid,bigint,text)'].sort());assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[l42]),false);assert.equal(await v('SELECT count(*)::int FROM gramsetu_training_private.keys'),0);
 for(const t of ['gramsetu_training_private.keys','marketplace.orders','marketplace.stock_reservations'])assert.equal(await v("SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')",[l42,t]),false);
 await role(l42);await deny('SELECT * FROM marketplace.orders');await assert.rejects(()=>db.query('SELECT gramsetu_training_runtime.challenge()'),e=>['42501','P0002'].includes(e.code));await role('postgres');
 console.log('PASS 0242 exact two signatures, NOLOGIN, empty key registry, no canonical raw tables, marketplace source and ACL parity');
 await db.close();closed=true;
 execFileSync('python3',[fileURLToPath(new URL('./increment-0242/exercise_increment_0242.py',import.meta.url))],{env,stdio:'inherit',timeout:300000});
 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});closed=false;
 const before43=await catalog(),s43=await readFile(new URL('./increment-0243/0243_city_signed_test_ops_system.sql',import.meta.url));assert.equal(sha(s43),'7c7532ad11da73f941b2083d95488f836fc5f8a9d334544ad7782b19b91d8438');await db.exec(s43.toString());assert.deepEqual(await catalog(),before43);
 const l43='gs_test_ops_system_read';assert.deepEqual(await signatures(l43),['gramsetu_ops_system_runtime.challenge()','gramsetu_ops_system_runtime.read_system(uuid,text,bigint,text)'].sort());assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[l43]),false);assert.equal(await v('SELECT count(*)::int FROM gramsetu_ops_system_private.keys'),0);
 for(const t of ['gramsetu_ops_system_private.keys','marketplace.orders','marketplace.stock_reservations'])assert.equal(await v("SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')",[l43,t]),false);
 await role(l43);await deny('SELECT * FROM marketplace.orders');await assert.rejects(()=>db.query('SELECT gramsetu_ops_system_runtime.challenge()'),e=>['42501','P0002'].includes(e.code));await role('postgres');
 console.log('PASS 0243 exact two signatures, NOLOGIN, empty key registry, no canonical raw tables, marketplace source and ACL parity');
 await db.close();closed=true;
 execFileSync('python3',[fileURLToPath(new URL('./increment-0243/exercise_increment_0243.py',import.meta.url))],{env,stdio:'inherit',timeout:300000});
 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});closed=false;
 const before44=await catalog(),s44=await readFile(new URL('./increment-0244/0244_city_signed_test_ops_ai_experiment.sql',import.meta.url));assert.equal(sha(s44),'37ba47405ad470bb8ed746bd575d7cd81afc9305a09d6c5d029a2ed5ead0bc71');await db.exec(s44.toString());assert.deepEqual(await catalog(),before44);
 const l44='gs_test_ops_ai_read';assert.deepEqual(await signatures(l44),['gramsetu_ops_ai_runtime.challenge()','gramsetu_ops_ai_runtime.read_experiment(uuid,text,bigint,text)'].sort());assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[l44]),false);assert.equal(await v('SELECT count(*)::int FROM gramsetu_ops_ai_private.keys'),0);
 for(const t of ['gramsetu_ops_ai_private.keys','marketplace.orders','marketplace.stock_reservations'])assert.equal(await v("SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')",[l44,t]),false);
 await role(l44);await deny('SELECT * FROM marketplace.orders');await assert.rejects(()=>db.query('SELECT gramsetu_ops_ai_runtime.challenge()'),e=>['42501','P0002'].includes(e.code));await role('postgres');
 console.log('PASS 0244 exact two signatures, NOLOGIN, empty key registry, no canonical raw tables, marketplace source and ACL parity');
 await db.close();closed=true;
 execFileSync('python3',[fileURLToPath(new URL('./increment-0244/exercise_increment_0244.py',import.meta.url))],{env,stdio:'inherit',timeout:300000});
 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});closed=false;
 const before45=await catalog(),s45=await readFile(new URL('./increment-0245/0245_city_test_legacy_image_metadata.sql',import.meta.url));assert.equal(sha(s45),'f8d456ae6475738bc337b69203c6947ab4915fc03fd1f9a0638b0c5e3a93bd80');await db.exec(s45.toString());assert.deepEqual(await catalog(),before45);
 const l45='gs_test_legacy_image_metadata';assert.deepEqual(await signatures(l45),['gramsetu_legacy_image_runtime.challenge()','gramsetu_legacy_image_runtime.list_metadata(uuid,text,bigint,text)'].sort());assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[l45]),false);assert.equal(await v('SELECT count(*)::int FROM gramsetu_legacy_image_private.keys'),0);
 for(const t of ['gramsetu_legacy_image_private.keys','marketplace.orders','marketplace.stock_reservations'])assert.equal(await v("SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')",[l45,t]),false);
 await role(l45);await deny('SELECT * FROM marketplace.orders');await assert.rejects(()=>db.query('SELECT gramsetu_legacy_image_runtime.challenge()'),e=>['42501','P0002'].includes(e.code));await role('postgres');
 console.log('PASS 0245 exact two signatures, NOLOGIN, empty key registry, no canonical raw tables, marketplace source and ACL parity');
 await db.close();closed=true;
 execFileSync('python3',[fileURLToPath(new URL('./increment-0245/exercise_increment_0245.py',import.meta.url))],{env,stdio:'inherit',timeout:300000});
}catch(e){console.error("COMBINED FAILED",e.code||"",e.message);process.exitCode=1;}finally{if(!closed)await db.close();if(checkpoint23)await rm(checkpoint23,{recursive:true,force:true});await rm(D,{recursive:true,force:true});}
