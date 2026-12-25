import vm from'node:vm';import fs from'node:fs';import assert from'node:assert/strict';import{createHash,generateKeyPairSync,sign,webcrypto}from'node:crypto';
const original=fs.readFileSync(new URL('./rich-city-shell.original.js',import.meta.url),'utf8'),recoverySource=fs.readFileSync(new URL('./rich-pickup-request-recovery.mjs',import.meta.url),'utf8');
const sourceSha='d9045c7ce605ced99d4d4cdd2670ef6b218baa11',origin='https://gs-bind-race.invalid',A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const hash=x=>createHash('sha256').update(x).digest('hex'),canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x!==null&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const tech=generateKeyPairSync('ed25519'),ops=generateKeyPairSync('ed25519'),routes={private:['list_my_city_commercial_orders','list_my_city_commercial_pickup_slots','read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup'],guest:['list_city_commercial_pickup_offers'],auth:['session']},routeManifestJson=JSON.stringify({version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',routes}),build={enabled:true,mode:'test',rpcMode:'same_origin_village_city_v8',origin,sourceSha,routeManifestJson,routeManifestSha256:hash(routeManifestJson)},now=Date.now(),approvalPayload={version:'GS_RICH_PICKUP_REQUEST_RECOVERY_UI_V1',mode:'test',origin,sourceSha,routeManifestSha256:build.routeManifestSha256,reviewSha256:hash('local synthetic'),actor:A,route:'/api/gramsetu/recovery/pickup/by-request',issuedAtMs:now-10,expiresAtMs:now+240000,reviewerKeys:{TECH:tech.publicKey.export({format:'jwk'}).x,OPS:ops.publicKey.export({format:'jwk'}).x}},message=Buffer.from('GS-RICH-PICKUP-RECOVERY-UI-v1|'+hash(canonical(approvalPayload))),approval={...approvalPayload,signatures:{TECH:sign(null,message,tech.privateKey).toString('base64url'),OPS:sign(null,message,ops.privateKey).toString('base64url')}};
const defer=()=>{let resolve;return{promise:new Promise(r=>resolve=r),resolve}};
const tick=()=>new Promise(r=>setImmediate(r));
function el(tag='section'){return{tag,children:[],attrs:{},isConnected:true,setAttribute(k,v){this.attrs[k]=v},append(...n){this.children.push(...n)},prepend(...n){this.children.unshift(...n)},replaceChildren(...n){this.children=n},querySelector(){return null},querySelectorAll(){return[]}}}
async function setup(shellSource=original){
 let configured=null,bindCount=0,activeActor=A,gate=null,fetches=0;const mounts=[],events=[],listeners=new Map(),docListeners=new Map(),cfgEvents=[];
 const doc={hidden:false,createElement:tag=>el(tag),addEventListener:(n,f)=>docListeners.set(n,f)};
 const win={addEventListener:(n,f)=>listeners.set(n,f),dispatchEvent:e=>{events.push(e.type);return true},matchMedia:()=>({matches:false,addEventListener(){}})};
 const context=vm.createContext({window:win,document:doc,location:{origin,hash:'#/workspace/customer/orders'},navigator:{onLine:true},URLSearchParams,TextEncoder,TextDecoder,Uint8Array,AbortSignal,atob,btoa,structuredClone,crypto:webcrypto,fetch:async()=>{fetches++;throw Error('unexpected fetch')},Event:class{constructor(type){this.type=type}},console});
 const actualRecovery=new vm.SourceTextModule(recoverySource,{context,identifier:'recovery-original'});await actualRecovery.link(()=>{throw Error('unexpected recovery import')});await actualRecovery.evaluate();
 const cfg=vm.runInContext('('+JSON.stringify(build)+')',context),app=vm.runInContext('('+JSON.stringify(approval)+')',context);
 const buildKeys=[...new Set([...shellSource.matchAll(/(?:localBuild|reviewedBuild)\.(RICH_CITY_[A-Z0-9_]+)/g)].map(x=>x[1]).concat(['RICH_CITY_BUILD','RICH_CITY_OPS_UI_BUILD','RICH_CITY_CATALOGUE_STOCK_BUILD','RICH_CITY_PACKET_UI_BUILD','RICH_CITY_AFTERCARE_UI_BUILD','RICH_CITY_REFUND_UI_BUILD','RICH_CITY_COLLECTION_UI_BUILD','RICH_CITY_PICKUP_REQUEST_RECOVERY_UI_BUILD']))];
 const modules=new Map();
 const bind=async()=>({enabledRoute:(lane,name)=>routes[lane]?.includes(name)===true,bind:async()=>{const actor=activeActor,sequence=++bindCount,h=gate;gate=null;return{actor,audience:'protected',config:{enabled:true,mode:'test',sequence,actorId:actor,getSession:async()=>{if(h){h.entered.resolve();await h.release.promise}return {user:{id:activeActor}}},callRpc:()=>{throw Error('unexpected RPC')}}}}});
 const stub=(name)=>{
  if(name==='createRichShellBinding')return bind;
  if(name==='configureCityCommercialBuyer')return v=>{configured=v;cfgEvents.push(v?{sequence:v.sequence,configuredActor:v.actorId,actor:v.pickupRequestRecovery?.actor??null}:null)};
  if(name==='mountCityCommercialBuyer')return (path,host)=>{mounts.push({path,sequence:configured?.sequence??null,configuredActor:configured?.actorId??null,actor:configured?.pickupRequestRecovery?.actor??null,client:configured?.pickupRequestRecovery??null});return{dispose(){},hide(){},navigate(next){mounts.push({path:next,sequence:configured?.sequence??null,configuredActor:configured?.actorId??null,actor:configured?.pickupRequestRecovery?.actor??null,client:configured?.pickupRequestRecovery??null})}}};
  if(name==='DASHBOARD_ROUTES')return [];
  if(name==='scopes')return {};
  if(name==='COLLECTION_PAGE_RPC')return 'list_collection';
  if(name.startsWith('configure'))return()=>{};
  return()=>false;
 };
 const importer=async spec=>{
  if(spec==='./rich-pickup-request-recovery.mjs')return actualRecovery;
  if(modules.has(spec))return modules.get(spec);
  let names;
  if(spec==='./rich-city-build.js')names=buildKeys;
  else {const matches=[...shellSource.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]/g)].filter(x=>x[2]===spec);names=[...new Set(matches.flatMap(x=>x[1].split(',').map(y=>y.trim().split(/\s+as\s+/)[0])))];}
  assert(names.length,spec);const m=new vm.SyntheticModule(names,function(){for(const n of names)this.setExport(n,spec==='./rich-city-build.js'?(n==='RICH_CITY_BUILD'?cfg:n==='RICH_CITY_PICKUP_REQUEST_RECOVERY_UI_BUILD'?app:null):stub(n))},{context,identifier:spec});modules.set(spec,m);return m;
 };
 const mod=new vm.SourceTextModule(shellSource,{context,identifier:'exact-shell'});await mod.link(importer);await mod.evaluate();const shell=await mod.namespace.createRichCityShell();
 assert.equal(cfgEvents.at(-1).actor,A,'actual dual signed first client constructed');
 return{shell,mounts,cfgEvents,events,doc,gate:()=>{const h={entered:defer(),release:defer()};gate=h;return h},switchActor:()=>{activeActor=B},focus:()=>listeners.get('focus')(),hide:()=>{doc.hidden=true;docListeners.get('visibilitychange')()},show:()=>{doc.hidden=false;docListeners.get('visibilitychange')()},storage:()=>listeners.get('storage')({key:'gramsetu-rich-account-session-v1'}),brand:actualRecovery.namespace.isPickupRequestRecoveryClient,fetches:()=>fetches};
}
async function overlap(source){
 const f=await setup(source);f.shell.resetIdentity();const h=f.gate(),p1='/workspace/customer/orders',p2='/workspace/customer/cart',host1=el(),host2=el();f.shell.prepare(p1);const one=f.shell.mount(p1,host1);await h.entered.promise;host1.isConnected=false;f.shell.prepare(p2);let done=false;const two=f.shell.mount(p2,host2).then(()=>done=true);await tick();const before={settled:done,mounts:f.mounts.length,sequence:f.mounts.at(-1)?.sequence??null};h.release.resolve();await Promise.all([one,two]);return{before,after:f.mounts.map(x=>({path:x.path,sequence:x.sequence,configuredActor:x.configuredActor,actor:x.actor,branded:f.brand(x.client)})),fetches:f.fetches()};
}
async function invalidate(source,kind){
 const f=await setup(source);f.focus();const h=f.gate(),p='/workspace/customer/orders',host1=el(),host2=el();f.shell.prepare(p);const one=f.shell.mount(p,host1);await h.entered.promise;
 host1.isConnected=false;if(kind==='actor'){f.switchActor();f.storage()}else{f.hide();f.show()}
 f.shell.prepare(p);let done=false;const two=f.shell.mount(p,host2).then(()=>done=true);await tick();const before={settled:done,mounts:f.mounts.length,sequence:f.mounts.at(-1)?.sequence??null};h.release.resolve();await Promise.all([one,two]);return{before,after:f.mounts.map(x=>({path:x.path,sequence:x.sequence,configuredActor:x.configuredActor,actor:x.actor,branded:f.brand(x.client)})),configs:f.cfgEvents,fetches:f.fetches()};
}
const fixed=fs.readFileSync(new URL('./rich-city-shell.fixed-v4.js',import.meta.url),'utf8');
const bad=await overlap(original),good=await overlap(fixed);
assert.deepEqual(bad.before,{settled:true,mounts:1,sequence:1});assert.equal(bad.after.length,1);assert.equal(bad.after[0].sequence,1);assert.equal(bad.after[0].branded,true);
assert.deepEqual(good.before,{settled:false,mounts:0,sequence:null});assert.equal(good.after.length,1);assert.equal(good.after[0].sequence,2);assert.equal(good.after[0].branded,true);
const actor=await invalidate(fixed,'actor'),visible=await invalidate(fixed,'visibility');
assert.deepEqual(actor.before,{settled:false,mounts:0,sequence:null});assert.equal(actor.after.length,1);assert.equal(actor.after[0].sequence,3);assert.equal(actor.after[0].configuredActor,B);assert.equal(actor.after[0].actor,null);assert.equal(actor.after[0].branded,false);assert.equal(actor.configs.at(-1).sequence,3);
assert.deepEqual(visible.before,{settled:false,mounts:0,sequence:null});assert.equal(visible.after.length,1);assert.equal(visible.after[0].sequence,3);assert.equal(visible.after[0].configuredActor,A);assert.equal(visible.after[0].actor,A);assert.equal(visible.after[0].branded,true);assert.equal(visible.configs.at(-1).sequence,3);
assert.equal(bad.fetches+good.fetches+actor.fetches+visible.fetches,0);
console.log('BASELINE PARTIAL BIND REPRODUCED',JSON.stringify(bad));console.log('FIXED OVERLAP SHARES PENDING',JSON.stringify(good));console.log('FIXED ACTOR SWITCH',JSON.stringify(actor));console.log('FIXED HIDE/SHOW',JSON.stringify(visible));console.log('PASS exact shell + real signed recovery factory; synthetic DOM/bind; zero RPC/fetch');

