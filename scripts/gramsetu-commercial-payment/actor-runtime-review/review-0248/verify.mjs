import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';import {execFileSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
const base=new URL('../../../../gramsetu/marketplace/db/',import.meta.url);
const src=new URL('../',import.meta.url);
const sha=x=>createHash('sha256').update(x).digest('hex');
const D=await mkdtemp(join(tmpdir(),'gs-0212-review-'));
const DB='gramsetu_stock_test_918273645abc';
let db;
const f='gramsetu_stock_scope_review_private.read_bound_lot_v1(uuid,uuid)';
try{
 const first=await PGlite.create(D);await first.exec('CREATE DATABASE '+DB);await first.close();
 db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});
 await db.exec(`CREATE ROLE authenticated NOLOGIN;CREATE ROLE anonymous NOLOGIN;CREATE SCHEMA neon_auth;CREATE TABLE neon_auth."user"(id uuid PRIMARY KEY,"emailVerified" boolean,email text);CREATE SCHEMA auth;CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
 const rawBaseline=await readFile(new URL('baseline-sha256.json',src));assert.equal(sha(rawBaseline),'c27335e2dd0a4f88341c8015e51904dda4bc1cb781a2929623df84d7c3c00290');
 const baseline=JSON.parse(rawBaseline.toString());
 assert.equal(baseline.commit,'7b8e179e8fdbce47b08e1633dc6b1db4e3424154');assert.equal(baseline.files.length,132);
 for (const row of baseline.files){const b=await readFile(new URL(row.path,base));assert.equal(sha(b),row.sha256);await db.exec(b.toString());}
 console.log('PASS exact 132 canonical migrations');
 const sql=await readFile(new URL('./0248_city_stock_role_scope_TEST.sql',import.meta.url));assert.equal(sha(sql),'5d0aeb10c829f2e775c1ecdce52f495464926ee0653cea24c1cdc88bcdb3795e');
 const catalog=async()=>(await db.query("SELECT p.oid::regprocedure::text sig,pg_get_functiondef(p.oid) def,p.proacl::text acl,pg_get_userbyid(p.proowner) owner FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='marketplace' ORDER BY 1")).rows;
 const before=await catalog();await db.exec(sql.toString());assert.deepEqual(before,await catalog());
 console.log('PASS detached helper compiled; canonical marketplace functions/ACL/owners unchanged');
 for (const r of ['authenticated','anonymous']){
  assert.equal((await db.query("SELECT has_function_privilege($1,$2,'EXECUTE') x",[r,f])).rows[0].x,false);
  assert.equal((await db.query("SELECT has_schema_privilege($1,'gramsetu_stock_scope_review_private','USAGE') x",[r])).rows[0].x,false);
  assert.equal((await db.query("SELECT has_table_privilege($1,'gramsetu_stock_scope_review_private.bindings','SELECT') x",[r])).rows[0].x,false);
 }
 assert.equal((await db.query('SELECT count(*)::int n FROM gramsetu_stock_scope_review_private.bindings')).rows[0].n,0);
 for(const r of ['anonymous','authenticated']){
  await db.exec('SET SESSION AUTHORIZATION '+r);
  await assert.rejects(()=>db.query('SELECT gramsetu_stock_scope_review_private.read_bound_lot_v1(NULL,NULL)'),e=>{console.log('direct rejection',r,e.code,e.message);return e.code==='42501'||/permission denied for schema gramsetu_stock_scope_review_private/.test(e.message)});
  await db.exec('SET SESSION AUTHORIZATION postgres');
 }
 await assert.rejects(()=>db.query("SELECT gramsetu_stock_scope_review_private.read_bound_lot_v1('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222')"),e=>e.code==='42501');
 await assert.rejects(()=>db.query('TRUNCATE gramsetu_stock_scope_review_private.bindings'),e=>e.code==='55000');
 console.log('PASS empty-owner lookup denied; anonymous/authenticated direct invoke/ACL denied; truncate immutability denied');
 await db.close();db=null;
 execFileSync('python3',[fileURLToPath(new URL('./role_fixture.py',import.meta.url))],{env:{PATH:process.env.PATH,GS_LOCAL_DB_DIR:D,GS_REVIEW_TEMP_ROOT:tmpdir(),TMPDIR:tmpdir(),PYTHONDONTWRITEBYTECODE:'1',PYTHONUNBUFFERED:'1'},stdio:'inherit',timeout:240000});
}catch(e){console.error('FAIL',e.code||'',e.message);process.exitCode=1}finally{if(db)await db.close();await rm(D,{recursive:true,force:true})}
