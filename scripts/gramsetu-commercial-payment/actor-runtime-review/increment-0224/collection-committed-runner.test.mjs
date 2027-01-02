import test from 'node:test';import assert from 'node:assert/strict';
import {createPublicCollectionCommittedRunner} from './collection-committed-runner.mjs';
import {COLLECTION_SQL} from './guest-collection-route.mjs';
test('exact reviewed role endpoint fixed SQL, no generic or alternate connection',async()=>{
 let calls=0;
 const expected={login:'gs_public_collection_rpc',database:'gramsetu_stock_test_123456abcdef',hostname:'ep-test-local.c-5.ap-southeast-1.aws.neon.tech'};
 const connectionString='postgresql://gs_public_collection_rpc:placeholder@'+expected.hostname+'/'+expected.database+'?sslmode=verify-full';
 const opts={expected,connectionString,roleVerified:true,neon:(dsn,o)=>{assert.equal(dsn,connectionString);assert.deepEqual(o,{fullResults:true,arrayMode:false});return{query:async(sql,args)=>{calls++;assert.equal(sql,COLLECTION_SQL);assert.equal(args.length,9);return{rows:[{value:{offers:[],limited:false,next_cursor:null}}]};}};}};
 const runner=createPublicCollectionCommittedRunner(opts);
 const args=['00000000-0000-4000-8000-000000000001','a'.repeat(64),'456001','MP_ART_HANDLOOM','test','','ANY',null,12];
 assert.deepEqual((await runner(COLLECTION_SQL,args)).rows[0].value,{offers:[],limited:false,next_cursor:null});
 await assert.rejects(runner('SELECT * FROM marketplace.orders',args));await assert.rejects(runner(COLLECTION_SQL,args.slice(1)));assert.equal(calls,1);
 for(const patch of [{roleVerified:false},{expected:{...expected,login:'owner'}},{connectionString:connectionString.replace('verify-full','require')},{connectionString:connectionString.replace('.c-5.','.c-6.') }])assert.throws(()=>createPublicCollectionCommittedRunner({...opts,...patch}));
});
