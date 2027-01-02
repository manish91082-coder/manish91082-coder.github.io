// Independent signed capability before creating any role-specific client.
import {validateFinanceQueue} from './city-commercial-finance.js';
const SHA=/^[a-f0-9]{64}$/,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,COMMIT=/^[a-f0-9]{40}$/,SIG=/^[a-f0-9]{128}$/;
const exact=(v,k)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const ROUTES=Object.freeze({'/workspace/finance/settlements':'finance','/workspace/ops/finance':'ops'});
const enc=x=>new TextEncoder().encode(x);
const hex=x=>Array.from(x,b=>b.toString(16).padStart(2,'0')).join('');
const unhex=x=>Uint8Array.from(x.match(/../g),b=>parseInt(b,16));
const need=v=>{if(!v)throw Error('GS_SETTLEMENT_UI_CLOSED');};
export function settlementLane(path){return Object.hasOwn(ROUTES,path)?ROUTES[path]:null;}
export async function createFinanceSettlementClient({build,approval,actor,getSession,origin=location.origin,fetchImpl=fetch,clock=Date.now}={}){
 need(build?.mode==='test'&&build.origin===origin&&origin.startsWith('https://')&&COMMIT.test(build.sourceSha)&&SHA.test(build.routeManifestSha256)&&UUID.test(actor)&&typeof getSession==='function'&&typeof fetchImpl==='function');
 need(exact(approval,['version','manifestJson','manifestSha256'])&&approval.version==='GS_RICH_FINANCE_SETTLEMENT_UI_V4'&&typeof approval.manifestJson==='string'&&approval.manifestJson.length<=4096&&SHA.test(approval.manifestSha256));
 need(hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc(approval.manifestJson))))===approval.manifestSha256);
 const pin=JSON.parse(approval.manifestJson);
 need(exact(pin,['version','mode','sourceSha','origin','routeManifestSha256','hostReviewSha256','capabilityPublicKey'])&&pin.version==='GS_FINANCE_SETTLEMENT_LOCAL_ROUTE_V4'&&pin.mode==='test'&&pin.sourceSha===build.sourceSha&&pin.origin===origin&&pin.routeManifestSha256===build.routeManifestSha256&&SHA.test(pin.hostReviewSha256)&&SHA.test(pin.capabilityPublicKey));
 const publicKey=await crypto.subtle.importKey('raw',unhex(pin.capabilityPublicKey),'Ed25519',false,['verify']);
 const session=async()=>need((await getSession())?.user?.id===actor);
 const endpoint=origin+'/api/gramsetu/finance-settlement/';
 async function request(path,body,max=65536){
  const url=endpoint+path;await session();const r=await fetchImpl(url,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
  need(r.ok&&r.url===url&&!r.redirected&&/^application\/json(?:;\s*charset=utf-8)?$/i.test(r.headers.get('content-type')||'')&&r.body);
  const reader=r.body.getReader(),parts=[];let n=0;try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>max){await reader.cancel();throw Error('GS_SETTLEMENT_SIZE');}parts.push(value);}}finally{reader.releaseLock();}
  const bytes=new Uint8Array(n);let off=0;for(const p of parts){bytes.set(p,off);off+=p.length;}
  const result=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));await session();return result;
 }
 async function capability(){
  const nonce=hex(crypto.getRandomValues(new Uint8Array(32)));
  const envelope=await request('capability',{nonce},4096);
  need(exact(envelope,['payload','signature'])&&typeof envelope.payload==='string'&&envelope.payload.length<=3072&&SIG.test(envelope.signature)&&await crypto.subtle.verify('Ed25519',publicKey,unhex(envelope.signature),enc(envelope.payload)));
  const c=JSON.parse(envelope.payload),now=clock();
  need(exact(c,['version','mode','origin','sourceSha','routeManifestSha256','actor','role','path','packetId','orderId','netMinor','statementReference','readbackOnly','sessionGeneration','nonce','expiresAtMs'])&&c.version==='GS_FINANCE_SETTLEMENT_CAPABILITY_V4'&&c.mode==='test'&&c.origin===origin&&c.sourceSha===build.sourceSha&&c.routeManifestSha256===build.routeManifestSha256&&c.actor===actor&&['finance','ops'].includes(c.role)&&settlementLane(c.path)===c.role&&UUID.test(c.packetId)&&UUID.test(c.orderId)&&Number.isSafeInteger(c.netMinor)&&c.netMinor>0&&/^setl_[A-Za-z0-9]{1,100}$/.test(c.statementReference)&&typeof c.readbackOnly==='boolean'&&SHA.test(c.sessionGeneration)&&c.nonce===nonce&&Number.isSafeInteger(c.expiresAtMs)&&c.expiresAtMs>now&&c.expiresAtMs<=now+60000);
  return {c,envelope};
 }
 const first=await capability();let current=first,busy=false,closed=false;
 const role=first.c.role,path=first.c.path;
 const same=c=>['actor','role','path','packetId','orderId','netMinor','statementReference','readbackOnly','sessionGeneration'].every(k=>c[k]===first.c[k]);
 async function check(){if(closed)return false;try{const fresh=await capability();need(same(fresh.c));current=fresh;return true;}catch{closed=true;return false;}}
 function isCurrent(){return !closed&&current.c.expiresAtMs>clock();}
 let packet=null,uncertain=false;
 async function callRpc(name,args){
  const list=name==='list_my_city_commercial_settlement_packets';
  const action=list?'list':name==='prepare_my_city_commercial_settlement_packet'&&role==='finance'?'prepare':name==='confirm_my_city_commercial_settlement_packet'&&role==='ops'?'confirm':null;
  need(!busy&&!uncertain&&isCurrent()&&action&&(list||first.c.readbackOnly===false)&&((list&&exact(args,['p_mode','p_limit'])&&args.p_mode==='test'&&args.p_limit===30)||(!list&&exact(args,['p_packet_id','p_mode','p_confirmed'])&&args.p_mode==='test'&&args.p_confirmed===true&&args.p_packet_id===first.c.packetId&&args.p_packet_id===packet)));
  busy=true;let dispatched=false;try{
   need(await check());
   dispatched=!list;const result=await request(role+'/'+action,list?{capability:current.envelope}:{capability:current.envelope,packetId:args.p_packet_id,confirmed:true});
   need(await check());
   if(list){need(validateFinanceQueue(result,'test',actor)&&result.rows.length<=1&&result.rows.every(row=>row.role===(role==='finance'?'FINANCE':'OPERATIONS_ADMIN')&&row.packetId===first.c.packetId&&row.netMinor===first.c.netMinor&&row.statementReference===first.c.statementReference&&row.orderCount===1&&(!row.batch||row.batch.lines.every(line=>line.orderId===first.c.orderId))));packet=result.rows[0]?.packetId??null;}
   else need(UUID.test(result));
   return result;
  }catch(e){packet=null;if(dispatched){uncertain=true;closed=true;const err=Error('Settlement outcome unknown; do not retry');err.code='GS_SETTLEMENT_OUTCOME_UNKNOWN';throw err;}throw e;}finally{busy=false;}
 }
 return Object.freeze({path,check,isCurrent,config:Object.freeze({enabled:true,mode:'test',reviewedOrderId:first.c.orderId,readbackOnly:first.c.readbackOnly,getSession:async()=>{await session();need(isCurrent());return {user:{id:actor}};},callRpc})});
}
