// Independently reviewed, current-actor TEST catalogue action artifact loader.
// No actual commercial evidence issuance, broad grant, storage URL or live action.
const H=/^[0-9a-f]{64}$/,U=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,C=/^[0-9a-f]{40}$/;
const need=x=>{if(!x)throw Error('GS_CATALOGUE_ACTION_REVIEW_CLOSED');},exact=(v,ks)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const bytes=s=>new TextEncoder().encode(s),digest=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',v)),b=>b.toString(16).padStart(2,'0')).join('');
const roles=Object.freeze({producer:{paths:['/workspace/producer/products','/workspace/producer/catalogue'],actions:['confirm_city_commercial_catalogue_producer']},verifier:{paths:['/workspace/verifier/catalogue'],actions:['read_city_commercial_catalogue_review_evidence','review_city_commercial_catalogue']},operations:{paths:['/workspace/ops/catalogue','/workspace/operations/catalogue'],actions:['publish_city_commercial_catalogue']}});
export async function createCatalogueActionReview({build,approval,actor,role,path,getSession,isCurrent,enabledRoute,fetchImpl=fetch,origin=location.origin}={}){
 need(build?.mode==='test'&&build.origin===origin&&new URL(origin).origin===origin&&origin.startsWith('https://')&&C.test(build.sourceSha)&&H.test(build.routeManifestSha256)&&U.test(actor)&&roles[role]?.paths.includes(path)&&typeof getSession==='function'&&typeof isCurrent==='function'&&typeof enabledRoute==='function'&&exact(approval,['manifestJson','manifestSha256','version'])&&approval.version==='GS_RICH_CATALOGUE_ACTION_UI_V1'&&typeof approval.manifestJson==='string'&&bytes(approval.manifestJson).length<=16000&&H.test(approval.manifestSha256)&&await digest(bytes(approval.manifestJson))===approval.manifestSha256);
 const m=JSON.parse(approval.manifestJson);need(exact(m,['version','mode','sourceSha','routeManifestSha256','origin','reviewSha256','actor','role','policy','draft','manifest','termsSha','manifestSha'])&&m.version==='GS_CATALOGUE_ACTION_REVIEW_V1'&&m.mode==='test'&&m.sourceSha===build.sourceSha&&m.routeManifestSha256===build.routeManifestSha256&&m.origin===origin&&H.test(m.reviewSha256)&&m.actor===actor&&m.role===role&&U.test(m.policy)&&U.test(m.draft)&&roles[role].actions.every(enabledRoute));
 need(role==='producer'?H.test(m.termsSha)&&m.manifest===null&&m.manifestSha===null:role==='verifier'?U.test(m.manifest)&&H.test(m.manifestSha)&&m.termsSha===null:m.manifest===null&&m.manifestSha===null&&m.termsSha===null);
 const current=async()=>need(isCurrent()&&(await getSession())?.user?.id===actor&&isCurrent());await current();
 async function artifact(kind,args){await current();const endpoint=origin+'/api/gramsetu/catalogue-review/'+kind,r=await fetchImpl(endpoint,{method:'POST',headers:{'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},credentials:'same-origin',cache:'no-store',redirect:'error',body:JSON.stringify(args),signal:AbortSignal.timeout(12000)});const cl=r.headers.get('content-length');need(r.ok&&r.url===endpoint&&r.body&&/^application\/json(?:;\s*charset=utf-8)?$/i.test(r.headers.get('content-type')||'')&&(cl===null||/^\d+$/.test(cl)&&Number(cl)<=65536));const reader=r.body.getReader(),chunks=[];let n=0;try{for(;;){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>65536){void reader.cancel();throw Error('GS_CATALOGUE_ARTIFACT_SIZE');}chunks.push(value);}}finally{reader.releaseLock();}const b=new Uint8Array(n);let i=0;for(const p of chunks){b.set(p,i);i+=p.length;}const v=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));await current();return v;}
 const out={actions:roles[role].actions,draft:m.draft};
 if(role==='producer')out.loadApprovedSupplyTerms=async({policyId,termsSha256})=>{need(policyId===m.policy&&termsSha256===m.termsSha);const v=await artifact('terms',{policyId,termsSha256});need(exact(v,['text'])&&typeof v.text==='string'&&v.text.length<=16000&&await digest(bytes(v.text))===m.termsSha);return v.text;};
 if(role==='verifier')out.loadReviewedEvidence=async({draftId,manifestId,manifestSha256})=>{need(draftId===m.draft&&manifestId===m.manifest&&manifestSha256===m.manifestSha);const v=await artifact('evidence',{draftId,manifestId,manifestSha256});need(exact(v,['manifestText','originText','rightsText','complianceTexts','mediaType','mediaBase64'])&&typeof v.mediaBase64==='string'&&v.mediaBase64.length<=32768&&/^[A-Za-z0-9+/]+={0,2}$/.test(v.mediaBase64)&&v.mediaType==='image/png');const {mediaBase64,...e}=v;return {...e,mediaBytes:Uint8Array.from(atob(mediaBase64),x=>x.charCodeAt(0))};};
 return Object.freeze(out);
}

const localityRpc=Object.freeze({
 read:'read_city_test_locality_review',
 propose:'propose_city_test_locality_review',
 approve:'approve_city_test_locality_review',
 revoke:'revoke_city_test_locality_review',
});
const localityRoles={
 verifier:{paths:roles.verifier.paths,methods:[localityRpc.read,localityRpc.propose]},
 operations:{paths:roles.operations.paths,methods:[localityRpc.read,localityRpc.approve,localityRpc.revoke]},
};
const jurisdictions={RURAL:'ग्रामीण',MUNICIPAL:'नगर क्षेत्र',UNKNOWN:'पुष्टि बाकी'};
const create=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
const timestamp=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT/.test(v)&&Number.isFinite(Date.parse(v));

function readLocality(value,request){
 need(exact(value,['request_id','scope','jurisdiction','authority_reference','evidence_sha256','proposed_at','valid_until','reviewed_at','revoked_at'])
  &&value.request_id===request&&Object.hasOwn(jurisdictions,value.jurisdiction)
  &&typeof value.authority_reference==='string'&&value.authority_reference.length>0&&value.authority_reference.length<=250
  &&typeof value.evidence_sha256==='string'&&H.test(value.evidence_sha256)
  &&timestamp(value.proposed_at)&&timestamp(value.valid_until)
  &&(value.reviewed_at===null||timestamp(value.reviewed_at))
  &&(value.revoked_at===null||(value.reviewed_at!==null&&timestamp(value.revoked_at))));
 need(exact(value.scope,['claim','site','sku','activity','state','district','locality','gram_panchayat','block','pincode','verifier','approver','link_valid_until_epoch'])
  &&['claim','site','sku','verifier','approver'].every(k=>typeof value.scope[k]==='string'&&U.test(value.scope[k]))
  &&['GROWN','HARVESTED','MADE','PROCESSED','PACKED','ASSEMBLED'].includes(value.scope.activity)
  &&['state','district','locality'].every(k=>typeof value.scope[k]==='string'&&value.scope[k].length>0&&value.scope[k].length<=250));
 return value;
}

// Mounted only on an exact, independently reviewed TEST operator assignment.
// The backend independently rechecks role, assignment and evidence on every RPC.
export async function mountCatalogueLocalityReview(target,{build,approval,actor,role,path,getSession,isCurrent,enabledRoute,callRpc,origin=location.origin}={}){
 const lane=localityRoles[role];
 need(lane?.paths.includes(path)&&build?.mode==='test'&&build.origin===origin&&origin.startsWith('https://')
  &&C.test(build.sourceSha)&&H.test(build.routeManifestSha256)&&U.test(actor)
  &&typeof isCurrent==='function'&&typeof getSession==='function'&&typeof enabledRoute==='function'
  &&typeof callRpc==='function'&&lane.methods.every(enabledRoute)
  &&exact(approval,['manifestJson','manifestSha256','version'])&&approval.version==='GS_RICH_CATALOGUE_LOCALITY_UI_V1'
  &&typeof approval.manifestJson==='string'&&bytes(approval.manifestJson).length<=4000
  &&H.test(approval.manifestSha256)&&await digest(bytes(approval.manifestJson))===approval.manifestSha256);
 const m=JSON.parse(approval.manifestJson);
 need(exact(m,['mode','sourceSha','routeManifestSha256','origin','actor','role','supply','request'])
  &&m.mode==='test'&&m.sourceSha===build.sourceSha&&m.routeManifestSha256===build.routeManifestSha256
  &&m.origin===origin&&m.actor===actor&&m.role===role
  &&typeof m.supply==='string'&&U.test(m.supply)&&typeof m.request==='string'&&U.test(m.request));
 let disposed=false,busy=false,row=null,pending=null;
 const live=()=>!disposed&&isCurrent();
 const dispose=()=>{disposed=true;row=null;pending=null;target.replaceChildren();target.removeAttribute('data-rich-locality-review');};
 async function current(){
  try{
   if(live()&&(await getSession())?.user?.id===actor&&live())return;
  }catch{}
  dispose();
  throw Error('CITY_LOCALITY_ACTOR_CHANGED');
 }
 await current();
 const heading=create('h2','उत्पाद के मूल स्थल की समीक्षा');
 const status=create('p','आवंटित समीक्षा की स्थिति जाँचें।');
 status.setAttribute('role','status');
 status.tabIndex=-1;
 const details=create('dl'),controls=create('div');
 const refresh=create('button','स्थिति जाँचें');
 refresh.type='button';refresh.className='gs-action';
 const form=create('form');
 const confirm=create('input');confirm.type='checkbox';confirm.required=true;
 const confirmLabel=create('label','मैंने जानकारी पढ़ी है और इस कार्रवाई की पुष्टि करता/करती हूँ।');
 confirmLabel.prepend(confirm);
 const run=create('button');run.type='submit';run.className='gs-action';
 const fieldset=create('fieldset');
 const inputs={};
 function addField(key,name,type,max){
  const label=create('label',name),input=create('input');input.type=type;input.required=true;
  if(max)input.maxLength=max;
  inputs[key]=input;label.append(input);fieldset.append(label);
 }
 if(role==='verifier'){
  const label=create('label','स्थल का क्षेत्र'),choice=create('select');choice.required=true;
  const placeholder=create('option','चुनें');placeholder.value='';choice.append(placeholder);
  for(const [key,label] of Object.entries(jurisdictions)){const o=create('option',label);o.value=key;choice.append(o);}
  label.append(choice);fieldset.append(label);inputs.jurisdiction=choice;
  addField('authority','अधिकृत साक्ष्य का संदर्भ','text',250);
  addField('digest','साक्ष्य का SHA-256','text',64);inputs.digest.pattern='[0-9a-f]{64}';
  addField('expires','समीक्षा की अंतिम तारीख और समय (इस डिवाइस का समय)','datetime-local');
 }
 form.append(fieldset,confirmLabel,run);
 controls.append(refresh,form);
 target.setAttribute('data-rich-locality-review','');
 target.replaceChildren(heading,status,details,controls);
 const fmt=new Intl.DateTimeFormat('hi-IN',{dateStyle:'medium',timeStyle:'short'});
 const activity={GROWN:'उगाया गया',HARVESTED:'कटाई हुई',MADE:'बनाया गया',PROCESSED:'प्रसंस्करण',PACKED:'पैक हुआ',ASSEMBLED:'संयोजन'};
 function show(){
  details.replaceChildren();
  if(row){
   for(const [name,value] of [
    ['उत्पाद पहचान',row.scope.sku],['मूल स्थल',[row.scope.locality,row.scope.district,row.scope.state].join(', ')],
    ['दर्ज गतिविधि',activity[row.scope.activity]],['स्थल का क्षेत्र',jurisdictions[row.jurisdiction]],
    ['अधिकृत साक्ष्य का संदर्भ',row.authority_reference],['साक्ष्य का SHA-256',row.evidence_sha256],
    ['समीक्षा की अंतिम तारीख',fmt.format(new Date(row.valid_until))],
    ['समीक्षा की स्थिति',row.revoked_at?'रद्द':row.reviewed_at?'मंज़ूर':'मंज़ूरी बाकी'],
   ]) details.append(create('dt',name),create('dd',value));
  }
  const action=pending?.name||(role==='verifier'&&!row?localityRpc.propose:
   role==='operations'&&row&&!row.revoked_at?(row.reviewed_at?localityRpc.revoke:localityRpc.approve):null);
  form.hidden=!action;
  fieldset.hidden=role!=='verifier';
  fieldset.disabled=busy||!!pending||role!=='verifier';
  confirm.disabled=busy;
  run.disabled=busy;
  run.textContent=pending?'वही अनुरोध फिर भेजें':
   action===localityRpc.propose?'प्रस्ताव दर्ज करें':action===localityRpc.approve?'समीक्षा मंज़ूर करें':'समीक्षा रद्द करें';
  refresh.disabled=busy;
 }
 async function invoke(name,args){
  await current();
  need(lane.methods.includes(name)&&enabledRoute(name));
  const result=await callRpc(name,args);
  await current();
  return result;
 }
 async function read(){
  const result=readLocality(await invoke(localityRpc.read,{p_request:m.request}),m.request);
  need(result.scope[role==='verifier'?'verifier':'approver']===actor);
  row=result;
  if(pending&&(pending.name===localityRpc.propose
   ||pending.name===localityRpc.approve&&row.reviewed_at
   ||pending.name===localityRpc.revoke&&row.revoked_at))pending=null;
  status.textContent='सर्वर पर दर्ज स्थिति दिख रही है।';
 }
 async function guarded(task){
  if(busy||!live())return;
  busy=true;show();
  try{await current();await task();}
  catch{
   try{await current();}catch{return;}
   row=null;
   status.textContent=pending?'नतीजा अभी स्पष्ट नहीं है। पहले स्थिति जाँचें। ज़रूरत हो तो वही अनुरोध फिर भेजें।':
    'आवंटित समीक्षा अभी पढ़ी नहीं जा सकी। फिर स्थिति जाँचें।';
  }finally{
   if(live()){busy=false;confirm.checked=false;show();status.focus();}
  }
 }
 refresh.addEventListener('click',()=>void guarded(read));
 form.addEventListener('submit',event=>{
  event.preventDefault();
  if(!confirm.checked||busy||!form.checkValidity())return;
  void guarded(async()=>{
   if(!pending){
    if(role==='verifier'){
     need(!row&&inputs.authority.value.trim()&&Object.hasOwn(jurisdictions,inputs.jurisdiction.value));
     const expires=new Date(inputs.expires.value);
     need(expires.getTime()>Date.now());
     pending={name:localityRpc.propose,args:{p_link:m.supply,p_request:m.request,
      p_jurisdiction:inputs.jurisdiction.value,p_authority:inputs.authority.value.trim(),
      p_evidence_sha256:inputs.digest.value,p_valid_until:expires.toISOString(),p_confirmed:true}};
    }else{
     need(row&&!row.revoked_at);
     pending={name:row.reviewed_at?localityRpc.revoke:localityRpc.approve,args:{p_request:m.request,p_confirmed:true}};
    }
   }
   const ack=await invoke(pending.name,pending.args);
   need(pending.name===localityRpc.propose?ack===m.request:timestamp(ack));
   await read();
  });
 });
 show();
 return {dispose};
}
