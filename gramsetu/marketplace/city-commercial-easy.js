// An explicitly chosen, temporary presentation mode. No access to private DOM text,
// account state, catalogue contents, recording, requests or persistent storage.
import {readWithLocalHindiVoice} from './local-hindi-speech.js';

const PUBLIC_GUIDE='सामान देखने के लिए पिन कोड डालें। सामान खोजें दबाएँ। दाम, पैक और लेने की जगह देखें। मेरा थैला बटन चुना सामान दिखाता है। अपने ऑर्डर मेरा ऑर्डर बटन से देखें। परेशानी हो तो मदद चुनें। ऑर्डर और भुगतान की पुष्टि आप खुद करें।';
const VOICE_HINT='आवाज़ तभी चलेगी जब इस डिवाइस में स्थानीय हिंदी आवाज़ उपलब्ध हो।';
const VOICE_UNAVAILABLE='स्थानीय हिंदी आवाज़ अभी उपलब्ध नहीं है। ऊपर की मदद पढ़ें।';
const TEST_WARNING='यह नियंत्रित परीक्षण है। असली पैसा या सामान नहीं। ';
function element(tag,text,attributes={}){
 const node=document.createElement(tag);node.textContent=text;
 for(const [key,val] of Object.entries(attributes))node.setAttribute(key,val);
 return node;
}
export function mountCityCommercialEasyMode(root,{testMode=false}={}){
 const header=root?.querySelector('.site-header');if(!header||header.querySelector('[data-commercial-easy-toggle]'))return;
 const toolbar=root.querySelector('.header-main');if(!toolbar)return;
 const toggle=element('button','आसान हिंदी',{type:'button',class:'gs-action','aria-pressed':'false','aria-controls':'gs-commercial-easy-guide','data-commercial-easy-toggle':''});
 const guide=element('section','',{id:'gs-commercial-easy-guide','aria-label':'आसान हिंदी में मदद',class:'gs-easy-guide',hidden:''});
 const heading=element('h2','आइए, अपना काम चुनें');
 const copy=element('p','चित्र वाले बटन चुनें। पिन डालकर सामान खोजें। दाम और लेने की जगह देखकर ही खरीद तय करें।');
 const dictation=element('p','बोलकर लिखना हो तो सिर्फ़ अपने डिवाइस का ऑफ़लाइन हिंदी कीबोर्ड इस्तेमाल करें, यदि उपलब्ध हो। ऑफ़लाइन होने की पुष्टि न हो तो टाइप करें। पासवर्ड, बैंक और निजी जानकारी बोलकर न भरें। ग्रामसेतु यहाँ माइक्रोफ़ोन चालू नहीं करता।');
 const speak=element('button','मदद सुनें (ऑफ़लाइन हिंदी)',{type:'button',class:'gs-action'});
 const stop=element('button','आवाज़ रोकें',{type:'button',class:'gs-action',disabled:''});
 const status=element('p',VOICE_HINT,{role:'status','aria-live':'polite',class:'gs-easy-status'});
 const dictationDetails=element('details','');
 dictationDetails.append(element('summary','बोलकर लिखने की सुरक्षित मदद'),dictation);
 guide.append(heading,copy,speak,stop,dictationDetails,status);toolbar.append(toggle);header.after(guide);
 let active=false, generation=0;
 function finish(){
  const restoreFocus=document.activeElement===stop;
  active=false;stop.disabled=true;speak.disabled=false;
  if(restoreFocus)speak.focus();
 }
 function cancel(){
  generation++;
  if(active){try{window.speechSynthesis?.cancel()}catch{}}
  finish();
 }
 function setMode(enabled){
  root.classList.toggle('gs-easy-mode',enabled);guide.hidden=!enabled;
  toggle.setAttribute('aria-pressed',String(enabled));
  if(!enabled)cancel();
  status.textContent=VOICE_HINT;
 }
 toggle.addEventListener('click',()=>setMode(toggle.getAttribute('aria-pressed')!=='true'));
 speak.addEventListener('click',()=>{
  cancel();const token=++generation;
  try{
   active=true;
   const ok=readWithLocalHindiVoice((testMode?TEST_WARNING:'')+PUBLIC_GUIDE,event=>{
    if(token!==generation)return;
    finish();
    status.textContent=event?.type==='error'?VOICE_UNAVAILABLE:'आवाज़ पूरी हुई।';
   });
   if(!ok){finish();status.textContent='स्थानीय हिंदी आवाज़ नहीं मिली। ऊपर की मदद पढ़ें। ऑनलाइन आवाज़ नहीं चलाई जाएगी।';return;}
   if(active){
    const moveFocus=document.activeElement===speak;
    stop.disabled=false;
    if(moveFocus)stop.focus();
    speak.disabled=true;
    status.textContent='स्थानीय हिंदी मदद चल रही है।';
   }
  }catch{finish();status.textContent=VOICE_UNAVAILABLE;}
 });
 stop.addEventListener('click',()=>{cancel();status.textContent='आवाज़ रोक दी गई।';});
 window.addEventListener('hashchange',()=>{cancel();status.textContent=VOICE_HINT;});
 window.addEventListener('pagehide',cancel,{once:true});
}
