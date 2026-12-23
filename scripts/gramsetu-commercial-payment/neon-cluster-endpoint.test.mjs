import test from 'node:test';import assert from 'node:assert/strict';
import {authBaseUrl} from './neon-auth.mjs';import {createRestrictedCommittedRunner} from './host-adapter.mjs';
const ep='ep-synthetic-example-001',db='gramsetu_stock_test_example',login='gs_rate_fixture';
test('observed Neon cluster prefix only; exact role hostname/database still enforced',()=>{
 const suffix='c-5.ap-southeast-1.aws.neon.tech',url='https://'+ep+'.neonauth.'+suffix+'/'+db+'/auth';
 assert.equal(authBaseUrl(url),url);
 const runner=(host,expectedHost)=>createRestrictedCommittedRunner({role:'rate',connectionString:'postgresql://'+login+':synthetic@'+host+'/'+db+'?sslmode=require',expected:{hostname:expectedHost,database:db,login},roleVerified:true,neon:()=>({query:async()=>({rows:[{value:true}]})})});
 assert.equal(typeof runner(ep+'.'+suffix,ep+'.'+suffix),'function');
 for(const bad of ['foo.ap-southeast-1.aws.neon.tech','c-x.ap-southeast-1.aws.neon.tech','c-5.extra.ap-southeast-1.aws.neon.tech','c-5.ap-southeast-1.aws.neon.tech.evil.invalid']){
  assert.throws(()=>authBaseUrl('https://'+ep+'.neonauth.'+bad+'/'+db+'/auth'));assert.throws(()=>runner(ep+'.'+bad,ep+'.'+bad));
 }
 assert.throws(()=>runner(ep+'.'+suffix,ep+'.c-6.ap-southeast-1.aws.neon.tech'));
});
