// TEST-only review source. Never deploy without an independently signed host admission.
// Browser contract deliberately contains neither actor, order, session, address, proof nor payment IDs.
export const route='/api/gramsetu/home-status/read';
export const roles=Object.freeze(['BUYER','SELLER','COURIER']);
export const labels=Object.freeze({
 ORDER_CREATED:'ऑर्डर दर्ज', SELLER_ACCEPTED:'विक्रेता ने स्वीकार किया', PAYMENT_PENDING:'भुगतान की पुष्टि बाकी', PACKED:'सामान पैक है', DELIVERED:'सामान सौंपा गया', CANCELLED:'ऑर्डर रद्द है',
 FAILED_HELD:'डिलीवरी असफल; सामान सुरक्षित रोक पर', RETURN_OFFERED_HELD:'वापसी प्रस्ताव दर्ज; सामान सुरक्षित रोक पर', RETURNED_TO_SOURCE_HELD:'सामान स्रोत पर लौटा; सुरक्षित रोक जारी'
});
export const knownStatus=x=>Object.hasOwn(labels,x);
export const exact=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===k.length&&k.every(i=>Object.hasOwn(x,i));
export function validateHomeStatus(x,{role,clock=Date.now}){
 if(!exact(x,['testOnly','readOnly','scope','role','status','asOf'])||x.testOnly!==true||x.readOnly!==true||x.scope!=='ONE_ASSIGNED_HOME_ORDER'||!roles.includes(role)||x.role!==role||!knownStatus(x.status)||typeof x.asOf!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(x.asOf)||!Number.isFinite(Date.parse(x.asOf))||Math.abs(clock()-Date.parse(x.asOf))>60000)throw Error('GS_HOME_READ_CLOSED');
 return x;
}
// Bound even a noncooperative transport; real host integration must independently
// enforce cancellation/backpressure. UI never reports success from late completion.
const within=(op,signal)=>new Promise((resolve,reject)=>{
 if(signal.aborted)return reject(Error('GS_HOME_READ_CLOSED'));
 const abort=()=>reject(Error('GS_HOME_READ_CLOSED'));signal.addEventListener('abort',abort,{once:true});
 Promise.resolve().then(()=>{if(signal.aborted)throw Error('GS_HOME_READ_CLOSED');return op()}).then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));
});
export async function readHomeStatus({origin,role,isCurrent,fetchImpl=fetch,signal}){
 if(!origin.startsWith('https://')||!roles.includes(role)||!isCurrent())throw Error('GS_HOME_READ_CLOSED');
 const endpoint=origin+route, guard=AbortSignal.any([AbortSignal.timeout(10000),...(signal?[signal]:[])]);
 const r=await within(()=>fetchImpl(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json'},body:'{}',signal:guard}),guard);
 if(!r.ok||r.url!==endpoint||!/^application\/json(?:;\s*charset=utf-8)?$/i.test(r.headers.get('content-type')||'')||!r.body)throw Error('GS_HOME_READ_CLOSED');
 const rd=r.body.getReader();let bytes=[],size=0;try{for(;;){const a=await within(()=>rd.read(),guard);if(a.done)break;size+=a.value.length;if(size>1024){void rd.cancel().catch(()=>{});throw Error('GS_HOME_READ_CLOSED');}bytes.push(a.value);}}finally{if(guard.aborted)void rd.cancel().catch(()=>{});rd.releaseLock()}
 const buf=new Uint8Array(size);let at=0;for(const b of bytes){buf.set(b,at);at+=b.length;}
 if(guard.aborted||!isCurrent())throw Error('GS_HOME_READ_CLOSED');return validateHomeStatus(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf)),{role});
}
export function mountHomeStatus(target,{role,read,isCurrent}){
 if(!roles.includes(role)||typeof read!=='function'||typeof isCurrent!=='function')throw Error('GS_HOME_READ_CLOSED');
 const node=(tag,t)=>{const n=target.ownerDocument.createElement(tag);n.textContent=t;return n;};
 const intro=node('p','केवल एक आवंटित घर-डिलीवरी परीक्षण ऑर्डर की स्थिति। यहाँ कोई भुगतान, डिलीवरी, वापसी, या नया बदलाव नहीं होगा।');
 const status=node('p',''),button=node('button','स्थिति फिर देखें');status.setAttribute('role','status');status.setAttribute('aria-live','polite');button.type='button';
 target.replaceChildren(intro,status,button);let disposed=false,revision=0,controller;
 async function load(){
 const v=++revision;controller?.abort();controller=new AbortController();button.disabled=true;status.textContent='सर्वर से स्थिति जाँची जा रही है।';const live=()=>!disposed&&v===revision&&target.isConnected&&isCurrent();
 try{const p=validateHomeStatus(await read(controller.signal),{role});if(live())status.textContent=labels[p.status]+'. यह वित्तीय या वापसी मंज़ूरी नहीं है।';}
 catch{if(live())status.textContent='सुरक्षित स्थिति उपलब्ध नहीं है। इसे मंज़ूरी या पूर्ण डिलीवरी न समझें।';}
 finally{if(live())button.disabled=false;}
 }
 button.addEventListener('click',load);void load();return {dispose(){disposed=true;revision++;controller?.abort();target.replaceChildren();}};
}
