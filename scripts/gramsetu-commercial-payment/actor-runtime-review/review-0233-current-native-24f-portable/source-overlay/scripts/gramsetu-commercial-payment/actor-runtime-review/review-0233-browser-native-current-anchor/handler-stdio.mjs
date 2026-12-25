// Test-only transport adapter: exact existing handler; no server route is registered.
import {createInterface} from 'node:readline';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const rl=createInterface({input:process.stdin})[Symbol.asyncIterator]();
const out=x=>process.stdout.write(JSON.stringify(x)+'\n');
const take=async()=>JSON.parse((await rl.next()).value);
const root=process.env.GS_REVIEW_REPO;
const handlerPath=resolve(root,'scripts/gramsetu-commercial-payment/actor-runtime-review/increment-0233/offer-box-preview.mjs');
if(createHash('sha256').update(readFileSync(handlerPath)).digest('hex')!=='ff98c64a0b0996d13ba2bf3a45db18746d9605ab6d89d2c9db8be6422fe4e715')throw Error('current exact corrected handler source drift');
const {createOfferPreviewHandler}=await import(pathToFileURL(handlerPath));
const envelope=await take();
const origin='https://protected.example.invalid';
const routes={'/api/gramsetu/test/customer/offer-preview/list':'LIST','/api/gramsetu/test/customer/offer-preview/review':'APPLY'};
const path=new URL(envelope.url).pathname;
if(!Object.hasOwn(routes,path))throw Error('fixture path denied');
const handler=createOfferPreviewHandler({
 enabled:true,pin:{origin},action:routes[path],
 currentSession:async req=>req.headers.get('cookie')==='qa-synthetic=local-fixture'&&envelope.fixtureActor?{userId:envelope.fixtureActor,sessionId:'0233 synthetic session',expiresAtMs:Date.now()+30000}:null,
 limitRequest:async()=>true,
 readPreview:async ({signal,...scope})=>{
  if(signal.aborted)throw Error('aborted');
  out({read:scope});
  const x=await take();if(x.denied)throw Error('native denial');
  return x.result;
 }
});
const req=new Request(envelope.url,{method:envelope.method,headers:envelope.headers,body:envelope.body});
const response=await handler(req);out({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
rl.return?.();
process.stdin.destroy();
