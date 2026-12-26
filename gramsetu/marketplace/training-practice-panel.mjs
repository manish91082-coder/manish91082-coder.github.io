import {TRAINING,TRAINING_NOTICE} from './training-content-v1.mjs';
import {createTrainingPractice,roleForTrainingRoute} from './training-practice-engine.mjs';
const node=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
// Local practice panel only. No RPC, storage, credentials, network, or receipt.
export function mountTrainingPractice(host,{path,reviewedPractice=false}={}){
 const role=reviewedPractice===true?roleForTrainingRoute(path):null;
 if(!host||typeof host.replaceChildren!=='function')throw Error('HOST_REQUIRED');
 if(!role){host.replaceChildren(node('h2','अभ्यास अभी उपलब्ध नहीं है'));return {dispose(){host.replaceChildren();}};}
 const course=TRAINING[role],engine=createTrainingPractice(role);
 let i=0,disposed=false,focusOnQuestion=false;
 const render=()=>{
  if(disposed)return;
  const s=engine.snapshot();
  const box=node('section',null,{'class':'gs-training-practice','aria-labelledby':'gs-practice-title'});
  box.append(node('p','स्थानीय अभ्यास · वास्तविक काम बंद',{'class':'practice-badge'}),node('h2',course.title,{id:'gs-practice-title'}),node('p',course.intro),node('p',TRAINING_NOTICE,{class:'practice-notice'}));
  const progress=node('p','प्रयास '+s.attemptNo+' · '+s.answered+' / '+s.total+' सवालों के जवाब',{'aria-live':'polite',class:'practice-progress'});
  box.append(progress);
  if(s.submitted){
   const r=engine.submit(),summary=node('section',null,{'aria-labelledby':'practice-result-title'});
   summary.append(node('h3','अभ्यास का नतीजा',{'id':'practice-result-title',tabindex:'-1'}),node('p',r.score+' / '+r.total+' सही जवाब · जरूरी सुरक्षा सवाल में '+r.criticalMissed+' गलती'));
   summary.append(node('p',r.outcome==='PRACTICE_THRESHOLD_MET'?'अभ्यास का सुझाया स्तर पूरा हुआ। वास्तविक अधिकार नहीं मिला।':'फिर से अभ्यास करें। जरूरी सुरक्षा नियमों पर ध्यान दें।',{'role':'status'}));
   summary.append(node('p','यह अंक सिर्फ इसी खुले अभ्यास में दिख रहे हैं। कोई पहचान सत्यापित नहीं हुई, कोई रिकॉर्ड सर्वर पर नहीं गया।'));
   const list=node('ol');
   for(const f of r.feedback){const item=node('li');item.append(node('strong',(f.correct?'सही — ':'फिर समझें — ')+f.title),node('p',f.explanation));list.append(item);}
   summary.append(list);
   const retry=node('button','फिर अभ्यास करें',{type:'button',class:'practice-primary'});retry.addEventListener('click',()=>{engine.retry();i=0;focusOnQuestion=true;render();});
   summary.append(retry);box.append(summary);host.replaceChildren(box);
   summary.querySelector('h3').focus();return;
  }
  const q=course.questions[i],heading=node('h3','सवाल '+(i+1)+' / '+s.total+': '+q.title,{tabindex:'-1'});
  box.append(heading,node('p',q.situation,{class:'practice-situation'}));
  const details=node('details');details.append(node('summary','नियम समझें'),node('p',q.lesson));box.append(details);
  if(q.critical)box.append(node('p','जरूरी सुरक्षा नियम',{'class':'practice-critical'}));
  const fs=node('fieldset');fs.append(node('legend','आप क्या करेंगे? एक जवाब चुनें।'));
  q.options.forEach((option,index)=>{
   const label=node('label',null,{class:'practice-option'}),radio=node('input',null,{type:'radio',name:'gs-situation-'+q.id,value:String(index)});
   radio.checked=engine.selected(q.id)===index;
   radio.addEventListener('change',()=>{if(disposed)return;const next=engine.answer(q.id,index);progress.textContent='प्रयास '+next.attemptNo+' · '+next.answered+' / '+next.total+' सवालों के जवाब';status.textContent='जवाब चुना गया।';});
   label.append(radio,node('span',option));fs.append(label);
  });
  box.append(fs);
  const status=node('p','',{'role':'status','aria-live':'polite'});box.append(status);
  const actions=node('div',null,{class:'practice-actions'});
  const prev=node('button','पिछला सवाल',{type:'button'});prev.disabled=i===0;prev.addEventListener('click',()=>{i--;focusOnQuestion=true;render();});
  const next=node('button',i===s.total-1?'अभ्यास का नतीजा देखें':'अगला सवाल',{type:'button',class:'practice-primary'});
  next.addEventListener('click',()=>{
   if(disposed)return;
   if(engine.selected(q.id)===null){status.textContent='पहले एक जवाब चुनें।';fs.querySelector('input').focus();return;}
   if(i===s.total-1){try{engine.submit();render();}catch{status.textContent='सभी सवालों के जवाब पूरे करें।';}return;}
   i++;focusOnQuestion=true;render();
  });
  actions.append(prev,next);box.append(actions);
  const discard=node('button','यह प्रयास छोड़कर शुरू करें',{type:'button',class:'practice-secondary'});
  discard.addEventListener('click',()=>{engine.discard();i=0;focusOnQuestion=true;render();});
  box.append(discard,node('p','बंद करने या बदलने पर इस अभ्यास के जवाब सुरक्षित नहीं रहेंगे।'));
  host.replaceChildren(box);
  if(focusOnQuestion){heading.focus();focusOnQuestion=false;}
 };
 render();
 return Object.freeze({dispose(){if(disposed)return;disposed=true;host.replaceChildren();}});
}
