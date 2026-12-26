import {createRichShellBinding} from './rich-shell-binding-v4.mjs';
const U=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,H=/^[a-f0-9]{64}$/;
const need=x=>{if(!x)throw Error('GS_E08_SCOPE_CLOSED')};
export async function createTypedCashRichBinding({config,origin,fetchImpl=globalThis.fetch,onClearPrivate,clock=Date.now}={}){
 const b=await createRichShellBinding({config,origin,fetchImpl,onClearPrivate,clock});
 async function bind(){
  const v=await b.bind();if(v.audience!=='protected'||!U.test(v.actor||''))return v;
  need(v.config.mode==='test'&&v.config.serverCheckoutOnly===true&&v.config.centerCashTestEnabled===false);
  const actor=v.actor;
  async function current(){need((await v.config.getSession())?.user?.id===actor);}
  async function rpc(op,args){await current();const url=origin+'/api/gramsetu/test/center-cash/'+op;const r=await fetchImpl(url,{method:'POST',credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000),headers:{'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},body:JSON.stringify(args)});need(!r.redirected&&r.url===url&&/^application\/json/.test(r.headers.get('content-type')||''));if(r.status!==200&&r.status!==202)throw Error('GS_E08_SCOPE_CLOSED');const x=await r.json();await current();return x;}
  let cap;try{cap=await rpc('authorize',{})}catch{return v;}
  if(cap?.enabled!==true||cap?.actor!==actor||cap?.mode!=='test'||!H.test(cap.binding||'')||!['BUYER','COLLECTED','COUNTED','FINANCE'].includes(cap.role))return v;
  const cfg=Object.freeze({...v.config,centerCashTestEnabled:true,centerCashRole:cap.role,centerCashBinding:cap.binding,callRpc:async(name,args)=>{
    if(name==='list_my_city_commercial_center_cash_work'){need(args.p_role===cap.role&&args.p_limit===20);return rpc('list',{});}
    if(name==='read_my_city_commercial_center_cash_liability_receipt')return rpc('receipt',{});
    if(name==='readback_my_city_commercial_center_cash')return rpc('readback',{resource:args.resource,request:args.request});
    if(name==='choose_my_city_commercial_center_cash'||name==='apply_my_city_commercial_center_cash_packet'){
      const choose=name.startsWith('choose'),resource=choose?args.p_authorization:args.p_packet;
      need(U.test(resource)&&U.test(args.p_request)&&args.p_confirmed===true);
      try{const x=await rpc(choose?'choose':'apply',{resource,request:args.p_request,confirmed:true});if(x?.status==='COMMITTED'&&x.request_id===args.p_request)return x.value;}catch{}
      // Any loss after attempted dispatch must be explicit unknown, never
      // let the legacy component treat it as a generic retriable failure.
      throw Error('GS_E08_UNKNOWN_READBACK_ONLY');
    }
    return v.config.callRpc(name,args);
  }});return Object.freeze({...v,config:cfg});
 }
 return Object.freeze({bind,active:b.active,enabledRoute:b.enabledRoute});
}
