/** V5.9 offline private structural source review only.
 * NEVER emits deployable Vercel functions, platform config, credentials, node_modules,
 * live runtime/authority, public static tree or active broker/provider route.
 */
import {readFile,writeFile,mkdir,readdir,realpath,lstat} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const here=dirname(fileURLToPath(import.meta.url)),H=/^[a-f0-9]{64}$/,C=/^[a-f0-9]{40}$/,SAFE=/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/;
const need=x=>{if(!x)throw Error('GS_PRIVATE_STRUCTURAL_STAGE_DENIED')},hash=b=>createHash('sha256').update(b).digest('hex'),plain=x=>x&&Object.getPrototypeOf(x)===Object.prototype,exact=(x,k)=>plain(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y)),pathOk=n=>typeof n==='string'&&SAFE.test(n)&&!n.split('/').some(x=>x==='.'||x==='..');
const INVENTORY='ec3c2f2fdfd17cd03133f7cee223b3ec401acab788e5720a4f4388c103a02436',SOURCE='228657b4e85f687e938498c32c74105810166740',TREE='03afd740decf7abf8d90e31597528a718cf8afbb',PACKAGE_SOURCE='2957b48f39b59270c48c4508480fbe28c83d0875',PACKAGE_TREE='cb71ac3f5a674eeb3b9984620cbbf9b7c98b7624',ARCHIVE='9d288108bdcc2b63ed83155733b39570bd56bd90bbc9ca63e9a16b3b780f91cb',CLOSED_MANIFEST='ed67cbb564efaa857ca5a910deabe36a3f012210547886db29e23e44f0946ee9',ENTRY='18bd42404c4c4779d1d47f74f7e3decd9cc5c3880a4ebafb0594aa4d3f2f40a6';
const AR='scripts/gramsetu-commercial-payment/actor-runtime-review/',BOOT=AR+'review-protected-bootstrap-v60/server-entry.mjs';
const readRegular=async p=>{need(await realpath(p)===p);const s=await lstat(p);need(s.isFile()&&!s.isSymbolicLink()&&s.size<=8*1024*1024);return readFile(p)};
const checksums=raw=>{const x=new Map;for(const l of raw.toString('utf8').trim().split('\n')){const m=/^([a-f0-9]{64})  (.+)$/.exec(l);need(m&&pathOk(m[2])&&!x.has(m[2])&&m[2]!=='SHA256SUMS');x.set(m[2],m[1])}need(x.size>0);return x};
const git=(repo,args)=>execFileSync('git',['-C',repo,...args],{stdio:['ignore','pipe','ignore'],encoding:null,maxBuffer:16*1024*1024});
const openRepo=async(root,sha,tree)=>{const p=await realpath(root);need(C.test(sha)&&C.test(tree)&&git(p,['rev-parse','--verify',sha+'^{commit}']).toString().trim()===sha&&git(p,['rev-parse',sha+'^{tree}']).toString().trim()===tree);return p};
const gitFile=(repo,sha,n)=>{need(pathOk(n));const raw=git(repo,['ls-tree','-z',sha,'--',n]).toString('utf8'),m=/^(100644|100755) blob ([a-f0-9]{40})\t([^\0]+)\0$/.exec(raw);need(m&&m[3]===n);const b=git(repo,['cat-file','blob',m[2]]);need(b.length<=8*1024*1024);return b};
const configArgs=argv=>{const [mode,...xs]=argv;need(mode==='--review-only'&&xs.length===12);const vals={};for(let i=0;i<xs.length;i+=2){const key=xs[i];need(['--application-repo','--package-repo','--closed-dir','--closed-archive','--out','--bootstrap-manifest-sha'].includes(key)&&!Object.hasOwn(vals,key)&&typeof xs[i+1]==='string'&&!xs[i+1].startsWith('--'));vals[key]=xs[i+1]}need(Object.keys(vals).length===6&&H.test(vals['--bootstrap-manifest-sha']));return vals};
async function materialize(args){
 const x=configArgs(args);
 // Independently supplied expected bootstrap source manifest is a byte pin,
 // not an authorization signature or production permission.
 const own=await readRegular(resolve(here,'SHA256SUMS'));need(hash(own)===x['--bootstrap-manifest-sha']);const ownRows=checksums(own);
 need(['server-entry.mjs','stage-private-function.mjs','runtime-inventory.json','REVIEW-IDENTITY.json'].every(n=>ownRows.has(n)));
 const ownNames=await readdir(here);need(ownNames.length===ownRows.size+1&&ownNames.every(n=>n==='SHA256SUMS'||ownRows.has(n)));
 for(const [n,h]of ownRows)need(hash(await readRegular(resolve(here,n)))===h);
 const id=JSON.parse((await readRegular(resolve(here,'REVIEW-IDENTITY.json'))).toString('utf8'));
 need(exact(id,['group','source_sha','source_tree','archive_sha256','closed_manifest_sha256'])&&id.group==='protected-bootstrap'&&id.source_sha===SOURCE&&id.source_tree===TREE&&id.archive_sha256===ARCHIVE&&id.closed_manifest_sha256===CLOSED_MANIFEST);
 const raw=await readRegular(resolve(here,'runtime-inventory.json'));need(hash(raw)===INVENTORY);
 const inv=JSON.parse(raw.toString('utf8'));need(inv.version==='GS_V60_PRIVATE_STRUCTURAL_RUNTIME_INVENTORY_V1'&&inv.source_sha===SOURCE&&inv.source_tree===TREE&&inv.package_source_sha===PACKAGE_SOURCE&&inv.package_source_tree===PACKAGE_TREE&&inv.archive_sha256===ARCHIVE&&inv.closed_manifest_sha256===CLOSED_MANIFEST&&inv.entry_sha256===ENTRY&&inv.deployable===false&&inv.staging_ready===false&&inv.production_ready===false&&inv.independent_admission_verified===false);
 const app=await openRepo(x['--application-repo'],SOURCE,TREE),packages=await openRepo(x['--package-repo'],PACKAGE_SOURCE,PACKAGE_TREE);
 const closed=await realpath(x['--closed-dir']),archive=await realpath(x['--closed-archive']);need(hash(await readRegular(archive))===ARCHIVE);
 const closedBytes=await readRegular(resolve(closed,'review-manifest.json'));need(hash(closedBytes)===CLOSED_MANIFEST);
 const cm=JSON.parse(closedBytes.toString('utf8'));need(cm.version==='GS_RICH_CLOSED_REVIEW_V6_0'&&cm.source_sha===SOURCE&&cm.mode==='DEFAULT_CLOSED_REVIEW'&&['deployable','production_ready','server_runtime_included','external_connections_allowed','private_visual_supplement_included'].every(k=>cm[k]===false)&&Object.keys(cm.source_files).length===152&&Object.keys(cm.files).length===152);
 const names=await readdir(closed);need(names.length===153&&names.every(n=>n==='review-manifest.json'||Object.hasOwn(cm.files,n)));
 const files=new Map,metadata={};
 const add=(n,b,kind)=>{need(pathOk(n)&&!files.has(n)&&Buffer.isBuffer(b)&&b.length<=8*1024*1024);files.set(n,b);metadata[n]={sha256:hash(b),size:b.length,class:kind}};
 for(const [n,h] of Object.entries(cm.files)){need(/^[A-Za-z0-9_.-]+$/.test(n)&&H.test(h));const b=await readRegular(resolve(closed,n));need(hash(b)===h);add('_protected-review/closed/'+n,b,'CLOSED_PRIVATE_ASSET')}
 add('_protected-review/closed/review-manifest.json',closedBytes,'CLOSED_PRIVATE_ASSET');
 const build=files.get('_protected-review/closed/rich-city-build.js').toString('utf8'),lines=build.split('\n').map(l=>l.trim()).filter(l=>l&&!l.startsWith('//'));need(lines.length===41&&new Set(lines).size===41&&lines.every(l=>/^export const RICH_CITY_[A-Z0-9_]+\s*=\s*null;$/.test(l)));
 need(Object.keys(inv.files).length===181);
 for(const [n,v]of Object.entries(inv.files)){need(pathOk(n)&&exact(v,['sha256','size','source','reasons','class'])&&H.test(v.sha256)&&Number.isSafeInteger(v.size)&&v.size>=0&&['application','packages'].includes(v.source)&&['ATTESTATION_ONLY','RUNTIME_IMPORT'].includes(v.class));const b=gitFile(v.source==='application'?app:packages,v.source==='application'?SOURCE:PACKAGE_SOURCE,n);need(b.length===v.size&&hash(b)===v.sha256);add(n,b,v.class)}
 const entry=await readRegular(resolve(here,'server-entry.mjs'));need(hash(entry)===ENTRY);add(BOOT,entry,'RUNTIME_IMPORT');
 for(const n of ['package.json','package-lock.json']){const b=files.get(inv.package_root_lock_source+'/'+n);need(Buffer.isBuffer(b));add(n,b,'LOCKED_DEPENDENCY_METADATA')}
 need([...files.keys()].every(n=>!n.startsWith('node_modules/')&&!n.endsWith('/.vc-config.json')&&!n.endsWith('/vercel.json')&&!n.startsWith('static/')&&!n.includes('/.env')));
 const out=resolve(x['--out']),parent=dirname(out);need(await realpath(parent)===parent&&[app,packages,closed,here].every(p=>out!==p&&!out.startsWith(p+'/')));
 // No output before all inputs are verified. Never produce platform routing or
 // deployable .func tree. Attestation files are private source bytes only.
 await mkdir(out);const privateRoot=resolve(out,'private-review-source');await mkdir(privateRoot);
 for(const [n,b]of [...files.entries()].sort(([a],[b])=>a.localeCompare(b))){const p=resolve(privateRoot,n);await mkdir(dirname(p),{recursive:true});await writeFile(p,b,{flag:'wx',mode:0o600})}
 const manifest={version:'GS_V60_NONDEPLOYABLE_STRUCTURAL_STAGE_V1',source_sha:SOURCE,source_tree:TREE,package_source_sha:PACKAGE_SOURCE,package_source_tree:PACKAGE_TREE,archive_sha256:ARCHIVE,closed_manifest_sha256:CLOSED_MANIFEST,review_inventory_sha256:INVENTORY,bootstrap_source_manifest_sha256:x['--bootstrap-manifest-sha'],source_files:Object.keys(inv.files).length,closed_assets:names.length,files:Object.fromEntries(Object.entries(metadata).sort(([a],[b])=>a.localeCompare(b))),deployable:false,staging_ready:false,production_ready:false,independent_admission_verified:false,dependencies_installed:false,public_static_files:0,platform_config_created:false};
 await writeFile(resolve(out,'NONDEPLOYABLE-STRUCTURAL-REVIEW.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600});
 console.log(JSON.stringify({...Object.fromEntries(Object.entries(manifest).filter(([k])=>k!=='files')),total_private_files:files.size}));
}
try{await materialize(process.argv.slice(2))}catch{console.error('GS_PRIVATE_STRUCTURAL_STAGE_DENIED');process.exitCode=2}
