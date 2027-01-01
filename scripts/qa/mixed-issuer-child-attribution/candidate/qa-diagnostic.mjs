// Detached TEST-only fixed phase attribution; no raw stderr, IDs, data, paths or messages.
import {writeSync} from 'node:fs';
const PHASES=Object.freeze(['STARTUP','CLAIM','CLOSE']);
const CLASSES=Object.freeze(['ERROR','TYPE_ERROR','RANGE_ERROR','REFERENCE_ERROR','SYNTAX_ERROR','ASSERTION_ERROR','UNKNOWN']);
const CODES=Object.freeze(['ERR_SQLITE_ERROR','SQLITE_BUSY','SQLITE_LOCKED','SQLITE_CANTOPEN','ENOENT','EEXIST','EPERM','EACCES','ETIMEDOUT','EBUSY','ERR_INVALID_ARG_TYPE','UNKNOWN']);
const PREFIX='GS_MIXED_QA_ERROR';
const own=(obj,key)=>{const d=Object.getOwnPropertyDescriptor(obj,key);return d&&Object.hasOwn(d,'value')?d.value:undefined};
function category(error){
 try{
  if(error===null||(typeof error!=='object'&&typeof error!=='function'))return ['UNKNOWN','UNKNOWN'];
  const c=own(error,'code');
  let kind=c==='ERR_ASSERTION'?'ASSERTION_ERROR':error instanceof TypeError?'TYPE_ERROR':error instanceof RangeError?'RANGE_ERROR':error instanceof ReferenceError?'REFERENCE_ERROR':error instanceof SyntaxError?'SYNTAX_ERROR':error instanceof Error?'ERROR':'UNKNOWN';
  let code=CODES.includes(c)?c:'UNKNOWN';
  if(c==='ERR_SQLITE_ERROR'){
   const n=own(error,'errcode');
   if(n===5)code='SQLITE_BUSY';else if(n===6)code='SQLITE_LOCKED';else if(n===14)code='SQLITE_CANTOPEN';
  }
  return [kind,code];
 }catch{return ['UNKNOWN','UNKNOWN']}
}
// Dedicated fd3; raw runtime stderr is never consumed as diagnostic evidence. Nonthrowing sink.
export function reportPhase(phase,error,sink=line=>writeSync(3,line)){
 try{if(!PHASES.includes(phase))return;const [kind,code]=category(error);sink(`${PREFIX} ${phase} ${kind} ${code}\n`)}catch{/* diagnostic only */}
}
export function makeDiagnosticParser(){
 let partial='',overflow=false;const records=[];
 const allowed=line=>{const [tag,phase,kind,code,...rest]=line.split(' ');return tag===PREFIX&&rest.length===0&&PHASES.includes(phase)&&CLASSES.includes(kind)&&CODES.includes(code)};
 function finish(){if(!overflow&&allowed(partial)&&records.length<3&&!records.includes(partial))records.push(partial);partial='';overflow=false}
 return Object.freeze({consume(chunk){try{for(const c of String(chunk)){if(c==='\n'){finish();continue}if(overflow)continue;if(partial.length>=96){overflow=true;partial='';continue}partial+=c}}catch{/* parser is diagnostic only */}},summary(){return records.length?records.join(' | '):'GS_MIXED_QA_ERROR UNKNOWN UNKNOWN UNKNOWN'}});
}
