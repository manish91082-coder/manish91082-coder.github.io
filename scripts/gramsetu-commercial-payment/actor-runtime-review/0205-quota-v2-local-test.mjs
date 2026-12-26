import {tmpdir} from 'node:os';import {join} from 'node:path';
/** Local ONLY: extract exact 0205 v2 proof, scope check and submit wrapper into
 synthetic mock gate. Production 0205 remains default closed and unchanged.
 Exercises intended future reviewed wiring at cap=1 and review-hash mismatch. */
import assert from 'node:assert/strict';import {PGlite} from '@electric-sql/pglite';import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';import {readFile,mkdtemp,rm} from 'node:fs/promises';import {createHash,createHmac,randomBytes} from 'node:crypto';
const d=await mkdtemp(join(tmpdir(),'gs-quota-v2-local-')),DB='gramsetu_stock_test_918273645abc',p=await PGlite.create(d);await p.exec('CREATE DATABASE '+DB);await p.close();const db=await PGlite.create(d,{database:DB,extensions:{pgcrypto}});
const uid=n=>n.toString().padStart(8,'0')+'-1111-4111-8111-111111111111',actor=uid(1),profile=uid(2),offer=uid(3),slot=uid(4),release=uid(5),order=uid(6),next=uid(7),secret=randomBytes(32),sessionSha='a'.repeat(64),transport='b'.repeat(64),roleReview='c'.repeat(64),lane='gs_live_customer_rpc';
const sha=x=>createHash('sha256').update(x).digest('hex'),norm=x=>Array.isArray(x)?x.map(norm):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,norm(x[k])])):x;
const v=async(q,a=[])=>Object.values((await db.query(q,a)).rows[0])[0],deny=async(q,a=[])=>assert.rejects(()=>db.query(q,a),e=>e.code==='42501');
const setRole=async r=>{await db.exec('RESET SESSION AUTHORIZATION');await db.exec('SET SESSION AUTHORIZATION '+r)};
const argsFor=request=>({p_request_id:request,p_scope:offer,p_slot:slot,p_quantity:1,p_reviewed_quote:{mode:'live',product_name:'परीक्षण'},p_proof_sha256:'d'.repeat(64),p_confirmed:true});
const bind=async(args,override={})=>{const c=await v('SELECT gramsetu_actor_runtime.challenge()');const digest=sha(JSON.stringify(norm(args))),expiry=Math.floor(Date.now()/1000)+15,fields={...c,...override};
 const mac=createHmac('sha256',secret).update(['GS-LIVE-ACTOR-v2',fields.deployment_id,fields.project,fields.branch,fields.database,fields.release_id,fields.lane,fields.key_id,fields.transport_review_sha256,fields.role_review_sha256,fields.allowlist_sha256,c.xid,c.pid,sessionSha,actor,'submit_my_city_commercial_pickup','offer',offer,digest,expiry].join('|')).digest('hex');
 return v('SELECT gramsetu_actor_runtime.bind_actor($1,$2,$3,$4,$5,$6,$7,$8)',[actor,sessionSha,'submit_my_city_commercial_pickup','offer',offer,digest,expiry,mac]);
};
const rpc=async args=>v('SELECT gramsetu_actor_runtime.submit_my_city_commercial_pickup($1,$2,$3,$4,$5,$6,$7)',[args.p_request_id,args.p_scope,args.p_slot,args.p_quantity,JSON.stringify(args.p_reviewed_quote),args.p_proof_sha256,args.p_confirmed]);
try{
 const src=await readFile(new URL('./0205_city_commercial_server_actor_runtime.sql',import.meta.url),'utf8');
 function extract(name){const start=src.indexOf('CREATE FUNCTION '+name+'(');assert(start>=0);const end=src.indexOf('END $fn$;',start);const first=src.indexOf('$fn$;',src.indexOf('AS $fn$',start)+7);assert(first>=0);return src.slice(start,first+5)+'\n'}
 await db.exec(`CREATE ROLE gs_live_customer_rpc NOLOGIN NOINHERIT;CREATE SCHEMA gramsetu_actor_private;CREATE SCHEMA gramsetu_actor_runtime;CREATE SCHEMA gramsetu_actor_crypto;CREATE SCHEMA marketplace;
 REVOKE ALL ON SCHEMA gramsetu_actor_private,gramsetu_actor_runtime,gramsetu_actor_crypto,marketplace FROM PUBLIC;
 CREATE EXTENSION pgcrypto WITH SCHEMA gramsetu_actor_crypto;
 CREATE TABLE gramsetu_actor_private.binding(lane text PRIMARY KEY,project_id text,branch_id text,database_name text,deployment_id text,release_id uuid,key_id text,key_material bytea,transport_review_sha256 text,role_review_sha256 text,allowlist_sha256 text);
 CREATE TABLE marketplace.city_commercial_live_launch_offer_scopes(release_id uuid,offer_scope_id uuid);
 CREATE TABLE marketplace.city_commercial_live_launch_orders(release_id uuid,order_id uuid,offer_scope_id uuid);
 CREATE TABLE marketplace.city_commercial_checkout_orders(order_id uuid,offer_scope_id uuid,mode text,customer_profile_id uuid);
 CREATE TABLE marketplace.orders(id uuid,customer_profile_id uuid);
 CREATE TABLE marketplace.customer_profiles(id uuid,user_id uuid);
 CREATE FUNCTION marketplace.city_commercial_live_launch_scope_current(p_scope uuid,p_new bool,p_quantity integer,p_amount bigint) RETURNS bool LANGUAGE sql AS $$ SELECT NOT p_new OR (SELECT count(*) FROM marketplace.city_commercial_live_launch_orders WHERE offer_scope_id=p_scope)<1 $$;
 CREATE FUNCTION marketplace.city_commercial_live_launch_order_current(p_order uuid) RETURNS bool LANGUAGE sql AS $$ SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_live_launch_orders WHERE order_id=p_order) $$;
 -- LOCAL fixture substitutes only active binding/real provider prerequisites.
 CREATE FUNCTION gramsetu_actor_private.reviewed_actor_wiring() RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;`);
 for(const n of ['gramsetu_actor_private.resource_current','gramsetu_actor_private.submitted_order_current','gramsetu_actor_private.effective_allowlist_sha','gramsetu_actor_private.canonical_arg'])await db.exec(extract(n));
 await db.exec(`CREATE FUNCTION gramsetu_actor_private.current_binding() RETURNS gramsetu_actor_private.binding LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog,pg_temp AS $$DECLARE b gramsetu_actor_private.binding;BEGIN SELECT * INTO STRICT b FROM gramsetu_actor_private.binding WHERE lane=session_user;IF b.allowlist_sha256 IS DISTINCT FROM gramsetu_actor_private.effective_allowlist_sha(b.lane) THEN RAISE EXCEPTION 'ACL mismatch' USING ERRCODE='42501';END IF;RETURN b;END$$;`);
 for(const n of ['gramsetu_actor_runtime.challenge','gramsetu_actor_private.verify_bound','gramsetu_actor_runtime.bind_actor','gramsetu_actor_runtime.confirm_actor','gramsetu_actor_private.bound_release'])await db.exec(extract(n));
 await db.exec(`CREATE FUNCTION marketplace.current_auth_user_id() RETURNS uuid LANGUAGE sql SECURITY DEFINER AS $$ SELECT gramsetu_actor_private.verify_bound() $$;
 CREATE FUNCTION marketplace.submit_my_city_commercial_pickup(p_request_id uuid,p_scope uuid,p_slot uuid,p_quantity int,p_reviewed_quote jsonb,p_proof_sha256 text,p_confirmed bool) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER AS $$DECLARE a uuid:=marketplace.current_auth_user_id();r uuid:=gramsetu_actor_private.bound_release();p uuid;BEGIN IF NOT marketplace.city_commercial_live_launch_scope_current(p_scope,true,p_quantity,NULL) THEN RAISE EXCEPTION 'quota' USING ERRCODE='42501';END IF; SELECT id INTO STRICT p FROM marketplace.customer_profiles WHERE user_id=a;INSERT INTO marketplace.orders VALUES(p_request_id,p);INSERT INTO marketplace.city_commercial_checkout_orders VALUES(p_request_id,p_scope,'live',p);INSERT INTO marketplace.city_commercial_live_launch_orders VALUES(r,p_request_id,p_scope);RETURN p_request_id;END$$;`);
 await db.exec(extract('gramsetu_actor_runtime.submit_my_city_commercial_pickup'));
 await db.exec("REVOKE ALL ON ALL FUNCTIONS IN SCHEMA gramsetu_actor_private,gramsetu_actor_runtime,marketplace FROM PUBLIC;GRANT USAGE ON SCHEMA gramsetu_actor_runtime TO gs_live_customer_rpc;GRANT EXECUTE ON FUNCTION gramsetu_actor_runtime.challenge(),gramsetu_actor_runtime.bind_actor(uuid,text,text,text,uuid,text,bigint,text),gramsetu_actor_runtime.confirm_actor(),gramsetu_actor_runtime.submit_my_city_commercial_pickup(uuid,uuid,uuid,integer,jsonb,text,boolean) TO gs_live_customer_rpc");
 const allow=await v("SELECT gramsetu_actor_private.effective_allowlist_sha($1)",[lane]);
 await db.query("INSERT INTO gramsetu_actor_private.binding VALUES($1,'local-project','br-local-contract',$2,'local-deployment',$3,'local-key-v2',$4,$5,$6,$7)",[lane,DB,release,secret,transport,roleReview,allow]);
 await db.query('INSERT INTO marketplace.city_commercial_live_launch_offer_scopes VALUES($1,$2)',[release,offer]);await db.query('INSERT INTO marketplace.customer_profiles VALUES($1,$2)',[profile,actor]);
 await setRole(lane);
 // Each independent stale review hash changes signed message, not accepted.
 for(const k of ['transport_review_sha256','role_review_sha256','allowlist_sha256']){await db.exec('BEGIN');await assert.rejects(()=>bind(argsFor(order),{[k]:'e'.repeat(64)}),e=>e.code==='42501');await db.exec('ROLLBACK')}
 await db.exec('BEGIN');assert.equal(await bind(argsFor(order)),actor);assert.equal(await rpc(argsFor(order)),order);assert.equal(await v('SELECT gramsetu_actor_runtime.confirm_actor()'),actor);await db.exec('COMMIT');
 await setRole('postgres');assert.equal(await v('SELECT count(*)::int FROM marketplace.city_commercial_live_launch_orders'),1);
 // Second request obtains proof without reapplying quota, then entry wrapper denies full quota.
 await setRole(lane);await db.exec('BEGIN');assert.equal(await bind(argsFor(next)),actor);await assert.rejects(()=>rpc(argsFor(next)),e=>e.code==='42501');await db.exec('ROLLBACK');
 await setRole('postgres');assert.equal(await v('SELECT count(*)::int FROM marketplace.city_commercial_live_launch_orders'),1);
 // Registry digest and actual effective grants mismatch independently denies challenge.
 await db.exec("CREATE FUNCTION gramsetu_actor_runtime.unreviewed() RETURNS bool LANGUAGE sql AS $$ SELECT true $$;REVOKE ALL ON FUNCTION gramsetu_actor_runtime.unreviewed() FROM PUBLIC;GRANT EXECUTE ON FUNCTION gramsetu_actor_runtime.unreviewed() TO gs_live_customer_rpc");
 await setRole(lane);await deny('SELECT gramsetu_actor_runtime.challenge()');await setRole('postgres');
 await db.exec('REVOKE EXECUTE ON FUNCTION gramsetu_actor_runtime.unreviewed() FROM gs_live_customer_rpc');await db.query("UPDATE gramsetu_actor_private.binding SET allowlist_sha256=$1",['f'.repeat(64)]);
 await setRole(lane);await deny('SELECT gramsetu_actor_runtime.challenge()');
 console.log('PASS extracted actual 0205 proof/wrapper, local mock future live wiring: cap=1 final order commits, non-admission confirm passes, next entry denied/full quota; review-hash mismatch x3 and actual extra RPC/registry ACL mismatch denied. No real release or activation.');
}catch(e){console.error('FAIL',e.code||'',e.message);process.exitCode=1}finally{secret.fill(0);await db.close();await rm(d,{recursive:true,force:true})}
