import test from 'node:test';import assert from 'node:assert/strict';import {webcrypto,createHash} from 'node:crypto';
import {mkdtemp,copyFile,writeFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {pathToFileURL} from 'node:url';
const origin='https://protected-fixture.invalid',txt='QA synthetic terms only — कोई वास्तविक बिक्री नहीं',hash=createHash('sha256').update(txt).digest('hex'),scopeId='11111111-1111-4111-8111-111111111111',path='/gramsetu/marketplace/commercial-artifacts/'+hash+'.txt';
globalThis.location={origin,pathname:'/gramsetu/marketplace/'};
if(!globalThis.crypto)globalThis.crypto=webcrypto;
function response(body,{url=origin+path,redirected=false,headers={}}={}){
 const r=new Response(body,{headers});Object.defineProperty(r,'url',{value:url});Object.defineProperty(r,'redirected',{value:redirected});return r;
}
test('exact signed bytes and same-origin credentials; never redirects; bounded response',async t=>{
 const temp=await mkdtemp(join(tmpdir(),'gs-artifact-test-'));t.after(()=>rm(temp,{recursive:true,force:true}));
 await copyFile(new URL('./city-commercial-transport.js',import.meta.url),join(temp,'city-commercial-transport.js'));
 await writeFile(join(temp,'package.json'),'{"type":"module"}');
 const cfg={enabled:true,sourceSha:'a'.repeat(40),origin,mode:'test',enrollment:'managed',authMode:'same_origin',authUrl:origin+'/api/gramsetu/auth',anonymousAuthUrl:'https://ep-fixture.neonauth.us-east-2.aws.neon.tech/fixture/auth',dataApiUrl:'https://ep-fixture.apirest.us-east-2.aws.neon.tech/fixture/rest/v1',approvedArtifactHashes:[hash],offerArtifacts:{[scopeId]:{revision:1,sha256:hash}}};
 await writeFile(join(temp,'city-commercial-build.js'),'export const CITY_COMMERCIAL_BUILD = '+JSON.stringify(cfg)+';');
 const {commercialConfig}=await import(pathToFileURL(join(temp,'city-commercial-transport.js')).href);
 const old=globalThis.fetch;let attempts=0;
 const call=()=>commercialConfig().loadApprovedOfferTerms({scopeId,revision:1,sha256:hash});
 try{
  globalThis.fetch=async(url,opts)=>{attempts++;assert.equal(url,origin+path);assert.deepEqual(opts,{credentials:'same-origin',cache:'no-store',redirect:'error'});return response(txt)};
  assert.equal(await call(),txt);assert.equal(attempts,1);
  await assert.rejects(()=>commercialConfig().loadApprovedOfferTerms({scopeId,revision:2,sha256:hash}),/MISMATCH/);assert.equal(attempts,1);
  for(const bad of [
   response(txt+' changed'),response(txt,{redirected:true}),response(txt,{url:'https://other.invalid'+path}),
   response(txt,{headers:{'content-length':'256001'}}),response(new Uint8Array(256001)),response(new Uint8Array([255,254])),
  ]){globalThis.fetch=async()=>bad;await assert.rejects(call,/COMMERCIAL_ARTIFACT_(INVALID|UNAVAILABLE)/)}
  globalThis.location={origin:'https://other.invalid',pathname:'/gramsetu/marketplace/'};assert.equal(commercialConfig(),null);
 }finally{globalThis.fetch=old;globalThis.location={origin,pathname:'/gramsetu/marketplace/'};}
});
