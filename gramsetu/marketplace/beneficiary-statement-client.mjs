// Separate 0229 reviewed host endpoint client, no generic RPC or direct API.
import {validateStatementPage} from './rich-beneficiary-statement.mjs';
const SHA=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,COMMIT=/^[a-f0-9]{40}$/;
const exact=(v,k)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const roles=['seller','franchise','counter','producer','finance'];
export async function createBeneficiaryStatementClient({build,approval,role,actor,getSession,origin=location.origin,fetchImpl=fetch}={}){
 const need=v=>{if(!v)throw Error('GS_STATEMENT_CLOSED');};
 need(build?.mode==='test'&&build.origin===origin&&COMMIT.test(build.sourceSha)&&SHA.test(build.routeManifestSha256)&&origin.startsWith('https://')&&exact(approval,['version','manifestJson','manifestSha256'])&&approval.version==='GS_RICH_BENEFICIARY_UI_V1'&&SHA.test(approval.manifestSha256)&&typeof approval.manifestJson==='string'&&approval.manifestJson.length<=12000&&roles.includes(role)&&UUID.test(actor)&&typeof getSession==='function');
 const computed=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(approval.manifestJson))),x=>x.toString(16).padStart(2,'0')).join('');need(computed===approval.manifestSha256);
 const m=JSON.parse(approval.manifestJson);need(exact(m,['version','mode','origin','sourceSha','routeManifestSha256','hostReviewSha256','aclSha256','roles'])&&m.version==='GS_BENEFICIARY_STATEMENT_ROUTE_V1'&&m.mode==='test'&&m.origin===origin&&m.sourceSha===build.sourceSha&&m.routeManifestSha256===build.routeManifestSha256&&SHA.test(m.hostReviewSha256)&&m.aclSha256==='e745865e707ccc305ba9b946c7073a9338b6ae7000943753e771426b81998cf3'&&Array.isArray(m.roles)&&new Set(m.roles).size===m.roles.length&&m.roles.every(v=>roles.includes(v))&&m.roles.includes(role));
 const endpoint=origin+'/api/gramsetu/beneficiary-statements/'+role+'/list';
 return async args=>{
  need(exact(args,['offset'])&&Number.isInteger(args.offset)&&args.offset>=0&&args.offset<=1000&&args.offset%20===0);
  need((await getSession())?.user?.id===actor);
  const res=await fetchImpl(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},body:JSON.stringify(args),signal:AbortSignal.timeout(12000)});
  need(res.ok&&res.url===endpoint&&/^application\/json(?:;\s*charset=utf-8)?$/i.test(res.headers.get('content-type')||'')&&res.body);
  const reader=res.body.getReader(),pieces=[];let size=0;try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>65536){await reader.cancel();throw Error('STATEMENT_SIZE');}pieces.push(value);}}finally{reader.releaseLock();}
  const out=new Uint8Array(size);let i=0;for(const piece of pieces){out.set(piece,i);i+=piece.length;}const page=validateStatementPage(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(out)),role.toUpperCase(),args.offset);
  need((await getSession())?.user?.id===actor);return page;
 };
}
