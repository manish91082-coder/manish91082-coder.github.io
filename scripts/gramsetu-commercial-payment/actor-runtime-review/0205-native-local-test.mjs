import {tmpdir} from 'node:os';import {join} from 'node:path';
/** Actual fresh 132 canonical migration replay from exact 7b8e179 Git blob SHA, then
 reviewed default-closed 0205. Local PGlite only; no hosted/real data. */
import assert from 'node:assert/strict';import {PGlite} from '@electric-sql/pglite';import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';import {readFile,mkdtemp,rm} from 'node:fs/promises';import {createHash} from 'node:crypto';
const baselineRoot=new URL('../../../gramsetu/marketplace/db/',import.meta.url),DB='gramsetu_stock_test_918273645abc',D=await mkdtemp(join(tmpdir(),'gs-0205-local-'));
const first=await PGlite.create(D);await first.exec('CREATE DATABASE '+DB);await first.close();const db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});

const v=async(q,p=[])=>Object.values((await db.query(q,p)).rows[0])[0],deny=async(q,p=[])=>assert.rejects(()=>db.query(q,p),e=>e.code==='42501');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',sha=x=>createHash('sha256').update(x).digest('hex');
const catalog=async()=>({f:(await db.query("SELECT p.oid::regprocedure::text sig,encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex') hash,p.proacl::text acl,pg_get_userbyid(p.proowner) owner,p.prosecdef,p.provolatile,p.proconfig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='marketplace' ORDER BY sig")).rows,
 p:(await db.query("SELECT * FROM pg_policies WHERE schemaname='marketplace' ORDER BY tablename,policyname")).rows});
const role=async n=>{await db.exec('RESET SESSION AUTHORIZATION');await db.exec('SET SESSION AUTHORIZATION '+n)};
try{
 await db.exec(`CREATE ROLE authenticated NOLOGIN;CREATE ROLE anonymous NOLOGIN;CREATE SCHEMA neon_auth;CREATE TABLE neon_auth."user"(id uuid PRIMARY KEY);CREATE SCHEMA auth;CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
 const baseline=JSON.parse(await readFile(new URL('./baseline-sha256.json',import.meta.url),'utf8'));
 const files=(await readFile(new URL('checks/p0_checkout_replay_order.txt',baselineRoot),'utf8')).trim().split(/\r?\n/).filter(Boolean);assert.equal(baseline.files.length,132);assert(files.length>=132);assert.deepEqual(files.slice(0,132),baseline.files.map(x=>x.path));
 assert.equal(baseline.commit,'7b8e179e8fdbce47b08e1633dc6b1db4e3424154');
 for(const [i,f] of files.slice(0,132).entries()){
  assert.match(f,/^(?:[a-zA-Z0-9_-]+\/)*[0-9]{4}_[a-zA-Z0-9_-]+\.sql$/);
  const b=await readFile(new URL(f,baselineRoot));assert.equal(sha(b),baseline.files[i].sha256,'Baseline content drift '+f);
  await db.exec(b.toString());if((i+1)%30===0)console.log('replayed',i+1);
 }
 const before=await catalog();
 const membership=before.f.find(x=>x.sig==='marketplace.issue_my_city_commercial_membership_document(uuid,uuid,uuid,boolean)');assert(membership);
 const sql=await readFile(new URL('./0205_city_commercial_server_actor_runtime.sql',import.meta.url),'utf8');
 assert.equal(sha(sql),'e2c0d0cc5ac015e1b5959044d48ece432a8244600a41a643e73cab2cc745c470');console.log('0205 SHA',sha(sql),'0204 membership definition SHA',membership.hash);
 await db.exec(sql);const after=await catalog();
 assert.equal(after.f.length,before.f.length);assert.deepEqual(after.p,before.p);
 const expectedGrant=new Set(['marketplace.current_auth_user_id()','marketplace.list_my_city_commercial_orders(integer)','marketplace.read_my_city_commercial_pickup_quote(uuid,uuid,integer)','marketplace.submit_my_city_commercial_pickup(uuid,uuid,uuid,integer,jsonb,text,boolean)','marketplace.accept_city_commercial_pickup_order(uuid,uuid,boolean)','marketplace.read_my_city_commercial_cancel(uuid)','marketplace.request_my_city_commercial_cancel(uuid,uuid,text,boolean)']);
 let changed=0;
 for(const old of before.f){const n=after.f.find(x=>x.sig===old.sig);assert(n);const {acl,...other}=n,{acl:oldAcl,...otherOld}=old;assert.deepEqual(other,otherOld,'canonical metadata/source changed '+old.sig);
  if(expectedGrant.has(old.sig)){assert(acl.includes('gs_live_actor_wrapper_owner=X/'),'expected wrapper owner execute missing '+old.sig);assert.equal(acl.replace(/,gs_live_actor_wrapper_owner=X\/[^,}]+/,''),oldAcl,'unexpected ACL change '+old.sig);changed++}
  else assert.equal(acl,oldAcl,'unreviewed canonical ACL change '+old.sig);
 }
 assert.equal(changed,7);
 assert.equal(await v('SELECT count(*)::integer FROM gramsetu_actor_private.binding'),0);
 assert.equal(await v('SELECT gramsetu_actor_private.reviewed_actor_wiring()'),false);
 assert.equal(await v('SELECT count(*)::integer FROM marketplace.city_commercial_live_launch_releases'),0);
 console.log('PASS exact 132 baseline SHA256s + 0205, canonical '+after.f.length+' function definitions/owners/config unchanged, '+after.p.length+' policies preserved, seven narrow NOLOGIN wrapper-owner EXECUTE additions only; 0204 hash preserved');
 const common=['gramsetu_actor_runtime.bind_actor(uuid,text,text,text,uuid,text,bigint,text)','gramsetu_actor_runtime.challenge()','gramsetu_actor_runtime.confirm_actor()'];
 const buyer=[...common,'gramsetu_actor_runtime.list_my_city_commercial_orders(integer)','gramsetu_actor_runtime.read_my_city_commercial_cancel(uuid)','gramsetu_actor_runtime.read_my_city_commercial_pickup_quote(uuid,uuid,integer)','gramsetu_actor_runtime.request_my_city_commercial_cancel(uuid,uuid,text,boolean)','gramsetu_actor_runtime.submit_my_city_commercial_pickup(uuid,uuid,uuid,integer,jsonb,text,boolean)'].sort();
 const seller=[...common,'gramsetu_actor_runtime.accept_city_commercial_pickup_order(uuid,uuid,boolean)'].sort();
 for(const [r,expected] of [['gs_live_customer_rpc',buyer],['gs_live_seller_rpc',seller]]){
  const actual=(await db.query("SELECT p.oid::regprocedure::text sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema','pg_toast') AND n.nspname !~ '^pg_(toast_)?temp_[0-9]+$' AND has_schema_privilege($1,n.oid,'USAGE') AND has_function_privilege($1,p.oid,'EXECUTE') ORDER BY 1",[r])).rows.map(x=>x.sig);
  assert.deepEqual(actual,expected);const aclSha=sha(JSON.stringify(expected));assert.equal(await v('SELECT gramsetu_actor_private.effective_allowlist_sha($1)',[r]),aclSha);console.log('EXACT ACL SHA',r,aclSha);
  assert.equal(await v('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[r]),false);
  await role(r);await deny('SELECT * FROM gramsetu_actor_private.binding');await deny('SELECT * FROM marketplace.orders');await deny('SELECT marketplace.list_my_city_commercial_orders(10)');await deny('SELECT gramsetu_actor_private.verify_bound()');await deny('SELECT gramsetu_actor_runtime.challenge()');
  await db.exec('BEGIN');await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[A]);await db.query("SELECT set_config('gramsetu.live_actor',$1,true)",[B]);await deny("SELECT gramsetu_actor_runtime.bind_actor($1,$2,'list_my_city_commercial_orders','scoped_list',NULL,$3,$4,$5)",[A,'a'.repeat(64),'b'.repeat(64),Math.floor(Date.now()/1000)+10,'c'.repeat(64)]);await db.exec('ROLLBACK');
  await deny('SELECT gramsetu_actor_runtime.confirm_actor()');await deny(r==='gs_live_customer_rpc'?'SELECT gramsetu_actor_runtime.list_my_city_commercial_orders(10)':"SELECT gramsetu_actor_runtime.accept_city_commercial_pickup_order('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',true)");
  await role('postgres');
 }
 await role('authenticated');await db.exec('BEGIN');await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[A]);assert.equal(await v('SELECT marketplace.current_auth_user_id()'),A);await deny('SELECT gramsetu_actor_runtime.challenge()');await db.exec('ROLLBACK');await role('anonymous');await deny('SELECT marketplace.current_auth_user_id()');await deny('SELECT gramsetu_actor_runtime.challenge()');
 console.log('PASS closed actual SQL roles: exact lane effective ACL, no underlying direct canonical RPC, raw private/table/forged claim/confirm denied, unchanged legacy authenticated and anonymous behavior; no real record or key provisioned.');
}catch(e){console.error('FAIL',e.code||'',e.message);process.exitCode=1}finally{await db.close();await rm(D,{recursive:true,force:true})}
