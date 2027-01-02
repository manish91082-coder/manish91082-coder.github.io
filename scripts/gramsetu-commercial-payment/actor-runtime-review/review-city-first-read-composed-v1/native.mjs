import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {generateKeyPairSync,sign} from 'node:crypto';
import {createCityFirstReadRuntime} from './city-first-read-composed.mjs';
import {cityNeonKeySetSha256} from './city-neon-key-binding.mjs';
import {LOCAL_SESSION_COOKIE} from '../../neon-auth.mjs';
const {socket,database,buyer,other,order,scope}=JSON.parse(process.argv[2]);
const sourceSha=process.env.GS_FIRST_READ_SHA;
const app='https://first-city-native.invalid';
const authOrigin='https://ep-loopback-isolated.neonauth.us-east-2.aws.neon.tech';
const pinPath='/api/gramsetu/rpc/guest/list_city_commercial_pickup_offers';
const collectionPath='/api/gramsetu/rpc/guest/list_city_commercial_pickup_collection_offers';
const orderPath='/api/gramsetu/rpc/private/list_my_city_commercial_orders';
const signing = generateKeyPairSync('ed25519');
const backup = generateKeyPairSync('ed25519');
const rotated = generateKeyPairSync('ed25519');
const asPublic = (pair, kid) => ({...pair.publicKey.export({format:'jwk'}), kid, alg:'EdDSA',use:'sig'});
const active = asPublic(signing,'fixture-active');
const spare = asPublic(backup,'fixture-spare');
let authKeys = [spare,active];
const authBaseUrl = authOrigin+'/'+database+'/auth';
const authCalls = [];
const localSession = new Map([
 ['synthetic_local_buyer_cookie',{actor:buyer,session:'fixture-buyer'}],
 ['synthetic_local_other_cookie',{actor:other,session:'fixture-other'}]
]);
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');

const exact={sourceSha,ownerId:'team_fixture',projectId:'prj_fixture',deploymentId:'dpl_fixture',environment:'preview',origin:app,
 branchId:'br-fixture',database,runtimeVersion:'local-test',issuer:'https://workload.invalid/test',
 audience:'local-fixture',workloadSubject:'fixture:preview',workloadJwksSha256:'c'.repeat(64),authJwksSha256:cityNeonKeySetSha256({keys:authKeys}),authBaseUrl,authIssuer:authOrigin,authAudience:authOrigin,
 roleReviewSha256:'a'.repeat(64),runtimeReviewSha256:'b'.repeat(64)};
let now=1700000000000;
const clock=()=>now;
let transactionCount=0;
async function fetchAuth(url, opts){
 authCalls.push(url);
 assert.equal(opts.cache,'no-store');
 assert.equal(opts.redirect,'error');
 if(url===authBaseUrl+'/.well-known/jwks.json')return Response.json({keys:authKeys});
 assert.equal(url,authBaseUrl+'/get-session?disableCookieCache=true');
 const credential=String(opts.headers.Cookie).split('=').at(-1);
 const entry=localSession.get(credential);
 if(!entry)return new Response(null,{status:401});
 const iat=Math.floor(now/1000);
 const unsigned=encode({kid:active.kid,alg:'EdDSA'})+'.'+encode({
  sub:entry.actor,role:'authenticated',aud:authOrigin,iss:authOrigin,iat,exp:iat+300
 });
 const token=unsigned+'.'+sign(null,Buffer.from(unsigned),signing.privateKey).toString('base64url');
 return Response.json({
  user:{id:entry.actor,emailVerified:true},
  session:{id:entry.session,userId:entry.actor,expiresAt:new Date(now+600000).toISOString()}
 },{headers:{'set-auth-jwt':token}});
}
function makeTransaction(role){
 return async ({readOnly,signal},work)=>{
  signal.throwIfAborted();
  transactionCount++;
  const python=fileURLToPath(new URL('./native-tx.py',import.meta.url));
  const child=spawn('python3',['-u',python,socket,database,role,String(readOnly)],{stdio:['pipe','pipe','inherit']});
  const closed=once(child,'close');
  const readline=createInterface({input:child.stdout});
  const lines=readline[Symbol.asyncIterator]();
  const stop=()=>child.kill();
  signal.addEventListener('abort',stop,{once:true});
  async function exchange(packet){
   child.stdin.write(JSON.stringify(packet)+'\n');
   const response=await lines.next();
   if(response.done)throw Error('synthetic native transaction ended');
   const result=JSON.parse(response.value);
   if(result.failed)throw Error('synthetic native transaction refused');
   return result;
  }
  try{
   const result=await work((query,args)=>exchange({query,args}));
   assert.deepEqual(await exchange({finish:true}),{committed:true});
   child.stdin.end();
   assert.deepEqual(await closed,[0,null]);
   return result;
  }catch(error){
   throw error;
  }finally{
   signal.removeEventListener('abort',stop);
   child.stdin.end();
   readline.close();
   await closed;
  }
 };
}
const catalogueRole='gs_first_read_guest_fixture',ownerRole='gs_first_read_owner_fixture';
const makeHandler=(ownerLogin=ownerRole,enabled=true)=>createCityFirstReadRuntime({
 enabled,binding:{...exact,mode:'test',pins:['456001'],actors:[buyer,other]},clock,
 observeAdmission:async()=>({...exact,observedAtMs:now,expiresAtMs:now+10000}),
 cookieName:'fixture.session_token',fetchAuth,catalogueRole,ownerRole,
 catalogueTransaction:makeTransaction(catalogueRole),ownerTransaction:makeTransaction(ownerLogin)
});
const handle=makeHandler();
const request=(path,args,actor,origin=app,cookie)=>new Request(app+path,{
 method:'POST',headers:{origin,'content-type':'application/json',...(actor?{'x-gramsetu-expected-actor':actor}:{}),
 ...(cookie?{cookie:LOCAL_SESSION_COOKIE+'='+cookie}:{})},
 body:JSON.stringify(args)
});
const buyerCookie='synthetic_local_buyer_cookie', otherCookie='synthetic_local_other_cookie';
const pinArgs={p_pin:'456001',p_limit:12},orderArgs={p_limit:20};
const pinRead=await handle(request(pinPath,pinArgs));
assert.equal(pinRead.status,200);
assert.deepEqual((await pinRead.json()).value.map(row=>row.id),[scope]);
const catalogue=await handle(request(collectionPath,{...pinArgs,p_mode:'test',p_collection:'MP_ART_HANDLOOM'}));
assert.equal(catalogue.status,200);
assert.deepEqual((await catalogue.json()).value.offers.map(row=>row.id),[scope]);
assert.equal((await handle(request(orderPath,orderArgs,buyer))).status,401);

const own=await handle(request(orderPath,orderArgs,buyer,app,buyerCookie));
assert.equal(own.status,200);
assert.deepEqual((await own.json()).value.map(row=>row.order_id),[order]);
assert.equal((await handle(request(orderPath,orderArgs,other,app,buyerCookie))).status,401);
assert.deepEqual(await (await handle(request(orderPath,orderArgs,other,app,otherCookie))).json(),{value:[]});
assert.equal((await handle(request(orderPath,orderArgs,buyer,app,otherCookie))).status,401);
assert.equal((await handle(request(pinPath,pinArgs,null,'https://other.invalid'))).status,403);
assert.equal((await handle(request('/api/gramsetu/rpc/private/read_my_city_commercial_customer_receipt',{p_order:order},buyer))).status,403);
console.log('PASS same-origin TEST boundary calls actual local PIN/collection SQL and owner summary once per actor; no guest/wrong-actor receipt or order');

const wrongLogin=makeHandler(catalogueRole);
const deniedLogin=await wrongLogin(request(orderPath,orderArgs,buyer,app,buyerCookie));
assert.equal(deniedLogin.status,503);
console.log('PASS mismatched dedicated login rejected by the typed read port');

const readsBeforeRotation=transactionCount;
now+=61000;
authKeys=[active,asPublic(rotated,spare.kid)];
const changed=await handle(request(orderPath,orderArgs,buyer,app,buyerCookie));
assert.equal(changed.status,503);
assert.deepEqual(await changed.json(),{code:'FIRST_READ_CLOSED'});
assert.equal(transactionCount,readsBeforeRotation);
assert.equal(authCalls.at(-1),authBaseUrl+'/.well-known/jwks.json');
const guest=await handle(request(pinPath,pinArgs));
assert.equal(guest.status,200);
assert.deepEqual((await guest.json()).value.map(row=>row.id),[scope]);
assert.equal(transactionCount,readsBeforeRotation+1);
const disabled=makeHandler(ownerRole,false);
assert.equal((await disabled(request(pinPath,pinArgs))).status,503);
assert.equal(transactionCount,readsBeforeRotation+1);
console.log('PASS verified fixture cookie and pinned synthetic JWKS feed distinct real local PostgreSQL logins; turnover closes before DB access, guest offers stay available');
