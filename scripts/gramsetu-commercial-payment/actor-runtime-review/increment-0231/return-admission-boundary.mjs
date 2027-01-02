/** Detached host composition slice. Outer protection and committed rate must
 * precede this handler, real managed session dependency required. No arbitrary
 * grants or raw issuer output ever returned to browser.
 */
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const check=x=>{if(!x)throw Error('CLOSED');};
const exact=(v,k)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const reply=(status,v)=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private,no-store','x-content-type-options':'nosniff'}});
async function body(req){check(/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')||'')&&req.body);const h=req.headers.get('content-length');check(h===null||/^\d+$/.test(h)&&Number(h)<=4096);const r=req.body.getReader(),parts=[];let n=0,t;try{await Promise.race([(async()=>{for(;;){const x=await r.read();if(x.done)break;n+=x.value.length;check(n<=4096);parts.push(Buffer.from(x.value));}})(),new Promise((_,reject)=>{t=setTimeout(()=>reject(Error('body timeout')),1500);})]);}catch(e){void r.cancel().catch(()=>{});throw e;}finally{clearTimeout(t);try{r.releaseLock();}catch{}}check(n>0&&(h===null||Number(h)===n));return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts,n)));}
export function createReturnAdmissionBoundary({enabled=false,issuer,execute,currentSession,limitActor,origin}={}){
 if(enabled!==true)return async()=>reply(503,{code:'RETURN_ISSUER_CLOSED'});
 check(typeof issuer?.prepare==='function'&&typeof issuer?.issue==='function'&&typeof execute==='function'&&typeof currentSession==='function'&&typeof limitActor==='function'&&new URL(origin).origin===origin&&origin.startsWith('https://'));
 return async req=>{let issued=false;try{const u=new URL(req.url);check(u.origin===origin&&req.method==='POST'&&!u.search&&!u.hash&&req.headers.get('origin')===origin&&!req.headers.has('authorization')&&req.headers.get('sec-fetch-site')!=='cross-site');const s=await currentSession(req);check(s?.userId===req.headers.get('x-gramsetu-expected-actor')&&UUID.test(s?.userId||'')&&s.expiresAtMs>Date.now()&&await limitActor(s.userId)===true);const args=await body(req);
   if(u.pathname==='/api/gramsetu/aftercare/return-intent'){check(exact(args,['orderId'])&&UUID.test(args.orderId));const prepared=await issuer.prepare(req,{actor:s.userId,orderId:args.orderId});check(exact(prepared,['requestId'])&&UUID.test(prepared.requestId));return reply(200,{value:{requestId:prepared.requestId}});}
   if(u.pathname!=='/api/gramsetu/aftercare/private/request_my_city_commercial_return')return reply(404,{code:'CLOSED'});
   const token=await issuer.issue(req,{actor:s.userId,args});check(token);issued=true;const v=await execute({req,session:s,name:'request_my_city_commercial_return',args,privateReturnToken:token});check(typeof v==='string'&&UUID.test(v)&&v===args.p_return_id);return reply(200,{value:v});
  }catch(e){return reply(issued||e?.message==='OUTCOME_UNKNOWN_READBACK_REQUIRED'?503:403,{code:issued||e?.message==='OUTCOME_UNKNOWN_READBACK_REQUIRED'?'OUTCOME_UNKNOWN_READBACK_REQUIRED':'RETURN_ISSUER_DENIED'});}};
}
