import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
const origin='https://qa-fresh.invalid',sourceSha='a'.repeat(40),actor='00000001-1111-4111-8111-111111111111',other='00000002-1111-4111-8111-111111111111';
for(const v of [3]){
 const {createVillageCityBrowserBridge}=await import('../village-city-browser-bridge-v'+v+'.mjs');
 const m={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V'+v,mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:'b'.repeat(64),routes:{guest:[],private:[],operations:['read_my_city_commercial_enrollments','read_my_city_commercial_actor_activations'],auth:['session','signin','logout'],payment:[]},offerArtifacts:{}},routeManifestJson=JSON.stringify(m),config={enabled:true,rpcMode:'same_origin_village_city_v'+v,mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson,routeManifestSha256:createHash('sha256').update(routeManifestJson).digest('hex')};
 let active=actor,reads=0,rpc=0,concurrent=0,peak=0,hold=null,entered;const pause=ms=>new Promise(r=>setTimeout(r,ms));
 const f=async(url,o)=>{let body,status=200;if(url.endsWith('/auth/session')){const captured=active;reads++;concurrent++;peak=Math.max(peak,concurrent);try{if(hold){const wait=hold;hold=null;entered?.();await wait;}else await pause(2);if(!captured){status=401;body={error:'authentication_required'};}else body={userId:captured,expiresAtMs:Date.now()+60000};}finally{concurrent--;}}
 else if(url.endsWith('/auth/logout')){active=null;body={signedOut:true};}
 else if(url.endsWith('/auth/signin')){active=other;body={signedIn:true};}
 else {assert.equal(o.headers['X-GramSetu-Expected-Actor'],active);rpc++;body={value:[]};}
 const r=new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});Object.defineProperty(r,'url',{value:url});return r;};
 const b=await createVillageCityBrowserBridge({config,origin,fetchImpl:f});assert.equal(await b.getAudience(),'protected');const t=await b.captureAction(actor);let prior=reads;
 await Promise.all([b.callRpc('read_my_city_commercial_enrollments',{},t),b.callRpc('read_my_city_commercial_actor_activations',{},t)]);assert.equal(reads-prior,4);assert.equal(peak,1);assert.equal(rpc,2);
 let release;hold=new Promise(r=>release=r);const started=new Promise(r=>entered=r);prior=reads;const a=b.captureAction(actor),q=b.captureAction(actor);const settled=Promise.allSettled([a,q]);await started;await b.signOut();release();const res=await settled;assert(res.every(x=>x.status==='rejected'));assert.equal(reads-prior,1,'queued old epoch tried network');assert.equal(rpc,2);
 assert.equal(await b.getAudience(),'protected');await b.signIn('other@example.invalid','fake');assert.equal((await b.getSession()).user.id,other);await assert.rejects(b.callRpc('read_my_city_commercial_enrollments',{},t));assert.equal(rpc,2);
 console.log('PASS V'+v+' concurrent same actor independent pre/post checks serialize; in-flight and queued old epoch denied; old token cannot act on next user.');
}
