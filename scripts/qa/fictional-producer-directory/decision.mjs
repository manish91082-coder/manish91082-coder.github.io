// Detached C21 synthetic directory demonstration. No I/O, activation or production adapter.
import {types} from 'node:util';
export const SCOPE='C21_FABRICATED_DIRECTORY_ONLY';
const STATE=Object.freeze({commercialState:'INACTIVE',orderability:'NOT_ORDERABLE'});
// Exact two approved fictional tuples. Public values come only from these constants, never arbitrary input.
const APPROVED=Object.freeze([
 Object.freeze({displayName:'काल्पनिक उत्पादक A',registration:'UNREGISTERED',registrationLabel:'अपंजीकृत (काल्पनिक)',product:'काल्पनिक हथकरघा उत्पाद',category:'HANDLOOM',locality:'काल्पनिक ग्राम एक',asOf:'2027-01-01'}),
 Object.freeze({displayName:'काल्पनिक उत्पादक B',registration:'REGISTERED',registrationLabel:'पंजीकृत (काल्पनिक)',product:'काल्पनिक शिल्प उत्पाद',category:'CRAFT',locality:'काल्पनिक ग्राम दो',asOf:'2027-01-01'})
]);
const hold=reason=>Object.freeze({decision:'WITHHELD',reason,...STATE});
const malformed=()=>hold('MALFORMED_FIXTURE');
// Read only own plain data descriptors for the exact approved fields. No input coercion or getters.
function select(object,fields){
 if(object===null||typeof object!=='object'||types.isProxy(object)||Object.getPrototypeOf(object)!==Object.prototype)return null;
 const out=Object.create(null);
 for(const field of fields){
  const desc=Object.getOwnPropertyDescriptor(object,field);
  if(desc&&!Object.hasOwn(desc,'value'))return null;
  out[field]=desc?.value;
 }
 return out;
}
export function decide(r){
 try{
  const x=select(r,['scope','kind','origin','provenance','consent','product','geography','publicFields','registration','displayName']);
  if(!x || x.scope!==SCOPE)return hold('OUT_OF_SCOPE');
  const provenance=select(x.provenance,['kind','asOf']);
  if(!provenance||provenance.kind!=='SYNTHETIC_FIXTURE')return hold('OUT_OF_SCOPE');
  if(x.kind!=='MAKER_REFERENCE'||x.origin==='LOCAL_DRAFT')return hold('PRIVATE_DRAFT_OR_NONREFERENCE');
  if(x.origin!=='SYNTHETIC_SOURCE')return hold('ORIGIN_NOT_REVIEWED');
  if(x.consent!=='EXPLICIT_PUBLIC_SYNTHETIC')return hold('PUBLIC_CONSENT_NOT_ESTABLISHED');
  const product=select(x.product,['label','category','evidence']);
  if(!product||product.evidence!=='VERIFIED_SYNTHETIC')return hold('PRODUCT_EVIDENCE_NOT_ESTABLISHED');
  const geography=select(x.geography,['locality','evidence']);
  if(!geography||geography.evidence!=='VERIFIED_SYNTHETIC')return hold('GEOGRAPHY_UNKNOWN_OR_CONFLICT');
  if(x.publicFields!=='APPROVED_SYNTHETIC')return hold('PUBLIC_FIELDS_NOT_APPROVED');
  if(x.registration!=='REGISTERED'&&x.registration!=='UNREGISTERED')return hold('REGISTRATION_UNKNOWN');
  const tuple=APPROVED.find(a=>x.displayName===a.displayName&&x.registration===a.registration&&product.label===a.product&&product.category===a.category&&geography.locality===a.locality&&provenance.asOf===a.asOf);
  if(!tuple)return hold('INVALID_FIXTURE_PUBLIC_FIELDS');
  return Object.freeze({decision:'VISIBLE_FABRICATED_INACTIVE',publicCard:Object.freeze({
   displayName:tuple.displayName,product:tuple.product,category:tuple.category,locality:tuple.locality,
   registrationLabel:tuple.registrationLabel,sourceLabel:'केवल काल्पनिक परीक्षण स्रोत',evidenceLabel:'उत्पाद, स्थान और सार्वजनिक फ़ील्ड का केवल परीक्षण सत्यापन',
   sourceDate:tuple.asOf,...STATE
  }),...STATE});
 }catch{return malformed()}
}
const empty=()=>Object.freeze({cards:Object.freeze([]),withheldCount:0,status:'SYNTHETIC_INPUT_INVALID'});
export function project(records){
 try{
  if(types.isProxy(records)||!Array.isArray(records)||Object.getPrototypeOf(records)!==Array.prototype)return empty();
  const length=Object.getOwnPropertyDescriptor(records,'length')?.value;
  if(!Number.isInteger(length)||length<0||length>50)return empty();
  const decisions=[];
  for(let i=0;i<length;i++){
   const d=Object.getOwnPropertyDescriptor(records,String(i));
   if(!d||!Object.hasOwn(d,'value'))return empty();
   decisions.push(decide(d.value));
  }
  const cards=decisions.filter(x=>x.decision==='VISIBLE_FABRICATED_INACTIVE').map(x=>x.publicCard);
  // Each approved fictional tuple has a distinct fixed display name.
  if(new Set(cards.map(card=>card.displayName)).size!==cards.length)return empty();
  return Object.freeze({cards:Object.freeze(cards),withheldCount:decisions.length-cards.length,status:cards.length?'SYNTHETIC_ONLY':'EMPTY_SYNTHETIC_ONLY'});
 }catch{return empty()}
}
// Separate private mock decision: no endpoint, write, real registration, public card mutation or activation.
export function simulatePrivateClaimIntent(record,intent){
 if(intent!=='SIMULATED_PRIVATE_INTENT_ONLY')return hold('CLAIM_INTENT_NOT_ELIGIBLE');
 const result=decide(record);
 if(result.decision!=='VISIBLE_FABRICATED_INACTIVE')return hold('CLAIM_INTENT_NOT_ELIGIBLE');
 return Object.freeze({decision:'PRIVATE_INTENT_PENDING_REVIEW',stored:false,reviewed:false,...STATE});
}
