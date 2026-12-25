import {strict as A} from 'node:assert';
import {EventEmitter} from 'node:events';
import {generateKeyPairSync} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {readFile,mkdtemp,cp,writeFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
const [entry,snapshot,reportPath]=process.argv.slice(2).map(x=>resolve(x));
const report=JSON.parse(await readFile(reportPath,'utf8'));
const {default:protectedEntry,verifySourcePackages}=await import(pathToFileURL(entry).href);
let network=0;globalThis.fetch=async()=>{network++;throw Error('no external network')};
A.equal(await verifySourcePackages(snapshot),true);console.log('PASS all seven actual fresh package bytes and exact original source identity');
await A.rejects(()=>verifySourcePackages(dirname(snapshot)));console.log('PASS wrong source package root denied');
const tmp=await mkdtemp(resolve(tmpdir(),'gs-bootstrap-source-qa-'));
try{
 for(const p of Object.values(report.verified_seven_source_manifests)){
  const dest=resolve(tmp,p.root);await mkdir(dirname(dest),{recursive:true});await cp(resolve(snapshot,p.root),dest,{recursive:true});
 }
 A.equal(await verifySourcePackages(tmp),true);
 const d=resolve(tmp,report.verified_seven_source_manifests['first-party-broker'].root);
 await writeFile(resolve(d,'contract.mjs'),'// synthetic tamper\n');
 await A.rejects(()=>verifySourcePackages(tmp));console.log('PASS changed current broker member denied');
 await cp(resolve(snapshot,report.verified_seven_source_manifests['first-party-broker'].root,'contract.mjs'),resolve(d,'contract.mjs'));
 await writeFile(resolve(d,'REVIEW-IDENTITY.json'),'{}\n');
 await A.rejects(()=>verifySourcePackages(tmp));console.log('PASS changed source identity denied');
 await rm(resolve(d,'SHA256SUMS'));await A.rejects(()=>verifySourcePackages(tmp));console.log('PASS missing sibling manifest denied');
}finally{await rm(tmp,{recursive:true,force:true})}
const source=report.identity.source_sha,old='c27ff918b2b34c17dae3c031d73fb3840ea9b86b';
const pub=()=>generateKeyPairSync('ed25519').publicKey.export({type:'spki',format:'pem'});
const rsa=generateKeyPairSync('rsa',{modulusLength:2048}).publicKey.export({format:'jwk'});
const cfg={version:'GS_PROTECTED_BOOTSTRAP_V1',mode:'test',sourceSha:source,projectId:'prj_SYNTHETIC',projectName:'isolated-test',ownerId:'team_SYNTHETIC',teamSlug:'isolated-team',issuerJwks:{keys:[{...rsa,kid:'fictional',alg:'RS256',use:'sig'}]},reviewPublicKeys:{tech:pub(),operations:pub()},reviewerIds:{tech:'fixture-tech',operations:'fixture-ops'},brokerOrigin:'https://isolated.example.test'};
async function denied(name,config,sha,headers=null,path='/gramsetu/marketplace/'){
 if(config===null)delete process.env.GRAMSETU_PROTECTED_BOOTSTRAP_JSON;else process.env.GRAMSETU_PROTECTED_BOOTSTRAP_JSON=JSON.stringify(config);
 Object.assign(process.env,{VERCEL:'1',VERCEL_ENV:'preview',VERCEL_TARGET_ENV:'preview',VERCEL_DEPLOYMENT_ID:'dpl_SYNTHETIC',VERCEL_PROJECT_ID:cfg.projectId,VERCEL_PROJECT_NAME:cfg.projectName,VERCEL_URL:'synthetic-never-deploy.vercel.app',VERCEL_GIT_COMMIT_SHA:sha});
 const req=new EventEmitter;req.method='GET';req.url=path;req.rawHeaders=headers??['host',process.env.VERCEL_URL,'x-forwarded-proto','https'];
 const res=new EventEmitter;res.writableEnded=false;res.destroyed=false;res.headersSent=false;
 res.writeHead=(status)=>{res.status=status;res.headersSent=true};res.end=(body)=>{res.body=body;res.writableEnded=true};res.destroy=()=>{res.destroyed=true};
 await protectedEntry(req,res);A.equal(res.status,503);A.equal(network,0);A.ok(res.body&&!res.body.includes(source)&&!res.body.includes('SYNTHETIC'));console.log('PASS '+name+' denied503 no outbound');
}
await denied('absent config',null,source);
await denied('old config current workload',{...cfg,sourceSha:old},source);
await denied('current config old workload',cfg,old);
await denied('current configuration missing OIDC',cfg,source);
await denied('duplicate or bypass header',cfg,source,['host','synthetic-never-deploy.vercel.app','x-forwarded-proto','https','x-vercel-protection-bypass','fake']);
await denied('unsupported raw route',cfg,source,null,'/unapproved');
A.equal(network,0);console.log('PASS no actual broker call, host or independent admission');
