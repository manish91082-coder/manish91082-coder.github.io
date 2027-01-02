import {SCOPE} from './decision.mjs';
// All data are manufactured strings, no actual producer, source identity, address or contacts.
const row=(letter,registration)=>({scope:SCOPE,kind:'MAKER_REFERENCE',origin:'SYNTHETIC_SOURCE',
 displayName:`काल्पनिक उत्पादक ${letter}`,registration,
 product:{label:registration==='REGISTERED'?'काल्पनिक शिल्प उत्पाद':'काल्पनिक हथकरघा उत्पाद',category:registration==='REGISTERED'?'CRAFT':'HANDLOOM',evidence:'VERIFIED_SYNTHETIC'},
 geography:{locality:registration==='REGISTERED'?'काल्पनिक ग्राम दो':'काल्पनिक ग्राम एक',evidence:'VERIFIED_SYNTHETIC'},
 provenance:{kind:'SYNTHETIC_FIXTURE',asOf:'2027-01-01'},consent:'EXPLICIT_PUBLIC_SYNTHETIC',publicFields:'APPROVED_SYNTHETIC',
 internalReference:'FICTIONAL_PRIVATE_REFERENCE',contact:'FICTIONAL_PRIVATE_CONTACT',evidenceRaw:'FICTIONAL_PRIVATE_EVIDENCE',price:'FICTIONAL_PRIVATE_PRICE',stock:'FICTIONAL_PRIVATE_STOCK',orderability:'ORDERABLE',commercialState:'ACTIVE'});
export const A=row('A','UNREGISTERED');
export const B=row('B','REGISTERED');
export const C={...row('C','UNREGISTERED'),consent:'NOT_CAPTURED'};
export const D={...row('D','REGISTERED'),geography:{locality:'काल्पनिक ग्राम दो',evidence:'CONFLICTING'}};
export const E={...row('E','UNREGISTERED'),origin:'LOCAL_DRAFT'};
export const fixtures=Object.freeze([A,B,C,D,E]);
