#!/usr/bin/env node
// Create a source-files-only protected City Operational QA deployment packet.
// Never invokes Vercel or network. Requires an exact clean checked-out Git SHA.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {gzipSync} from "node:zlib";
import {mkdir,readFile,readdir,rm,writeFile} from "node:fs/promises";
import {join,resolve} from "node:path";
const [checkout,output,sourceSha,mode="protected-qa",...extra]=process.argv.slice(2);
assert(["protected-qa","public-candidate"].includes(mode)&&extra.length===0,"Expected protected-qa or public-candidate mode");
const publicCandidate=mode==="public-candidate";
assert(checkout&&output&&/^[a-f0-9]{40}$/.test(sourceSha??""),"Usage: node prepare... <clean git checkout> <new output dir> <full SHA>");
const root=resolve(checkout),out=resolve(output);
const git=(...args)=>execFileSync("git",args,{cwd:root,encoding:"utf8"}).trim();
assert.equal(git("rev-parse","HEAD"),sourceSha);
assert.equal(git("status","--porcelain=v1","--untracked-files=no"),"");
const project="prj_ZVmZKHnX6QPj1g39qA25X4LuExZ9";
const placeholder="https://gramsetu-marketplace-preview-000000000-manish91082-1603.vercel.app";
const endpoint="ep-odd-darkness-bihiu2ot",region="c-5.ap-southeast-1.aws.neon.tech",db="gramsetu_stock_test_72fa50c13be8";
const authUrl=`https://${endpoint}.neonauth.${region}/${db}/auth`,dataApiUrl=`https://${endpoint}.apirest.${region}/${db}/rest/v1`;
const metadata={sourceSha,origin:placeholder,enrolment:"managed",...(publicCandidate?{operationalPublicCandidate:true}:{operationalMvp:true}),sdkVersion:"0.10.3",sdkSource:"same-origin"};
const packageDir=join(root,".gramsetu-city-tester");
await mkdir(out,{recursive:false});
const allow=[
 "app.js","backend.js","catalogue-v0.5.json","city-checkout.js","city-inbound-fixture.js","city-mvp-transport.js","city-orders.js","city-pickup-work.js",
 "city-sample-images/clay-decor.webp","city-sample-images/village-tote.webp","city-sample-images/woven-pack.webp","city-tester-build.json",
 "city-variant-evidence-fixture.js","city-variant-fixture.js","city-payment-statement.js","city-pos-review.js","experience.css","experience.js","icon.svg","index.html",
 "listing-queue-fixture.js","local-hindi-speech.js","manifest.webmanifest","mp-administrative-master-v1.json","p0-city-catalogue.js",
 "p0-intake-queue.js","p0-pickup-transport.js","p0-role-intake.js","p0-test-documents.js","pickup-window-review.js","registrations.js","styles.css",
 "neon-browser-sdk-0.10.3.mjs","neon-browser-sdk-NOTICES.txt"
].filter(name=>!publicCandidate||!["city-inbound-fixture.js","city-mvp-transport.js","city-payment-statement.js","city-pos-review.js","city-variant-evidence-fixture.js","city-variant-fixture.js","listing-queue-fixture.js","p0-intake-queue.js"].includes(name)).map(name=>"gramsetu/marketplace/"+name).sort();
const hash=(b,algorithm="sha256")=>createHash(algorithm).update(b).digest("hex");
async function files(dir,prefix=""){
 const list=[];
 for(const e of await readdir(dir,{withFileTypes:true})){
  const name=prefix+e.name;
  if(e.isDirectory())list.push(...await files(join(dir,e.name),name+"/"));
  else{assert(e.isFile(),"Source packet must contain regular files only");list.push(name);}
 }
 return list.sort();
}
// Preserve packager fail-closed behavior if an old output already exists;
// caller should use a fresh checkout/output or explicitly remove its own stale verified package.
execFileSync(process.execPath,["scripts/package-gramsetu-city-tester.mjs"],{cwd:root,stdio:"inherit",env:{
 PATH:process.env.PATH,HOME:process.env.HOME,LANG:process.env.LANG||"C.UTF-8",
 VERCEL:"1",VERCEL_ENV:"preview",VERCEL_PROJECT_ID:project,VERCEL_URL:new URL(placeholder).hostname,
 VERCEL_GIT_COMMIT_REF:"gramsetu-city-operational-mvp-20261223",VERCEL_GIT_COMMIT_SHA:sourceSha,
 ...(publicCandidate?{GRAMSETU_CITY_OPERATIONAL_PUBLIC_CANDIDATE:"true",GRAMSETU_CITY_OPERATIONAL_PUBLIC_CANDIDATE_SHA:sourceSha}:{GRAMSETU_CITY_OPERATIONAL_MVP:"true",GRAMSETU_CITY_OPERATIONAL_MVP_SHA:sourceSha})
}});
assert.deepEqual(await files(packageDir),allow);
const market=join(packageDir,"gramsetu/marketplace");
assert.deepEqual(JSON.parse(await readFile(join(market,"city-tester-build.json"),"utf8")),metadata);
const backend=await readFile(join(market,"backend.js"),"utf8");
assert(backend.includes(`const HOSTED_P0_CONFIG = ${JSON.stringify({authUrl,dataApiUrl})};`));
assert(backend.includes("const HOSTED_GAON_CONFIG = null;")&&backend.includes("const AUTH_URL = null;")&&backend.includes("const DATA_API_URL = null;"));
assert.doesNotMatch(backend,/ep-fragrant-pond|ep-orange-bonus|ep-plain-forest/);
assert.equal(backend.split(placeholder).length-1,2);
assert(backend.includes('const SDK_URL = "./neon-browser-sdk-0.10.3.mjs";'));
assert.equal(hash(await readFile(join(market,"neon-browser-sdk-0.10.3.mjs"))),"ad1e4fcf83c310b981c0125292b0dd15b0fa2b5014fcf20ceec3df06f5141034");
assert.equal(hash(await readFile(join(market,"neon-browser-sdk-NOTICES.txt"))),"668f474ae661d6474a4b127b72f255e7aba43fa5d19984c1e373bccd4a17da3c");
assert.doesNotMatch(await readFile(join(market,"index.html"),"utf8"),/https:\/\/esm\.sh/);
if(publicCandidate){
 assert.match(backend,/const cityOperationalRpc = new Set\(\);/);
 assert.doesNotMatch(backend,/list_franchise_p0_intake_queue|inspect_city_p0_test_inventory|publish_city_p0_test_variant|list_city_pos_test_reconciliation_work|confirm_city_pos_test_reconciliation|list_city_p0_test_distributor_queue|admit_city_p0_test_distributor/);
}else{
 const transport=await readFile(join(market,"city-mvp-transport.js"),"utf8");
 assert.match(transport,/const fixtureEnabled = \(\) => false/);assert.match(transport,/CITY_TESTER_TRANSPORT_DISABLED/);
 assert.doesNotMatch(transport,/from "\.\/fixture-api\.js"/);
}
const catalogue=JSON.parse(await readFile(join(market,"catalogue-v0.5.json"),"utf8"));
assert(catalogue.records.every(record=>!Object.hasOwn(record,"source_url")&&!Object.hasOwn(record,"image")));
const records=JSON.stringify(catalogue.records);
assert.doesNotMatch(records,/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\b(?:\+91[- ]?)?[6-9][0-9]{9}\b|https?:\/\//);
const fileHashes=Object.fromEntries(await Promise.all(allow.map(async path=>[path,hash(await readFile(join(packageDir,path)))])));
const tar=execFileSync("tar",["--sort=name","--mtime=@0","--owner=0","--group=0","--numeric-owner","--format=ustar","--mode=u=rwX,go=rX","-cf","-","-C",packageDir,"gramsetu"],{maxBuffer:10*1024*1024});
const archive=gzipSync(tar,{level:9}),archiveSha=hash(archive);
await writeFile(join(out,"city-pilot.tgz"),archive,{flag:"wx"});
const binder=`// Generated exact source-SHA/digest binder: detached protected QA, never Git or production.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {mkdir,readFile,readdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
const expectedSha=${JSON.stringify(sourceSha)};
const expectedArchive=${JSON.stringify(archiveSha)};
const expectedFiles=${JSON.stringify(fileHashes)};
const placeholder=${JSON.stringify(placeholder)};
const project=${JSON.stringify(project)};
const metadataBase=${JSON.stringify(metadata)};
const backendConfig=${JSON.stringify({authUrl,dataApiUrl})};
assert.equal(process.env.VERCEL_ENV,"preview","Protected preview only");
assert.equal(process.env.VERCEL_PROJECT_ID,project,"Exact existing project required");
assert(!process.env.VERCEL_GIT_COMMIT_REF,"Detached only; branch aliases prohibited");
assert(!process.env.VERCEL_GIT_COMMIT_SHA||process.env.VERCEL_GIT_COMMIT_SHA===expectedSha,"Unexpected Git SHA metadata");
assert.match(process.env.VERCEL_URL??"",/^gramsetu-marketplace-preview-[a-z0-9]{9}-manish91082-1603\\.vercel\\.app$/);
const origin="https://"+process.env.VERCEL_URL;assert.notEqual(origin,placeholder);
const digest=b=>createHash("sha256").update(b).digest("hex");
assert.equal(digest(await readFile("city-pilot.tgz")),expectedArchive,"Archived source digest mismatch");
const expected=Object.keys(expectedFiles).sort();
const directories=["gramsetu/","gramsetu/marketplace/","gramsetu/marketplace/city-sample-images/"];
const entries=execFileSync("tar",["-tzf","city-pilot.tgz"],{encoding:"utf8"}).trim().split("\\n").sort();
assert.deepEqual(entries,[...expected,...directories].sort(),"Payload must be allowlisted files only");
const entriesDetail=execFileSync("tar",["-tvzf","city-pilot.tgz"],{encoding:"utf8"}).trim().split("\\n");
assert(entriesDetail.every(line=>line.startsWith("-")||line.startsWith("d")),"No links or special archive entries");
await mkdir("candidate");
execFileSync("tar",["-xzf","city-pilot.tgz","--no-same-owner","--no-same-permissions","-C","candidate"]);
for(const path of expected)assert.equal(digest(await readFile(join("candidate",path))),expectedFiles[path],"Source file mismatch: "+path);
const market=join("candidate","gramsetu","marketplace");
const metadataPath=join(market,"city-tester-build.json"),backendPath=join(market,"backend.js");
assert.deepEqual(JSON.parse(await readFile(metadataPath,"utf8")),metadataBase);
const backend=await readFile(backendPath,"utf8");
assert(backend.includes(\`const CITY_TESTER_BUILD = \${JSON.stringify(metadataBase)};\`));
assert(backend.includes(\`const DEPLOYED_STAGING_ORIGIN = \${JSON.stringify(placeholder)};\`));
assert(backend.includes(\`const HOSTED_P0_CONFIG = \${JSON.stringify(backendConfig)};\`));
assert.equal(backend.split(placeholder).length-1,2,"Host binding must replace exactly two markers");
await writeFile(backendPath,backend.replaceAll(placeholder,origin));
await writeFile(metadataPath,JSON.stringify({...metadataBase,origin})+"\\n");
console.log("Detached protected City Operational QA "+expectedSha+" bound to "+origin);
`;
await writeFile(join(out,"bind-detached-city-operational.mjs"),binder,{flag:"wx"});
const config={buildCommand:"node bind-detached-city-operational.mjs",installCommand:"true",outputDirectory:"candidate",
  headers:[{source:"/gramsetu/marketplace/(.*)",headers:[{key:"X-Robots-Tag",value:"noindex, nofollow, nosnippet"},
  {key:"Referrer-Policy",value:"no-referrer"},{key:"X-Content-Type-Options",value:"nosniff"},{key:"X-Frame-Options",value:"DENY"},
  {key:"Cache-Control",value:"no-store"}]}]};
await writeFile(join(out,"vercel.json"),JSON.stringify(config,null,2)+"\n",{flag:"wx"});
const packetFiles=["city-pilot.tgz","bind-detached-city-operational.mjs","vercel.json"];
const manifest={sourceSha,archiveSha256:archiveSha,project,expectedMode:publicCandidate?"detached-public-candidate-still-protected":"detached-protected-preview",files:{}};
for(const name of packetFiles){const b=await readFile(join(out,name));manifest.files[name]={size:b.length,sha256:hash(b),sha1:hash(b,"sha1")};}
await writeFile(join(out,"LOCAL-PREFLIGHT.json"),JSON.stringify(manifest,null,2)+"\n",{flag:"wx"});
console.log(JSON.stringify(manifest,null,2));
