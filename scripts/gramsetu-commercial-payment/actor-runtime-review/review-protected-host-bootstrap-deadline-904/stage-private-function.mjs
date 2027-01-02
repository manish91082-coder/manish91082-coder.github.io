/** Stage a closed private server function tree locally. Never deploys or reads secrets. */
import{readFile,mkdir,writeFile,realpath,readdir,copyFile,stat}from'node:fs/promises';import{resolve,dirname}from'node:path';import{fileURLToPath}from'node:url';import{createHash}from'node:crypto';
const here=dirname(fileURLToPath(import.meta.url)),need=x=>{if(!x)throw Error('GS_STAGE_DENIED')},hash=b=>createHash('sha256').update(b).digest('hex'),SOURCE='904507184a9e7e62ed56741269e3828c036eaabf',INVENTORY='d799c7e11275fa35ab1f97b4ed528bf12c8148eaa2defca6b736487d1d647d08',CLOSED='e827a0bc9efccdca245c07bcf05cc3433f987f3b9fb1b0452d11cf13b10d4f17';
const [sourceArg,closedArg,outArg]=process.argv.slice(2);need(sourceArg&&closedArg&&outArg&&process.argv.length===5);
const source=await realpath(sourceArg),closed=await realpath(closedArg),out=resolve(outArg);need(!out.startsWith(source+'/')&&out!==source);await mkdir(out);
const functionRoot=resolve(out,'functions/gramsetu-gateway.func');await mkdir(functionRoot,{recursive:true});
const inventory=await readFile(resolve(here,'bundle-source.inventory'));need(hash(inventory)===INVENTORY);
const names=new Set();
const copy=async(root,name,target,sha)=>{need(/^[a-zA-Z0-9_/.-]+$/.test(name)&&!name.startsWith('/')&&!name.split('/').includes('..'));const p=resolve(root,name);need(await realpath(p)===p);const bytes=await readFile(p);need(bytes.length<=8*1024*1024&&hash(bytes)===sha);await mkdir(dirname(target),{recursive:true});await writeFile(target,bytes,{flag:'wx'})};
for(const line of inventory.toString().trim().split('\n')){const m=/^([a-f0-9]{64})  ([a-zA-Z0-9_/.-]+)$/.exec(line);need(m&&!names.has(m[2]));names.add(m[2]);await copy(source,m[2],resolve(functionRoot,m[2]),m[1])}
const closedBytes=await readFile(resolve(closed,'review-manifest.json'));need(hash(closedBytes)===CLOSED);const m=JSON.parse(closedBytes);need(m.source_sha===SOURCE&&m.production_ready===false&&m.deployable===false&&m.external_connections_allowed===false);
const croot=resolve(functionRoot,'_protected-review/closed');await mkdir(croot,{recursive:true});await copy(closed,'review-manifest.json',resolve(croot,'review-manifest.json'),CLOSED);for(const[n,h]of Object.entries(m.files)){need(/^[a-zA-Z0-9_.-]+$/.test(n));await copy(closed,n,resolve(croot,n),h)}
const ar='scripts/gramsetu-commercial-payment/actor-runtime-review/',dest=resolve(functionRoot,ar+'review-protected-host-bootstrap-904');await mkdir(dest,{recursive:true});
await copyFile(resolve(here,'server-entry.mjs'),resolve(dest,'server-entry.mjs'));
for(const n of ['package.json','package-lock.json'])await copyFile(resolve(functionRoot,ar+'review-payment-pg-904',n),resolve(functionRoot,n));
await writeFile(resolve(functionRoot,'.vc-config.json'),JSON.stringify({runtime:'nodejs22.x',handler:ar+'review-protected-host-bootstrap-904/server-entry.mjs',launcherType:'Nodejs',shouldAddHelpers:false,maxDuration:30},null,2)+'\n',{flag:'wx'});
// Narrow documented Build Output API route candidates; verify actual original
// path delivery on the isolated protected preview before signing any active packet.
// If Vercel rewrites req.url to gateway destination, entry fails closed.
const get=['/gramsetu/marketplace/',...Object.keys(m.files).map(n=>'/gramsetu/marketplace/'+n)];
const escaped=x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const routes=[{src:'^(?:'+get.map(escaped).join('|')+')$',methods:['GET'],dest:'/gramsetu-gateway'},
{src:'^/api/gramsetu/(?:auth/(?:session|signin|logout)|payment/(?:session|checkout|status)|rpc/private/[a-z_]{1,100}|aftercare/private/[a-z_]{1,100}|ops/(?:private/[a-z_]{1,100}|artifacts/text/[a-f0-9]{64}))$',methods:['POST'],dest:'/gramsetu-gateway'},{src:'^/.*$',status:404}];
await writeFile(resolve(out,'config.json'),JSON.stringify({version:3,routes},null,2)+'\n',{flag:'wx'});
// Deliberately no static directory, environment secrets, public source upload,
// live route or deployment step. Locked npm dependencies installed separately.
const files=await readdir(out);need(files.length===2&&files.includes('functions')&&files.includes('config.json'));
console.log(JSON.stringify({sourceSha:SOURCE,sourceFiles:names.size,closedFiles:Object.keys(m.files).length+1,privateFunction:true,publicStaticFiles:0,productionReady:false,dependenciesInstalled:false}));
