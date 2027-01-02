import vm from'node:vm';import fs from'node:fs';import assert from'node:assert/strict';import{createHash,generateKeyPairSync,sign,webcrypto}from'node:crypto';
const original=fs.readFileSync(new URL('./rich-city-shell.original.js',import.meta.url),'utf8'),recoverySource=fs.readFileSync(new URL('./rich-pickup-request-recovery.mjs',import.meta.url),'utf8');
const sourceSha='d9045c7ce605ced99d4d4cdd2670ef6b218baa11',origin='https://gs-bind-race.invalid',A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const hash=x=>createHash('sha256').update(x).digest('hex'),canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x!==null&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const tech=generateKeyPairSync('ed25519'),ops=generateKeyPairSync('ed25519'),routes={private:['list_my_city_commercial_orders','list_my_city_commercial_pickup_slots','read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup'],guest:['list_city_commercial_pickup_offers'],auth:['session'],operations:[],payment:[],packet:[],aftercare:[],refundStatus:[]},routeManifestJson=JSON.stringify({version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:hash('test review'),routes,offerArtifacts:{}}),build={enabled:true,mode:'test',rpcMode:'same_origin_village_city_v8',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson,routeManifestSha256:hash(routeManifestJson)},now=Date.now(),approvalPayload={version:'GS_RICH_PICKUP_REQUEST_RECOVERY_UI_V1',mode:'test',origin,sourceSha,routeManifestSha256:build.routeManifestSha256,reviewSha256:hash('local synthetic'),actor:A,route:'/api/gramsetu/recovery/pickup/by-request',issuedAtMs:now-10,expiresAtMs:now+240000,reviewerKeys:{TECH:tech.publicKey.export({format:'jwk'}).x,OPS:ops.publicKey.export({format:'jwk'}).x}},message=Buffer.from('GS-RICH-PICKUP-RECOVERY-UI-v1|'+hash(canonical(approvalPayload))),approval={...approvalPayload,signatures:{TECH:sign(null,message,tech.privateKey).toString('base64url'),OPS:sign(null,message,ops.privateKey).toString('base64url')}};
const defer=()=>{let resolve;return{promise:new Promise(r=>resolve=r),resolve}};
const tick=()=>new Promise(r=>setImmediate(r));
function el(tag='section'){return{tag,children:[],attrs:{},isConnected:true,setAttribute(k,v){this.attrs[k]=v},append(...n){this.children.push(...n)},prepend(...n){this.children.unshift(...n)},replaceChildren(...n){this.children=n},querySelector(){return null},querySelectorAll(){return[]},remove(){this.isConnected=false}}}
async function setup(shellSource=original,{closed=false,unavailable=false,initialAnonymous=false,enableBatch=false}={}){
 let configured=null,bindCount=0,activeActor=initialAnonymous?null:A,gate=null,fetches=0,sessionCount=0;const supplemental=[],mounts=[],events=[],listeners=new Map(),docListeners=new Map(),cfgEvents=[];
 const doc={hidden:false,createElement:tag=>el(tag),addEventListener:(n,f)=>docListeners.set(n,f)};
 const win={addEventListener:(n,f)=>listeners.set(n,f),dispatchEvent:e=>{events.push(e.type);return true},matchMedia:()=>({matches:false,addEventListener(){}})};
 const context=vm.createContext({window:win,document:doc,location:{origin,hash:'#/workspace/customer/orders'},navigator:{onLine:true},URL,URLSearchParams,TextEncoder,TextDecoder,Uint8Array,AbortSignal,atob,btoa,structuredClone,crypto:webcrypto,fetch:async url=>{assert.equal(url,origin+'/api/gramsetu/auth/session');sessionCount++;if(unavailable)throw Error('synthetic session unavailable');if(gate&&--gate.count===0){const h=gate;gate=null;h.entered.resolve();await h.release.promise}const r=new Response(JSON.stringify(activeActor?{userId:activeActor,expiresAtMs:Date.now()+120000}:{error:'authentication_required'}),{status:activeActor?200:401,headers:{'Content-Type':'application/json'}});Object.defineProperty(r,'url',{value:url});return r},Event:class{constructor(type){this.type=type}},console});
 const actualRecovery=new vm.SourceTextModule(recoverySource,{context,identifier:'recovery-original'});await actualRecovery.link(()=>{throw Error('unexpected recovery import')});await actualRecovery.evaluate();
 const cfg=closed?null:vm.runInContext('('+JSON.stringify(build)+')',context),app=closed?null:vm.runInContext('('+JSON.stringify(approval)+')',context);
 const buildKeys=[...new Set([...shellSource.matchAll(/(?:localBuild|reviewedBuild)\.(RICH_CITY_[A-Z0-9_]+)/g)].map(x=>x[1]).concat(['RICH_CITY_BUILD','RICH_CITY_OPS_UI_BUILD','RICH_CITY_CATALOGUE_STOCK_BUILD','RICH_CITY_PACKET_UI_BUILD','RICH_CITY_AFTERCARE_UI_BUILD','RICH_CITY_REFUND_UI_BUILD','RICH_CITY_COLLECTION_UI_BUILD','RICH_CITY_PICKUP_REQUEST_RECOVERY_UI_BUILD']))];
 const modules=new Map();const actualFiles=new Set(['rich-shell-binding-v8.mjs','village-city-browser-bridge-v8.mjs','route-inventory.mjs','route-arg-shapes.mjs','ops-route-arg-shapes-0227.mjs','ops-route-arg-shapes-0212.mjs','aftercare-route-arg-shapes-0223.mjs']);
 const bind=async()=>({enabledRoute:(lane,name)=>routes[lane]?.includes(name)===true,bind:async()=>{const actor=activeActor,sequence=++bindCount,h=gate;gate=null;return{actor,audience:'protected',config:{enabled:true,mode:'test',sequence,actorId:actor,getSession:async()=>{if(h){h.entered.resolve();await h.release.promise}return {user:{id:activeActor}}},callRpc:()=>{throw Error('unexpected RPC')}}}}});
 const stub=(name)=>{
  if(name==='createRichShellBinding')return closed?async()=>{throw Error('default-closed legacy binding')}:bind;
  if(name==='configureCityCommercialBuyer')return v=>{configured=v;cfgEvents.push(v?{sequence:++bindCount,actor:v.pickupRequestRecovery?.actor??null}:null)};
  if(name==='mountCityCommercialBuyer')return (path,host)=>{mounts.push({path,sequence:configured?bindCount:null,configuredActor:null,actor:configured?.pickupRequestRecovery?.actor??null,client:configured?.pickupRequestRecovery??null});return{dispose(){},hide(){},navigate(next){mounts.push({path:next,sequence:configured?bindCount:null,configuredActor:null,actor:configured?.pickupRequestRecovery?.actor??null,client:configured?.pickupRequestRecovery??null})}}};
  if(name==='mountSignedBatchTest')return async({path,actor,isCurrent})=>{assert(isCurrent());supplemental.push({path,actor});return{dispose(){}}};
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
  assert(names.length,spec);const m=new vm.SyntheticModule(names,function(){for(const n of names)this.setExport(n,spec==='./rich-city-build.js'?(n==='RICH_CITY_BUILD'?cfg:n==='RICH_CITY_PICKUP_REQUEST_RECOVERY_UI_BUILD'?app:n==='RICH_CITY_BATCH_TEST_UI_BUILD'&&enableBatch?vm.runInContext('({synthetic:true})',context):null):stub(n))},{context,identifier:spec});modules.set(spec,m);return m;
 };
 const mod=new vm.SourceTextModule(shellSource,{context,identifier:'exact-shell'});await mod.link(importer);await mod.evaluate();const shell=await mod.namespace.createRichCityShell();
 
 return{shell,mounts,supplemental,cfgEvents,events,doc,gate:(count=4)=>{const h={entered:defer(),release:defer(),count};gate=h;return h},switchActor:()=>{activeActor=B},signInA:()=>{activeActor=A},focus:()=>listeners.get('focus')(),hide:()=>{doc.hidden=true;docListeners.get('visibilitychange')()},show:()=>{doc.hidden=false;docListeners.get('visibilitychange')()},storage:()=>listeners.get('storage')({key:'gramsetu-rich-account-session-v1'}),brand:actualRecovery.namespace.isPickupRequestRecoveryClient,fetches:()=>fetches,sessionCount:()=>sessionCount};
}


const v3=fs.readFileSync(new URL('./rich-city-shell.fixed-v3.js',import.meta.url),'utf8'),v4=fs.readFileSync(new URL('./rich-city-shell.fixed-v4.js',import.meta.url),'utf8');
async function supplementary(source){
 const f=await setup(source,{initialAnonymous:true,enableBatch:true}),path='/workspace/customer/cart',host=el();
 assert.equal(f.shell.audience,'protected');assert.equal(f.supplemental.length,0);
 f.signInA();f.focus();f.shell.prepare(path);await f.shell.mount(path,host);
 const first={original:f.mounts.length,supplemental:f.supplemental.slice()};
 f.switchActor();f.storage();const host2=el();host.isConnected=false;f.shell.prepare(path);await f.shell.mount(path,host2);
 const changed={original:f.mounts.length,supplemental:f.supplemental.slice()};
 const h=f.gate(1),host3=el();host2.isConnected=false;f.focus();f.shell.prepare(path);const stale=f.shell.mount(path,host3);await h.entered.promise;host3.isConnected=false;f.shell.prepare('/workspace/customer/orders');const host4=el();const latest=f.shell.mount('/workspace/customer/orders',host4);h.release.resolve();await Promise.all([stale,latest]);
 return {first,changed,afterRoute:f.supplemental.slice(),fetches:f.fetches(),sessionCount:f.sessionCount()}
}
const old=await supplementary(v3),fix=await supplementary(v4);
assert.equal(old.first.original,1);assert.equal(old.first.supplemental.length,0);assert.equal(old.changed.original,2);assert.equal(old.changed.supplemental.length,0);
assert.deepEqual(fix.first.supplemental,[{path:'/workspace/customer/cart',actor:A}]);assert.deepEqual(fix.changed.supplemental,[{path:'/workspace/customer/cart',actor:A},{path:'/workspace/customer/cart',actor:B}]);assert.deepEqual(fix.afterRoute,[{path:'/workspace/customer/cart',actor:A},{path:'/workspace/customer/cart',actor:B},{path:'/workspace/customer/orders',actor:B}]);assert.equal(fix.fetches+old.fetches,0);
console.log('V3 ORIGINAL ROUTE RENDERS BUT SUPPLEMENT LOST',JSON.stringify(old));console.log('V4 EXACT BOUND CONTEXT SUPPLEMENT',JSON.stringify(fix));console.log('PASS actual V8 bridge/binder, synthetic auth/mount boundary, no real RPC');
