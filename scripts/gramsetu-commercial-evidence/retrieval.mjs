// Server-only retrieval port. This module never accepts storage keys, URLs,
// credentials, or reviewer identity from caller input. No provider I/O here.
import {createHash,timingSafeEqual} from "node:crypto";
import {TextDecoder} from "node:util";
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const SHA=/^[0-9a-f]{64}$/;
const IMAGE_MIME=new Set(["image/png","image/jpeg","image/webp"]);
const KINDS=new Set(["MANIFEST","ORIGIN","MEDIA","RIGHTS","COMPLIANCE"]);
const MAX_TOTAL=12*1024*1024,MAX_TEXT=256000,MAX_IMAGE=8*1024*1024;
class RetrievalDenied extends Error{constructor(){super("commercial_evidence_unavailable");this.name="RetrievalDenied";}}
const deny=()=>{throw new RetrievalDenied();};
function inspect(result,draftId,manifestId){
 if(!result||result.draftId!==draftId||result.manifestId!==manifestId||!Array.isArray(result.artifacts)||result.artifacts.length<5||result.artifacts.length>14)deny();
 let total=0;const seen=new Set(),keys=new Set(),normalized=[];
 for(const x of result.artifacts){
  if(!x||!KINDS.has(x.kind)||!SHA.test(x.sha256||"")||typeof x.complianceType!=="string"||typeof x.logicalKey!=="string"||
   !x.logicalKey.startsWith("catalogue-evidence/"+manifestId+"/")||! /^[A-Za-z0-9_-]{1,100}$/.test(x.logicalKey.slice(("catalogue-evidence/"+manifestId+"/").length))||
   !Number.isSafeInteger(x.byteCount)||x.byteCount<1)deny();
  if(x.kind==="COMPLIANCE"? !x.complianceType.trim()||x.complianceType.length>80||["__proto__","constructor","prototype"].includes(x.complianceType):x.complianceType!=="")deny();
  if(x.kind==="MEDIA"? !IMAGE_MIME.has(x.mimeType)||x.byteCount>MAX_IMAGE:x.mimeType!=="text/plain"||x.byteCount>MAX_TEXT)deny();
  total+=x.byteCount;if(total>MAX_TOTAL)deny();
  const label=x.kind+":"+x.complianceType;if(seen.has(label)||keys.has(x.logicalKey))deny();seen.add(label);keys.add(x.logicalKey);
  normalized.push({kind:x.kind,complianceType:x.complianceType,logicalKey:x.logicalKey,sha256:x.sha256,mimeType:x.mimeType,byteCount:x.byteCount});
 }
 for(const kind of ["MANIFEST","ORIGIN","MEDIA","RIGHTS"])if(!seen.has(kind+":"))deny();
 return normalized.sort((a,b)=>a.kind.localeCompare(b.kind)||a.complianceType.localeCompare(b.complianceType));
}
function imageSignature(bytes,mime){
 return mime==="image/png"?bytes.length>=8&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):
 mime==="image/jpeg"?bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255:
 mime==="image/webp"?bytes.length>=12&&bytes.toString("ascii",0,4)==="RIFF"&&bytes.toString("ascii",8,12)==="WEBP":false;
}
function verifiedBytes(data,descriptor){
 // Private adapter is required to stop at maxBytes before allocating. Reject
 // malformed/oversized responses defensively; never follow a returned URL.
 if((!Buffer.isBuffer(data)&&!(data instanceof Uint8Array))||data.byteLength!==descriptor.byteCount)deny();
 const bytes=Buffer.from(data);
 const observed=createHash("sha256").update(bytes).digest();
 if(!timingSafeEqual(observed,Buffer.from(descriptor.sha256,"hex")))deny();
 return bytes;
}
/**
 * auth.verifyReviewer(requestContext) must independently verify current managed
 * provider session and return canonical {userId}. db.authorizeReviewArtifacts
 * invokes only the 0169 server role. storage.getBytes(logicalKey,maxBytes) is an
 * injected, bounded private storage adapter. No default filesystem/network.
 */
export function createCatalogueEvidenceRetrieval({auth,db,storage}={}){
 if(typeof auth?.verifyReviewer!=="function"||typeof db?.authorizeReviewArtifacts!=="function"||typeof storage?.getBytes!=="function")throw new TypeError("commercial_evidence_runtime_unconfigured");
 return async function retrieve(requestContext,input){
  try{
   if(!input||Object.keys(input).sort().join(",")!=="draftId,manifestId"||!UUID.test(input.draftId||"")||!UUID.test(input.manifestId||""))deny();
   const {draftId,manifestId}=input;
   const identity=await auth.verifyReviewer(requestContext);
   if(!UUID.test(identity?.userId||""))deny();
   const authorize=async()=>inspect(await db.authorizeReviewArtifacts(identity.userId,draftId,manifestId),draftId,manifestId);
   const descriptors=await authorize();
   const result={manifestText:null,originText:null,rightsText:null,complianceTexts:Object.create(null),mediaBase64:null,mediaType:null};
   // Sequential bounded reads; no prefetch, retries or external fallback.
   for(const descriptor of descriptors){
    const bytes=verifiedBytes(await storage.getBytes(descriptor.logicalKey,descriptor.byteCount),descriptor);
    if(descriptor.kind==="MEDIA"){
     if(!imageSignature(bytes,descriptor.mimeType))deny();
     result.mediaBase64=bytes.toString("base64");result.mediaType=descriptor.mimeType;
    }else{
     const text=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes);
     if(!text.trim())deny();
     if(descriptor.kind==="MANIFEST")result.manifestText=text;
     else if(descriptor.kind==="ORIGIN")result.originText=text;
     else if(descriptor.kind==="RIGHTS")result.rightsText=text;
     else result.complianceTexts[descriptor.complianceType]=text;
    }
   }
   // Re-verify identity and exact authorization after storage reads, immediately
   // before returning private artifacts. Caller must use no-store response.
   const current=await auth.verifyReviewer(requestContext);
   if(current?.userId!==identity.userId||JSON.stringify(await authorize())!==JSON.stringify(descriptors))deny();
   return result;
  }catch{deny();}
 };
}
