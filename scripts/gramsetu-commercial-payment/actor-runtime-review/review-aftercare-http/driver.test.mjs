import test from 'node:test';import assert from 'node:assert/strict';import {AFTERCARE_LANES,aftercareSQLAllowlist,CHALLENGE} from './aftercare-http.mjs';import {createPinnedAftercareConnect} from './pinned-aftercare-driver.mjs';import {digest} from '../live-rpc-contract.mjs';import {ROLE_ACL_AUDIT_SQL} from '../live-native-driver.mjs';import {roleAuditSQL} from '../bounds.mjs';
const [buyer,seller,counter]=AFTERCARE_LANES,now=Math.floor(Date.now()/1000),functions=['gramsetu_ops_runtime.challenge(uuid)'];
const acl=digest(functions),profile={mode:'test',database:'gramsetu_stock_test_918273645abc',hostname:'ep-local-native.c-5.ap-southeast-1.aws.neon.tech',valid_from:now-1,valid_until:now+60,lanes:Object.fromEntries(AFTERCARE_LANES.map((k,i)=>[k,{transport_review_sha256:String(i+1).repeat(64),allowlist_sha256:acl}]))};
const cfg={enabled:true,profile,profileSha:digest(profile),driverReviewSha256:Object.fromEntries(AFTERCARE_LANES.map((k,i)=>[k,String(i+1).repeat(64)])),approvedAclSha256:Object.fromEntries(AFTERCARE_LANES.map(k=>[k,acl])),dsns:Object.fromEntries(AFTERCARE_LANES.map(k=>[k,'postgresql://'+k+':LOCAL_FAKE_'+k+'@'+profile.hostname+'/'+profile.database+'?sslmode=verify-full']))};
let variant='',last;
class FakeClient{constructor(c){this.config=c;this.closed=false;this.connection={stream:{authorized:variant!=='tls',encrypted:true,destroy:()=>this.closed=true}};last=this}on(){}connect(){}end(){this.closed=true}query({text}){if(text===roleAuditSQL)return {rows:[{db:profile.database,login:this.config.user,active_role:'none',elevated:false,memberships:0,db_owner:false,db_create:false,schema_create:0}]};if(text===ROLE_ACL_AUDIT_SQL)return {rows:[{raw:variant==='acl'?1:0,funcs:functions}]};return {rows:[{value:'ok'}]}}}
test('receipt/return transport subset, distinct role credentials, live/TLS/ACL denial',async()=>{
 const b=[...aftercareSQLAllowlist(buyer).keys()],s=[...aftercareSQLAllowlist(seller).keys()],c=[...aftercareSQLAllowlist(counter).keys()];
 assert(b.some(x=>x.includes('customer_receipt'))&&!b.some(x=>x.includes('approve_city_commercial_return'))&&!s.some(x=>x.includes('receive_city_commercial_return'))&&!c.some(x=>x.includes('approve_city_commercial_return')));
 for(const all of [b,s,c])assert(!all.some(x=>/request_my_city_commercial_return|support|handover|payment|refund_worker/.test(x)));
 assert.throws(()=>createPinnedAftercareConnect());const conn=createPinnedAftercareConnect({...cfg,Client:FakeClient});
 for(const v of ['tls','acl']){variant=v;await assert.rejects(conn(buyer));assert(last.closed)}
 variant='';const role=await conn(buyer);await role.query(CHALLENGE,['local']);await assert.rejects(role.query(s.find(x=>x.includes('approve_city_commercial_return')),['a','b','c',1,true]));assert(last.closed);
});
