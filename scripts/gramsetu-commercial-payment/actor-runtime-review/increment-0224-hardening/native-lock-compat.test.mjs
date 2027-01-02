/** Independent PGlite transaction-lock compatibility, exact 0224 wrapper SQL.
 * Synthetic parent tables/functions intentionally stubbed (no commercial
 * semantics claim); dedicated pool facade sends SQL to actual embedded PG.
 * No hosted socket, actual pg Pool, credentials, DNS, TLS, or real data. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {COLLECTION_SQL} from './guest-collection-route.mjs';
import {createPublicCollectionCommittedRunner} from './collection-committed-runner.mjs';
const DB='gramsetu_stock_test_123456abcdef',role='gs_public_collection_rpc';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',binding='33333333-3333-4333-8333-333333333333';
const digest=s=>createHash('sha256').update(s).digest('hex'),bind=digest('synthetic binding');
test('actual embedded PostgreSQL exact 0224 wrapper locks: READ ONLY 25006, corrected READ WRITE passes',async()=>{
 const d=await mkdtemp(join(tmpdir(),'gs-0224-lock-'));let db;
 try{
  const first=await PGlite.create(d);await first.exec('CREATE DATABASE '+DB);await first.close();
  db=await PGlite.create(d,{database:DB});
  // Parent functions here explicitly synthetic stubs, exact 0224 migration unchanged.
  await db.exec(`CREATE ROLE anonymous NOLOGIN;CREATE ROLE authenticated NOLOGIN;CREATE SCHEMA neon_auth;CREATE TABLE neon_auth."user"(id uuid PRIMARY KEY);CREATE SCHEMA marketplace;
   CREATE TABLE marketplace.platform_roles(user_id uuid,platform_role text,revoked_at timestamptz,granted_at timestamptz);
   CREATE FUNCTION marketplace.restrict_city_commercial_origin_supply_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic audit mutation forbidden';END $$;
   CREATE FUNCTION marketplace.reject_city_commercial_history_rewrite() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic audit mutation forbidden';END $$;
   CREATE FUNCTION marketplace.commercial_payment_mode_matches_database(p_mode text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT p_mode='test' AND current_database()='gramsetu_stock_test_123456abcdef' $$;
   CREATE FUNCTION marketplace.list_city_commercial_pickup_collection_page(text,text,text,text,text,text,integer) RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_object('offers','[]'::jsonb,'limited',false,'next_cursor',NULL) $$;`);
  const sql=await readFile(new URL('../increment-0224/0224_city_commercial_public_collection_runtime.sql',import.meta.url),'utf8');
  assert.equal(digest(sql),'7559229a03a06893242b6360f98b8a132d12cb19a694b304dad581dc5dddd8cd');await db.exec(sql);
  await db.query('INSERT INTO neon_auth."user"(id) VALUES($1),($2)',[a,b]);
  await db.query("INSERT INTO marketplace.platform_roles(user_id,platform_role,granted_at) VALUES($1,'SUPER_ADMIN',clock_timestamp()),($2,'OPERATIONS_ADMIN',clock_timestamp())",[a,b]);
  await db.query("INSERT INTO gramsetu_public_collection_runtime.review_bindings(id,mode,database_name,project_id,branch_id,source_sha,binding_sha,scope_sha,review_sha,tech_reviewer_id,ops_approver_id,valid_until) VALUES($1,'test',current_database(),'synthetic-project','br-test-synthetic',$2,$3,$4,$5,$6,$7,clock_timestamp()+interval '10 minutes')",[binding,'a'.repeat(40),bind,digest('456001:MP_ART_HANDLOOM'),'b'.repeat(64),a,b]);
  await db.query("INSERT INTO gramsetu_public_collection_runtime.review_scopes(binding_id,pincode,collection) VALUES($1,'456001','MP_ART_HANDLOOM')",[binding]);
  await db.exec('SET SESSION AUTHORIZATION '+role);
  const args=[binding,bind,'456001','MP_ART_HANDLOOM','test','','ANY',null,12];
  await assert.rejects(()=>db.query('SELECT * FROM gramsetu_public_collection_runtime.review_bindings'),e=>e.code==='42501');
  await db.exec('BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY');
  await assert.rejects(()=>db.query(COLLECTION_SQL,args),e=>e.code==='25006');
  await db.exec('ROLLBACK');
  let released=[],calls=[];
  // Pool boundary deliberately mocked: each SQL command actually executes
  // in the embedded local PostgreSQL-compatible engine on the narrow lane.
  class LocalPool {
   constructor(opts){assert.equal(opts.connectionTimeoutMillis,700)}
   on(){}async end(){}
   async connect(){return {query:async(s,v)=>{calls.push(s);return db.query(s,v)},release(destroy){released.push(destroy)}}}
  }
  const expected={login:role,database:DB,hostname:'ep-synthetic.c-5.ap-southeast-1.aws.neon.tech'};
  const runner=createPublicCollectionCommittedRunner({expected,connectionString:'postgresql://'+role+':placeholder@'+expected.hostname+'/'+DB+'?sslmode=verify-full',Pool:LocalPool,roleVerified:true,nativeDriverVerified:true});
  const result=await runner(COLLECTION_SQL,args);
  assert.deepEqual(result,{rows:[{value:{offers:[],limited:false,next_cursor:null}}]});
  assert.deepEqual(released,[undefined]);assert.equal(calls[0],'BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE');assert.equal(calls.at(-1),'COMMIT');
  await db.close();db=await PGlite.create(d,{database:DB}); // fresh local admin, not privileged pool connection
  assert.equal(Number((await db.query('SELECT count(*) AS n FROM gramsetu_public_collection_runtime.review_bindings')).rows[0].n),1);
  assert.equal(Number((await db.query('SELECT count(*) AS n FROM gramsetu_public_collection_runtime.review_scopes')).rows[0].n),1);
  console.log('PASS exact 0224 wrapper SQL row locking: READ ONLY 25006, corrected READ WRITE successful under dedicated role, row counts unchanged; synthetic downstream stub, local fake pool facade only');
 }finally{if(db)await db.close();await rm(d,{recursive:true,force:true});}
});
