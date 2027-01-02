import {tmpdir} from 'node:os';import {join} from 'node:path';
/** Actual local exact 132+0205+0206 default closed and legacy parity. No hosted access. */
import assert from 'node:assert/strict';import {PGlite} from '@electric-sql/pglite';import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';import {readFile,mkdtemp,rm} from 'node:fs/promises';import {createHash} from 'node:crypto';
const baselineRoot=new URL('../../../gramsetu/marketplace/db/',import.meta.url),DB='gramsetu_stock_test_918273645abc',D=await mkdtemp(join(tmpdir(),'gs-0206-closed-'));
const first=await PGlite.create(D);await first.exec('CREATE DATABASE '+DB);await first.close();const db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});
const sha=x=>createHash('sha256').update(x).digest('hex');
const v=async(q,p=[])=>Object.values((await db.query(q,p)).rows[0])[0],deny=async(q,p=[])=>assert.rejects(()=>db.query(q,p),e=>e.code==='42501');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const catalog=async()=>({f:(await db.query("SELECT p.oid::regprocedure::text sig,p.prosrc body,pg_get_functiondef(p.oid) def,p.proacl::text acl,pg_get_userbyid(p.proowner) owner,p.prosecdef,p.provolatile,p.proparallel,p.proconfig,p.proisstrict,p.proleakproof,p.procost,p.prorows,p.prorettype::regtype::text result FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='marketplace' ORDER BY sig")).rows,p:(await db.query("SELECT * FROM pg_policies WHERE schemaname='marketplace' ORDER BY tablename,policyname")).rows});
const role=async r=>{await db.exec('RESET SESSION AUTHORIZATION');await db.exec('SET SESSION AUTHORIZATION '+r)};
try{
 await db.exec(`CREATE ROLE authenticated NOLOGIN;CREATE ROLE anonymous NOLOGIN;CREATE SCHEMA neon_auth;CREATE TABLE neon_auth."user"(id uuid PRIMARY KEY);CREATE SCHEMA auth;CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
 const baseline=JSON.parse(await readFile(new URL('./baseline-sha256.json',import.meta.url),'utf8'));
 const files=(await readFile(new URL('checks/p0_checkout_replay_order.txt',baselineRoot),'utf8')).trim().split(/\r?\n/).filter(Boolean);
 assert.equal(baseline.commit,'7b8e179e8fdbce47b08e1633dc6b1db4e3424154');assert.equal(baseline.files.length,132);
 assert(files.length>=132);assert.deepEqual(files.slice(0,132),baseline.files.map(x=>x.path));
 for(const [i,f] of files.slice(0,132).entries()){
  assert.match(f,/^(?:[a-zA-Z0-9_-]+\/)*[0-9]{4}_[a-zA-Z0-9_-]+\.sql$/);
  const b=await readFile(new URL(f,baselineRoot));assert.equal(sha(b),baseline.files[i].sha256,'Baseline content drift '+f);
  await db.exec(b.toString());if((i+1)%30===0)console.log('replayed',i+1);
 }
 const baseSql=await readFile(new URL('./0205_city_commercial_server_actor_runtime.sql',import.meta.url),'utf8');assert.equal(sha(baseSql),'e2c0d0cc5ac015e1b5959044d48ece432a8244600a41a643e73cab2cc745c470');await db.exec(baseSql);
 const before=await catalog(),expected=JSON.parse(await readFile(new URL('./0206-expected-canonical-bodies.json',import.meta.url),'utf8')),sql=await readFile(new URL('./0206_city_commercial_core_actor_wiring.sql',import.meta.url),'utf8');
 assert.equal(Object.keys(expected).length,10);assert.equal(sha(sql),'632ca4bde5d4c4d97b277d19e292f31e42abeb262f38bb055e41932d67438173');console.log('0206 SHA',sha(sql));
 const tamper=before.f.find(x=>x.sig==='marketplace.has_platform_role(text)');
 await db.exec(tamper.def.replace(tamper.body,tamper.body+'\n-- local source drift\n'));
 await assert.rejects(()=>db.exec(sql),/0206 exact closure source drift/);await db.exec('ROLLBACK');await db.exec(tamper.def);
 await db.exec(sql);
 const after=await catalog();assert.equal(after.f.length,before.f.length);assert.equal(after.p.length,before.p.length);
 for(const old of before.f){const n=after.f.find(x=>x.sig===old.sig);assert(n);const {body,def,...meta}=n,{body:prior,def:priorDef,...priorMeta}=old;
 assert.deepEqual(meta,priorMeta,'canonical metadata/ACL drift '+old.sig);
 if(Object.hasOwn(expected,old.sig)){assert.equal(body,expected[old.sig]);}
 else{assert.equal(body,prior);assert.equal(def,priorDef)}
 }
 let policyChanges=0;for(const p of before.p){const q=after.p.find(x=>x.tablename===p.tablename&&x.policyname===p.policyname);const qual=p.qual?.replaceAll('auth.uid()','marketplace.current_auth_user_id()')??null,check=p.with_check?.replaceAll('auth.uid()','marketplace.current_auth_user_id()')??null;assert.deepEqual(q,{...p,qual,with_check:check});if(qual!==p.qual||check!==p.with_check)policyChanges++}
 assert.equal(policyChanges,3);assert.equal(await v("SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='marketplace' AND strpos(p.prosrc,'auth.uid()')>0"),120);
 assert.equal(await v('SELECT gramsetu_actor_private.reviewed_actor_wiring()'),false);assert.equal(await v('SELECT gramsetu_actor_private.live_core_cutover_enabled()'),false);assert.equal(await v('SELECT count(*)::int FROM gramsetu_actor_private.binding'),0);assert.equal(await v('SELECT count(*)::int FROM marketplace.city_commercial_live_launch_releases'),0);
 for(const [r,expect] of [['gs_live_customer_rpc','989e10fc42d02c43e17c3cf44acab851a77f3aacbd32dbb7f9748406ef2ddc8c'],['gs_live_seller_rpc','b5f6c552d9beca0ccc9787144a4d23189a5d3649a170c08d9306393226d10c59']]){
  assert.equal(await v("SELECT gramsetu_actor_private.effective_allowlist_sha($1)",[r]),expect);assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[r]),false);
  await role(r);await deny('SELECT * FROM gramsetu_actor_private.binding');await deny('SELECT * FROM marketplace.orders');await deny('SELECT marketplace.list_my_city_commercial_orders(10)');await deny('SELECT gramsetu_actor_runtime.challenge()');await deny('SELECT gramsetu_actor_runtime.confirm_actor()');
  await db.exec('BEGIN');await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[A]);await db.query("SELECT set_config('gramsetu.live_actor',$1,true)",[B]);await deny(r==='gs_live_customer_rpc'?'SELECT gramsetu_actor_runtime.list_my_city_commercial_orders(10)':"SELECT gramsetu_actor_runtime.accept_city_commercial_pickup_order('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',true)");await db.exec('ROLLBACK');await role('postgres');
 }
 await role('authenticated');await db.exec('BEGIN');await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[A]);await db.query("SELECT set_config('gramsetu.live_actor',$1,true)",[B]);assert.equal(await v('SELECT marketplace.current_auth_user_id()'),A);await deny('SELECT gramsetu_actor_runtime.challenge()');await db.exec('ROLLBACK');await role('anonymous');await deny('SELECT marketplace.current_auth_user_id()');
 console.log('PASS exact 132+0205+0206; intentional drift denied, 10 exact canonical body changes (7 direct+helper+2 gate methods), all 482 metadata/ACL preserved, 3 exact RLS expressions, 120 direct UID fallback/untouched, lane ACL hashes unchanged, legacy auth A despite forged GUC B, new lanes closed; no keys/release/live roles activated.');
}catch(e){console.error('FAIL',e.code||'',e.message);process.exitCode=1}finally{await db.close();await rm(D,{recursive:true,force:true})}
