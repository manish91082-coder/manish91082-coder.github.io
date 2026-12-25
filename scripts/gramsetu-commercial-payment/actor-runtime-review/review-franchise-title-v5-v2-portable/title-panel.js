const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
const sha=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s),uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
const paths={FINANCE:'/workspace/ops/franchise-title-finance',OPS:'/workspace/ops/franchise-title-ops'},roleFor=p=>Object.keys(paths).find(r=>paths[r]===p);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
const admitted=new WeakSet(),unknownScopes=new Set();
const sessionActor=async c=>(await c.getSession(true))?.user?.id;
const isActive=c=>typeof c.isCurrent==='function'&&c.isCurrent();
const admissionValid=(a,c)=>exact(a,'actor,path,readbackOnly,role,scopeSha256,testOnly')&&a.testOnly===true&&uuid(a.actor)&&a.actor===c.actor&&a.path===c.path&&a.role===roleFor(c.path)&&sha(a.scopeSha256)&&typeof a.readbackOnly==='boolean';
export async function admitTitleScope(c){
 try{
  if(c?.enabled!==true||c.mode!=='test'||!roleFor(c.path)||!uuid(c.actor)||!isActive(c)||await sessionActor(c)!==c.actor||typeof c.admit!=='function'||typeof c.request!=='function')return null;
  const a=await c.admit(c.path);
  if(!admissionValid(a,c)||!isActive(c)||await sessionActor(c)!==c.actor)return null;
  // Only this module's verified current native admission can construct a view.
  // Never infer a user's role merely from requested path or a build flag.
  const view=Object.freeze({actor:a.actor,path:a.path,role:a.role,scopeSha256:a.scopeSha256,readbackOnly:a.readbackOnly,config:c});
  admitted.add(view);return view;
 }catch{return null}
}
export function titleScopeCurrent(view){return admitted.has(view)&&isActive(view.config)}
const valid=(o,s)=>exact(o,'currency,financeConfirmed,paidMinor,quantity,retailApproved,scopeSha256,testOnly,titleConverted')&&o.testOnly===true&&o.scopeSha256===s&&o.currency==='INR'&&Number.isSafeInteger(o.quantity)&&o.quantity>0&&Number.isSafeInteger(o.paidMinor)&&o.paidMinor>0&&['financeConfirmed','retailApproved','titleConverted'].every(k=>typeof o[k]==='boolean');
export async function mountFranchiseTitle(panel,view){
 if(!admitted.has(view)||!titleScopeCurrent(view))return()=>{};
 const c=view.config;let generation=0,disposed=false,unknown=view.readbackOnly||unknownScopes.has(view.scopeSha256);
 const current=async()=>!disposed&&titleScopeCurrent(view)&&await sessionActor(c)===view.actor;
 const prove=async()=>{if(!await current())return null;const a=await c.admit(view.path);return admissionValid(a,c)&&a.scopeSha256===view.scopeSha256&&await current()?a:null};
 // Do not append even a role label until fresh current native ADMIT.
 const initial=await prove().catch(()=>null);if(!initial||!await current())return()=>{};unknown ||= initial.readbackOnly;
 const status=el('p','अनुमति जाँचें');status.setAttribute('role','status');const work=el('div');panel.append(el('h2','फ्रेंचाइजी स्वामित्व · नियंत्रित परीक्षण'),el('p','यह केवल TEST है। भुगतान या स्टॉक अपने आप नहीं बनता। निजी प्रमाण की स्वतंत्र समीक्षा आवश्यक है।'),status,work);
 function markUnknown(){unknown=true;unknownScopes.add(view.scopeSha256);work.replaceChildren();status.textContent='UNKNOWN · पुष्टि नहीं मिली। केवल स्थिति पढ़ें; दुबारा कार्रवाई न करें।'}
 async function load(){
  const g=++generation;work.replaceChildren();status.textContent=unknown?'UNKNOWN · केवल स्थिति जाँचें।':'स्थिति जाँच रहे हैं';
  try{
   const a=await prove();if(!a||disposed||g!==generation){panel.replaceChildren();return}unknown ||= a.readbackOnly;
   const d=await c.request(view,'READ',{});if(!valid(d,view.scopeSha256)||!await current()||g!==generation)throw Error();
   status.textContent=unknown?'UNKNOWN · केवल सर्वर की वर्तमान स्थिति। नई कार्रवाई बंद।':'समीक्षा प्राप्त हुई';const summary=el('p',`समीक्षित मात्रा: ${d.quantity} · पहले से समीक्षा किया गया भुगतान: ₹${(d.paidMinor/100).toFixed(2)}`);work.append(summary,el('p',d.financeConfirmed?'वित्त समीक्षा पुष्ट':'वित्त समीक्षा बाकी'),el('p',d.retailApproved?'खुदरा अनुमति पुष्ट':'खुदरा अनुमति बाकी'),el('p',d.titleConverted?'स्वामित्व बदला':'स्वामित्व मूल विक्रेता के पास'));
   let op,label;if(!unknown&&view.role==='FINANCE'&&!d.financeConfirmed){op='CONFIRM_PAID_REVIEW';label='वित्त समीक्षा पुष्ट करें'}else if(!unknown&&view.role==='OPS'&&d.financeConfirmed&&!d.retailApproved){op='APPROVE_RETAIL';label='खुदरा अनुमति पुष्ट करें'}else if(!unknown&&view.role==='OPS'&&d.financeConfirmed&&d.retailApproved&&!d.titleConverted){op='CONVERT_TITLE';label='समीक्षित स्वामित्व बदलें'}
   if(op){const box=el('input');box.type='checkbox';const consent=el('label','मैं इस स्वतंत्र TEST समीक्षा की पुष्टि करता/करती हूँ');consent.prepend(box);const button=el('button',label);button.type='button';const requestId=crypto.randomUUID();button.onclick=async()=>{if(!box.checked){status.textContent='स्पष्ट पुष्टि आवश्यक है';return}button.disabled=true;refresh.disabled=true;let dispatched=false;try{const a=await prove();if(!a||a.readbackOnly||unknown||g!==generation)throw Error();dispatched=true;const res=await c.request(view,op,{requestId,confirmed:true});if(!exact(res,'scopeSha256,state,testOnly')||res.testOnly!==true||res.scopeSha256!==view.scopeSha256||res.state!==({CONFIRM_PAID_REVIEW:'FINANCE_CONFIRMED',APPROVE_RETAIL:'RETAIL_APPROVED',CONVERT_TITLE:'TITLE_CONVERTED'}[op])||!await current()||g!==generation)throw Error();const ack=await c.request(view,'ACK',{operation:op,requestId});if(!exact(ack,'scopeSha256,state,testOnly')||ack.testOnly!==true||ack.scopeSha256!==view.scopeSha256||ack.state!=='ACKNOWLEDGED'||!await current()||g!==generation)throw Error();await load()}catch{if(dispatched){unknownScopes.add(view.scopeSha256);if(!disposed)markUnknown()}else if(!disposed){work.replaceChildren();status.textContent='नई अनुमति नहीं मिली। केवल स्थिति जाँचें।'}}finally{refresh.disabled=false}};work.append(consent,button)}
  }catch{if(!disposed&&g===generation){panel.replaceChildren();}}
 }
 const refresh=el('button','स्थिति फिर जाँचें');refresh.type='button';refresh.onclick=load;panel.append(refresh);void load();
 return()=>{disposed=true;++generation;panel.replaceChildren()};
}
