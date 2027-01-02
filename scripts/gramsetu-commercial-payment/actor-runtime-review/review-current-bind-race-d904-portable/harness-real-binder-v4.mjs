import vm from'node:vm';import fs from'node:fs';import assert from'node:assert/strict';import{createHash,generateKeyPairSync,sign,webcrypto}from'node:crypto';
const original=fs.readFileSync(new URL('./rich-city-shell.original.js',import.meta.url),'utf8'),recoverySource=fs.readFileSync(new URL('./rich-pickup-request-recovery.mjs',import.meta.url),'utf8');
const sourceSha='d9045c7ce605ced99d4d4cdd2670ef6b218baa11',origin='https://gs-bind-race.invalid',A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const hash=x=>createHash('sha256').update(x).digest('hex'),canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x!==null&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const tech=generateKeyPairSync('ed25519'),ops=generateKeyPairSync('ed25519'),routes={private:['list_my_city_commercial_orders','list_my_city_commercial_pickup_slots','read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup'],guest:['list_city_commercial_pickup_offers'],auth:['session'],operations:[],payment:[],packet:[],aftercare:[],refundStatus:[]},routeManifestJson=JSON.stringify({version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:hash('test review'),routes,offerArtifacts:{}}),build={enabled:true,mode:'test',rpcMode:'same_origin_village_city_v8',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson,routeManifestSha256:hash(routeManifestJson)},now=Date.now(),approvalPayload={version:'GS_RICH_PICKUP_REQUEST_RECOVERY_UI_V1',mode:'test',origin,sourceSha,routeManifestSha256:build.routeManifestSha256,reviewSha256:hash('local synthetic'),actor:A,route:'/api/gramsetu/recovery/pickup/by-request',issuedAtMs:now-10,expiresAtMs:now+240000,reviewerKeys:{TECH:tech.publicKey.export({format:'jwk'}).x,OPS:ops.publicKey.export({format:'jwk'}).x}},message=Buffer.from('GS-RICH-PICKUP-RECOVERY-UI-v1|'+hash(canonical(approvalPayload))),approval={...approvalPayload,signatures:{TECH:sign(null,message,tech.privateKey).toString('base64url'),OPS:sign(null,message,ops.privateKey).toString('base64url')}};
const defer=()=>{let resolve;return{promise:new Promise(r=>resolve=r),resolve}};
const tick=()=>new Promise(r=>setImmediate(r));
function el(tag='section'){return{tag,children:[],attrs:{},isConnected:true,setAttribute(k,v){this.attrs[k]=v},append(...n){this.children.push(...n)},prepend(...n){this.children.unshift(...n)},replaceChildren(...n){this.children=n},querySelector(){return null},querySelectorAll(){return[]}}}
async function setup(shellSource=original,{closed=false,unavailable=false}={}){
 let configured=null,bindCount=0,activeActor=A,gate=null,fetches=0,sessionCount=0;const mounts=[],events=[],listeners=new Map(),docListeners=new Map(),cfgEvents=[];
 const doc={hidden:false,createElement:tag=>el(tag),addEventListener:(n,f)=>docListeners.set(n,f)};
 const win={addEventListener:(n,f)=>listeners.set(n,f),dispatchEvent:e=>{events.push(e.type);return true},matchMedia:()=>({matches:false,addEventListener(){}})};
 const context=vm.createContext({window:win,document:doc,location:{origin,hash:'#/workspace/customer/orders'},navigator:{onLine:true},URL,URLSearchParams,TextEncoder,TextDecoder,Uint8Array,AbortSignal,atob,btoa,structuredClone,crypto:webcrypto,fetch:async url=>{assert.equal(url,origin+'/api/gramsetu/auth/session');sessionCount++;if(unavailable)throw Error('synthetic session unavailable');if(gate&&--gate.count===0){const h=gate;gate=null;h.entered.resolve();await h.release.promise}const r=new Response(JSON.stringify({userId:activeActor,expiresAtMs:Date.now()+120000}),{headers:{'Content-Type':'application/json'}});Object.defineProperty(r,'url',{value:url});return r},Event:class{constructor(type){this.type=type}},console});
 const actualRecovery=new vm.SourceTextModule(recoverySource,{context,identifier:'recovery-original'});await actualRecovery.link(()=>{throw Error('unexpected recovery import')});await actualRecovery.evaluate();
 const cfg=closed?null:vm.runInContext('('+JSON.stringify(build)+')',context),app=closed?null:vm.runInContext('('+JSON.stringify(approval)+')',context);
 const buildKeys=[...new Set([...shellSource.matchAll(/(?:localBuild|reviewedBuild)\.(RICH_CITY_[A-Z0-9_]+)/g)].map(x=>x[1]).concat(['RICH_CITY_BUILD','RICH_CITY_OPS_UI_BUILD','RICH_CITY_CATALOGUE_STOCK_BUILD','RICH_CITY_PACKET_UI_BUILD','RICH_CITY_AFTERCARE_UI_BUILD','RICH_CITY_REFUND_UI_BUILD','RICH_CITY_COLLECTION_UI_BUILD','RICH_CITY_PICKUP_REQUEST_RECOVERY_UI_BUILD']))];
 const modules=new Map();const actualFiles=new Set(['rich-shell-binding-v8.mjs','village-city-browser-bridge-v8.mjs','route-inventory.mjs','route-arg-shapes.mjs','ops-route-arg-shapes-0227.mjs','ops-route-arg-shapes-0212.mjs','aftercare-route-arg-shapes-0223.mjs']);
 const bind=async()=>({enabledRoute:(lane,name)=>routes[lane]?.includes(name)===true,bind:async()=>{const actor=activeActor,sequence=++bindCount,h=gate;gate=null;return{actor,audience:'protected',config:{enabled:true,mode:'test',sequence,actorId:actor,getSession:async()=>{if(h){h.entered.resolve();await h.release.promise}return {user:{id:activeActor}}},callRpc:()=>{throw Error('unexpected RPC')}}}}});
 const stub=(name)=>{
  if(name==='createRichShellBinding')return closed?async()=>{throw Error('default-closed legacy binding')}:bind;
  if(name==='configureCityCommercialBuyer')return v=>{configured=v;cfgEvents.push(v?{sequence:++bindCount,actor:v.pickupRequestRecovery?.actor??null}:null)};
  if(name==='mountCityCommercialBuyer')return (path,host)=>{mounts.push({path,sequence:configured?bindCount:null,configuredActor:null,actor:configured?.pickupRequestRecovery?.actor??null,client:configured?.pickupRequestRecovery??null});return{dispose(){},hide(){},navigate(next){mounts.push({path:next,sequence:configured?bindCount:null,configuredActor:null,actor:configured?.pickupRequestRecovery?.actor??null,client:configured?.pickupRequestRecovery??null})}}};
  if(name==='DASHBOARD_ROUTES')return [];
  if(name==='scopes')return {};
  if(name==='COLLECTION_PAGE_RPC')return 'list_collection';
  if(name.startsWith('configure'))return()=>{};
  return()=>false;
 };
 const importer=async spec=>{
  if(spec==='./rich-pickup-request-recovery.mjs')return actualRecovery;
  if(modules.has(spec))return modules.get(spec);
  if(actualFiles.has(spec.slice(2))){const m=new vm.SourceTextModule(fs.readFileSync(new URL(spec,import.meta.url),'utf8'),{context,identifier:spec});modules.set(spec,m);return m}
  let names;
  if(spec==='./rich-city-build.js')names=buildKeys;
  else {const matches=[...shellSource.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]/g)].filter(x=>x[2]===spec);names=[...new Set(matches.flatMap(x=>x[1].split(',').map(y=>y.trim().split(/\s+as\s+/)[0])))];}
  assert(names.length,spec);const m=new vm.SyntheticModule(names,function(){for(const n of names)this.setExport(n,spec==='./rich-city-build.js'?(n==='RICH_CITY_BUILD'?cfg:n==='RICH_CITY_PICKUP_REQUEST_RECOVERY_UI_BUILD'?app:null):stub(n))},{context,identifier:spec});modules.set(spec,m);return m;
 };
 const mod=new vm.SourceTextModule(shellSource,{context,identifier:'exact-shell'});await mod.link(importer);await mod.evaluate();const shell=await mod.namespace.createRichCityShell();
 
 return{shell,mounts,cfgEvents,events,doc,gate:(count=4)=>{const h={entered:defer(),release:defer(),count};gate=h;return h},switchActor:()=>{activeActor=B},focus:()=>listeners.get('focus')(),hide:()=>{doc.hidden=true;docListeners.get('visibilitychange')()},show:()=>{doc.hidden=false;docListeners.get('visibilitychange')()},storage:()=>listeners.get('storage')({key:'gramsetu-rich-account-session-v1'}),brand:actualRecovery.namespace.isPickupRequestRecoveryClient,fetches:()=>fetches,sessionCount:()=>sessionCount};
}

const fixed=fs.readFileSync(new URL('./rich-city-shell.fixed-v4.js',import.meta.url),'utf8');
async function run(source){
 const f=await setup(source);const cold=f.cfgEvents.slice();const path='/workspace/customer/orders',host=el();f.shell.prepare(path);await f.shell.mount(path,host);const initial=f.mounts.slice();assert.equal(initial.length,1);assert.equal(initial[0].actor,A);assert.equal(f.brand(initial[0].client),true);
 f.focus();const h=f.gate(),h1=el();f.shell.prepare(path);const first=f.shell.mount(path,h1);await h.entered.promise;
 h1.isConnected=false;f.switchActor();f.storage();const h2=el();f.shell.prepare(path);const second=f.shell.mount(path,h2);await tick();h.release.resolve();await Promise.all([first,second]);
 const after=f.mounts.slice(1).map(x=>({path:x.path,sequence:x.sequence,actor:x.actor,branded:f.brand(x.client)}));
 assert.equal(f.fetches(),0);assert.equal(after.length,1);assert.equal(after[0].actor,null);assert.equal(after[0].branded,false);assert.ok(cold.at(-1)?.actor===A);
 return{cold,initial:initial.map(x=>({sequence:x.sequence,actor:x.actor,branded:f.brand(x.client)})),after,configs:f.cfgEvents,sessionCount:f.sessionCount()};
}
console.log('REAL BINDER FIXED',JSON.stringify(await run(fixed)));
for(const options of [{closed:true},{unavailable:true}]){
 const f=await setup(fixed,options),path='/workspace/customer/orders',host=el();f.shell.prepare(path);await f.shell.mount(path,host);
 assert.equal(f.mounts.length,0);assert.equal(f.fetches(),0);assert.equal(f.shell.audience,'unavailable');
 assert.equal(f.sessionCount(),options.closed?0:1);console.log('REAL BINDER DEFAULT/UNAVAILABLE CLOSED',JSON.stringify({options,sessionCount:f.sessionCount(),mounts:f.mounts.length}))
}

