import {PGlite} from '@electric-sql/pglite';import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';import assert from 'node:assert/strict';
const D=process.env.GS_LOCAL_DB_DIR;assert(/^\/tmp\/gs-0212-review-[A-Za-z0-9]+$/.test(D));const d=await PGlite.create(D,{database:'postgres',extensions:{pgcrypto}});
try{await d.exec('CREATE DATABASE gramsetu_alt_profile TEMPLATE gramsetu_stock_test_918273645abc');}finally{await d.close()}
const x=await PGlite.create(D,{database:'gramsetu_alt_profile',extensions:{pgcrypto}});
try{
 assert.equal((await x.query('SELECT current_database() AS db')).rows[0].db,'gramsetu_alt_profile');
 await assert.rejects(()=>x.query("SELECT gramsetu_test_private.profile_current('gs_ops_applicant_rpc')"),e=>e.code==='42501'&&e.message.includes('isolated TEST profile only'));
 await x.exec('SET SESSION AUTHORIZATION gs_ops_applicant_rpc');
 await assert.rejects(()=>x.query("SELECT gramsetu_ops_runtime.challenge('11111111-1111-4111-8111-111111111111')"),e=>e.code==='42501'&&e.message.includes('wiring closed'));
 await x.exec('SET SESSION AUTHORIZATION postgres');
 await x.exec('SET SESSION AUTHORIZATION gs_live_customer_rpc');
 await assert.rejects(()=>x.query("SELECT gramsetu_actor_runtime.challenge()"),e=>e.code==='42501'&&e.message.includes('wiring closed'));
 await x.exec('SET SESSION AUTHORIZATION postgres');console.log('PASS actual different/non-commissioning database target rejects TEST profile, preserves both closed LIVE gate paths');
}finally{await x.close()}
const z=await PGlite.create(D,{database:'postgres',extensions:{pgcrypto}});try{await z.exec('DROP DATABASE gramsetu_alt_profile');}finally{await z.close()}
