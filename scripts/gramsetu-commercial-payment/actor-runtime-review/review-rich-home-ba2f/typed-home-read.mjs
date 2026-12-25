import {sign,verify,randomUUID} from 'node:crypto';
import {scopes,exactHomeReadProjection} from '../../../../gramsetu/marketplace/rich-home-scoped.mjs';
const exact=(o,k)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const deny=()=>{throw Error('GS_HOME_SCOPE_CLOSED')};
// No routes published by this candidate. Host must inject actual private session/scope and read-only repository.
export function createHomeReadHandler({build,privateKey,publicKey,readSession,allowedScope,readWork,readReturns,clock=Date.now}){
 return async(op,request)=>{
 const actor=await readSession(request);if(build.mode!=='test'||!actor||request.expectedActor!==actor||request.origin!==build.origin||request.method!=='POST')deny();
 if(op==='authorize'){
  const b=request.body;if(!exact(b,['path','pane']))deny();const scope=scopes[b.path]?.[b.pane];
  if(!scope||!await allowedScope(actor,b.path,b.pane,scope[2]))deny();
  const payload=JSON.stringify({version:'GS_HOME_CAP_V1',mode:'test',testOnly:true,readOnly:true,actor,path:b.path,pane:b.pane,role:scope[2],origin:build.origin,sourceSha:build.sourceSha,routeManifestSha256:build.routeManifestSha256,expiresAtMs:clock()+30000,nonce:randomUUID()});
  return {payload,signature:sign(null,Buffer.from(payload),privateKey).toString('base64')};
 }
 if(!['work','returns'].includes(op)||!exact(request.body,['cap'])||!exact(request.body.cap,['payload','signature']))deny();const {payload,signature}=request.body.cap;
 if(typeof payload!=='string'||payload.length>2000||typeof signature!=='string'||!verify(null,Buffer.from(payload),publicKey,Buffer.from(signature,'base64')))deny();
 const c=JSON.parse(payload),scope=scopes[c.path]?.[c.pane];
 if(c.version!=='GS_HOME_CAP_V1'||c.mode!=='test'||!c.testOnly||!c.readOnly||c.actor!==actor||c.origin!==build.origin||c.sourceSha!==build.sourceSha||c.routeManifestSha256!==build.routeManifestSha256||c.expiresAtMs<=clock()||c.expiresAtMs>clock()+60000||!scope||scope[2]!==c.role||(op==='work'?'home':'returns')!==c.pane||!await allowedScope(actor,c.path,c.pane,c.role))deny();
 const out=op==='work'?await readWork(actor,c.role):await readReturns(actor,c.role);
 if((await readSession(request))!==actor||!await allowedScope(actor,c.path,c.pane,c.role)||c.expiresAtMs<=clock()||!exactHomeReadProjection(out,c.pane,actor,c.role))deny();
 return out;
 };
}
