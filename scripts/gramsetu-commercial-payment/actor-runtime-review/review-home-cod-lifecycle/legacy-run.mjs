import assert from 'node:assert/strict';import {PGlite} from '@electric-sql/pglite';import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';import {readFile,mkdtemp,rm} from 'node:fs/promises';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import {tmpdir} from 'node:os';import {join} from 'node:path';import {fileURLToPath} from 'node:url';
const root=new URL('../../../../gramsetu/marketplace/db/',import.meta.url),D=await mkdtemp(join(tmpdir(),'gs-0212-review-')),DB='gramsetu_stock_test_918273645abc';
let db;try{
 const first=await PGlite.create(D);await first.exec('CREATE DATABASE '+DB);await first.close();db=await PGlite.create(D,{database:DB,extensions:{pgcrypto}});
 await db.exec('CREATE ROLE authenticated NOLOGIN;CREATE ROLE anonymous NOLOGIN;CREATE SCHEMA neon_auth;CREATE TABLE neon_auth."user"(id uuid PRIMARY KEY,"emailVerified" boolean,email text);CREATE SCHEMA auth;CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting(\'request.jwt.claim.sub\',true),\'\')::uuid $$;');
 const paths=['migrations/0001_marketplace_core.sql','migrations/0010_rls_auth_identity_helper.sql','proposed/0014_sandbox_payment_event_reconciliation.sql','proposed/0015_sandbox_capture_journal.sql','proposed/0018_sandbox_cod_cash_reconciliation.sql','proposed/0092_sandbox_cod_shift_close.sql'];
 for(const p of paths){const sql=await readFile(new URL(p,root));await db.exec(sql.toString())}
 assert.equal((await db.query("SELECT to_regclass('marketplace.city_commercial_home_checkout_orders') x")).rows[0].x,null);
 console.log('PASS exact isolated LEGACY-only schema compile; canonical HOME tables absent');
 await db.close();db=null;
 execFileSync('python3',[fileURLToPath(new URL('./legacy-entry.py',import.meta.url))],{env:{...process.env,GS_LOCAL_DB_DIR:D,GS_REVIEW_TEMP_ROOT:tmpdir(),TMPDIR:tmpdir(),PYTHONUNBUFFERED:'1',PYTHONDONTWRITEBYTECODE:'1'},stdio:'inherit',timeout:30000});
}catch(e){console.error('FAIL',e.code||'',e.message);process.exitCode=1}finally{if(db)await db.close();await rm(D,{recursive:true,force:true})}
