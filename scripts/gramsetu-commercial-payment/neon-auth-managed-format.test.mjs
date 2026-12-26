import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync, sign} from 'node:crypto';
import {createNeonJwtVerifier,createNeonCommercialAuth,reviewedNeonJwtClaims,LOCAL_SESSION_COOKIE} from './neon-auth.mjs';
const base='https://ep-new-isolated.neonauth.us-east-2.aws.neon.tech/neondb/auth';
const otherBranch='https://ep-other.neonauth.us-east-2.aws.neon.tech/neondb/auth';
const host=new URL(base).origin,app='https://qa.gramsetu.example.invalid',aud=host,uid='11111111-1111-4111-8111-111111111111',now=1700000000000;
const kp=generateKeyPairSync('ed25519'),otherKey=generateKeyPairSync('ed25519'),jwk={...kp.publicKey.export({format:'jwk'}),kid:'fixture',alg:'EdDSA',use:'sig'};
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const jwt=(extra={},key=kp.privateKey)=>{const s=enc({alg:'EdDSA',kid:'fixture',typ:'JWT'})+'.'+enc({iss:host,aud,sub:uid,role:'authenticated',iat:Math.floor(now/1000)-5,exp:Math.floor(now/1000)+900,...extra});return s+'.'+sign(null,Buffer.from(s),key).toString('base64url');};
const response=(val,headers={})=>new Response(JSON.stringify(val),{headers:{'Content-Type':'application/json',...headers}});
function fixture(verified=true){
 const calls=[];
 const fetchImpl=async(url,opt)=>{
  calls.push(url);assert.equal(opt.redirect,'error');assert.equal(opt.cache,'no-store');
  if(url===base+'/.well-known/jwks.json')return response({keys:[jwk]});
  assert.equal(url,base+'/get-session?disableCookieCache=true');
  assert.equal(opt.headers.Cookie,'__Secure-neon-auth.session_token=synthetic_opaque_session_cookie');
  return response({user:{id:uid,emailVerified:verified},session:{id:'session',userId:uid,expiresAt:new Date(now+600000).toISOString()}},{'set-auth-jwt':jwt()});
 };
 const opts={baseUrl:base,issuer:host,audience:host,fetchImpl,clock:()=>now,allowedOrigin:app,cookieName:'__Secure-neon-auth.session_token'};
 return{opts,calls};
}
test('reviewed exact managed host-only claims, DB pinned JWKS and no cross branch',async()=>{
 const f=fixture(),verify=createNeonJwtVerifier(f.opts);
 assert.equal((await verify(jwt())).userId,uid);
 for(const token of [jwt({iss:otherBranch}),jwt({iss:new URL(otherBranch).origin,aud:new URL(otherBranch).origin}),jwt({iss:base}),jwt({aud:base}),jwt({aud:[host,base]}),jwt({role:'anonymous'}),jwt({},otherKey.privateKey)])await assert.rejects(()=>verify(token));
 assert.deepEqual(f.calls,[base+'/.well-known/jwks.json']);
 assert.equal(reviewedNeonJwtClaims(base,host,host),true);
 assert.equal(reviewedNeonJwtClaims(base,base,'legacy-reviewed-audience'),true);
 for(const [iss,a] of [[host,base],[host,'synthetic'],[host,new URL(otherBranch).origin],[otherBranch,host],['https://evil.invalid',host],[base,'https://evil.invalid'],[base,new URL(otherBranch).origin],[base,'*'],[host+'/',host]])assert.equal(reviewedNeonJwtClaims(base,iss,a),false);
 assert.throws(()=>createNeonJwtVerifier({...f.opts,issuer:host,audience:base}));
 assert.throws(()=>createNeonJwtVerifier({...f.opts,issuer:new URL(otherBranch).origin,audience:new URL(otherBranch).origin}));
});
test('actual format active same-user uncached cookie session requires emailVerified true',async()=>{
 for(const verified of [true,false]){const f=fixture(verified),auth=createNeonCommercialAuth(f.opts);
 const req=new Request(app+'/api/gramsetu/auth/session',{method:'POST',headers:{Origin:app,Cookie:LOCAL_SESSION_COOKIE+'=synthetic_opaque_session_cookie'}});
 const result=await auth.verifySession({accessToken:jwt(),request:req});
 assert.equal(result?.verified??false,verified);assert.equal(result?.userId??null,verified?uid:null);
 assert.deepEqual(f.calls,[base+'/.well-known/jwks.json',base+'/get-session?disableCookieCache=true']);
 }
});
test('legacy reviewed path issuer remains supported and pinned, no new fallback',async()=>{const f=fixture();const legacy='gramsetu-reviewed-test-audience';const verify=createNeonJwtVerifier({...f.opts,issuer:base,audience:legacy});assert.equal((await verify(jwt({iss:base,aud:legacy}))).userId,uid);await assert.rejects(()=>verify(jwt()));await assert.rejects(()=>verify(jwt({iss:base,aud:'other'})));});
