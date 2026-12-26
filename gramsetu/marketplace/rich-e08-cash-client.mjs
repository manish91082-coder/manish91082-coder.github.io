// Detached local TEST-only rich shell transport. No generic RPC or fallback.
const U=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,H=/^[a-f0-9]{64}$/;
const exact=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===k.length&&k.every(n=>Object.hasOwn(x,n));
const need=x=>{if(!x)throw Error('GS_E08_CLOSED')};
function approvalCurrent(build,a,version,origin){return exact(a,['version','mode','sourceSha','origin','routeManifestSha256','reviewSha256'])&&a.version===version&&a.mode==='test'&&build?.mode==='test'&&/^https:\/\/[a-z0-9-]+\.invalid$/.test(origin)&&a.origin===origin&&build.origin===origin&&a.sourceSha===build.sourceSha&&/^[a-f0-9]{40}$/.test(a.sourceSha)&&a.routeManifestSha256===build.routeManifestSha256&&H.test(a.routeManifestSha256)&&H.test(a.reviewSha256)&&['same_origin_village_city_v4','same_origin_village_city_v8'].includes(build.rpcMode)}
function request({build,approval,version,actor,getSession,isCurrent,origin=location.origin,fetchImpl=globalThis.fetch}){
 need(approvalCurrent(build,approval,version,origin)&&U.test(actor)&&typeof getSession==='function'&&typeof isCurrent==='function');
 const current=async()=>need(isCurrent()&&(await getSession())?.user?.id===actor&&isCurrent());
 return async(op,args)=>{await current();need(['authorize','list','choose','apply','receipt','readback','recover'].includes(op));const url=origin+'/api/gramsetu/test/center-cash/'+op;const r=await fetchImpl(url,{method:'POST',credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000),headers:{'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},body:JSON.stringify(args)});need(!r.redirected&&r.url===url&&/^application\/json/.test(r.headers.get('content-type')||'')&&[200,202].includes(r.status));const x=await r.json();await current();return x;};
}
export async function createRichE08CashClient(opts){
 const send=request({...opts,version:'GS_RICH_E08_CASH_UI_V1'}),cap=await send('authorize',{});
 need(cap?.enabled===true&&cap?.actor===opts.actor&&cap?.mode==='test'&&H.test(cap.binding||'')&&['BUYER','COLLECTED','COUNTED','FINANCE'].includes(cap.role));
 const cfg=Object.freeze({enabled:true,mode:'test',centerCashTestEnabled:true,centerCashRole:cap.role,centerCashBinding:cap.binding,getSession:opts.getSession,callRpc:async(name,args)=>{
  if(name==='list_my_city_commercial_center_cash_work'){need(exact(args,['p_role','p_limit'])&&args.p_role===cap.role&&args.p_limit===20);return send('list',{});}
  if(name==='read_my_city_commercial_center_cash_liability_receipt'){need(cap.role==='BUYER'&&exact(args,['p_order'])&&U.test(args.p_order));return send('receipt',{});}
  if(name==='readback_my_city_commercial_center_cash'){need(exact(args,['resource','request'])&&U.test(args.resource)&&U.test(args.request));return send('readback',args);}
  if(name==='choose_my_city_commercial_center_cash'||name==='apply_my_city_commercial_center_cash_packet'){
   const choose=name.startsWith('choose'),resource=choose?args.p_authorization:args.p_packet;
   need(exact(args,choose?['p_order','p_authorization','p_request','p_confirmed']:['p_packet','p_request','p_confirmed'])&&(choose?cap.role==='BUYER'&&U.test(args.p_order):cap.role!=='BUYER')&&U.test(resource)&&U.test(args.p_request)&&args.p_confirmed===true);
   try{const x=await send(choose?'choose':'apply',{resource,request:args.p_request,confirmed:true});if(x?.status==='COMMITTED'&&x.request_id===args.p_request)return x.value;}catch{}
   throw Error('GS_E08_UNKNOWN_READBACK_ONLY');
  }
  throw Error('GS_E08_CLOSED');
 }});
 return Object.freeze({role:cap.role,actor:opts.actor,config:cfg,isCurrent:opts.isCurrent});
}
export function createRichE08SuccessorClient(opts){
 const send=request({...opts,version:'GS_RICH_E08_SUCCESSOR_UI_V1'});
 return Object.freeze({actor:opts.actor,isCurrent:opts.isCurrent,read:async()=>{const v=await send('recover',{});need(v?.action==='REVIEW_ONLY'&&U.test(v.request_id||'')&&['COMMITTED','UNKNOWN'].includes(v.status));return v.status;}});
}
export function mountRichE08Successor(panel,client){
 let disposed=false,busy=false;const p=t=>{const n=document.createElement('p');n.textContent=t;return n;},button=document.createElement('button'),status=p('अपना पुराना रिकॉर्ड सत्यापित करें।');button.type='button';button.textContent='सिर्फ सर्वर पुष्टि जाँचें';status.setAttribute('role','status');panel.replaceChildren(p('केवल पुराने नियंत्रित टेस्ट रिकॉर्ड की पुष्टि। नया भुगतान या रिकॉर्ड नहीं बनेगा।'),button,status);
 button.onclick=async()=>{if(disposed||busy||!client.isCurrent())return;busy=true;button.disabled=true;status.textContent='सर्वर रिकॉर्ड जाँच रहे हैं…';try{const v=await client.read();if(!disposed&&client.isCurrent())status.textContent=v==='COMMITTED'?'पुराना रिकॉर्ड सर्वर पर दर्ज है। नया भुगतान या रिकॉर्ड नहीं बना।':'पुष्टि अज्ञात है। नया भुगतान न करें; अधिकृत टीम जाँच करे।';}catch{if(!disposed&&client.isCurrent())status.textContent='पुराना रिकॉर्ड देखने की अनुमति नहीं है। कोई नई कार्रवाई न करें।';}finally{busy=false;if(!disposed)button.disabled=false;}};
 return Object.freeze({dispose(){disposed=true;panel.replaceChildren();}});
}
