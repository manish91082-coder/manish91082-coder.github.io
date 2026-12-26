// Server-only private intake. No external storage implementation, URLs,
// credentials, OCR, public access, or verification claim.
import {createHash,timingSafeEqual} from "node:crypto";
const ID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const SHA=/^[a-f0-9]{64}$/;
const MIME=new Set(["image/png","image/jpeg","image/webp","application/pdf"]);
const MAX=8*1024*1024;
const deny=()=>{throw Error("commercial_private_upload_unavailable");};
function inspect(x,id){
 if(!x||x.intentId!==id||x.logicalKey!=="private-evidence-intake/"+id||!MIME.has(x.mimeType)||!SHA.test(x.sha256||"")||
 !Number.isSafeInteger(x.byteCount)||x.byteCount<1||x.byteCount>MAX||!["AWAITING_PRIVATE_UPLOAD","PENDING_REVIEW"].includes(x.status)||
 (x.receiptId!=null&&!ID.test(x.receiptId))||(x.status==="PENDING_REVIEW")!==Boolean(x.receiptId))deny();
 return {intentId:x.intentId,logicalKey:x.logicalKey,mimeType:x.mimeType,byteCount:x.byteCount,sha256:x.sha256,receiptId:x.receiptId??null,status:x.status};
}
function signature(b,mime){
 if(mime==="image/png")return b.length>=8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 if(mime==="image/jpeg")return b.length>=4&&b[0]===255&&b[1]===216&&b[2]===255&&b[b.length-2]===255&&b[b.length-1]===217;
 if(mime==="image/webp")return b.length>=12&&b.toString("ascii",0,4)==="RIFF"&&b.toString("ascii",8,12)==="WEBP"&&b.readUInt32LE(4)+8===b.length;
 // Quarantine PDF, never parse/render as trusted evidence. Header only is
 // format screening, not malware validation or document verification.
 if(mime==="application/pdf")return b.length>=8&&/^%PDF-[12]\.\d/.test(b.toString("ascii",0,8));
 return false;
}
function exactBytes(bytes,d){
 if((!Buffer.isBuffer(bytes)&&!(bytes instanceof Uint8Array))||bytes.byteLength!==d.byteCount)deny();
 const b=Buffer.from(bytes),actual=createHash("sha256").update(b).digest();
 if(!timingSafeEqual(actual,Buffer.from(d.sha256,"hex"))||!signature(b,d.mimeType))deny();
 return b;
}
/**
 * Host authenticates secure same-origin session/CSRF and passes raw bounded
 * bytes, never filenames, storage key, URL, reviewer or user ID supplied by client.
 * storage.putIfAbsent(key,bytes,{mimeType,sha256,byteCount,private:true})
 * must create private quarantined immutable object, never overwrite; returns
 * {status:"STORED"|"EXISTS"}. getBytes verifies exact stored bytes before receipt.
 */
export function createPrivateEvidenceIntake({auth,db,storage}={}){
 if(typeof auth?.verifyApplicant!=="function"||typeof db?.authorizeUpload!=="function"||typeof db?.commitUpload!=="function"||
 typeof storage?.putIfAbsent!=="function"||typeof storage?.getBytes!=="function")throw TypeError("commercial_private_upload_runtime_unconfigured");
 return async function upload(requestContext,input,bytes){
  try{
   if(!input||Object.keys(input).sort().join(",")!=="intentId"||!ID.test(input.intentId||"")||
   (!Buffer.isBuffer(bytes)&&!(bytes instanceof Uint8Array))||bytes.byteLength<1||bytes.byteLength>MAX)deny();
   const id=input.intentId,identity=await auth.verifyApplicant(requestContext);if(!ID.test(identity?.userId||""))deny();
   const author=async()=>inspect(await db.authorizeUpload(identity.userId,id),id);
   let d=await author();const expected=exactBytes(bytes,d);
   if(d.status==="AWAITING_PRIVATE_UPLOAD"){
    const put=await storage.putIfAbsent(d.logicalKey,expected,{mimeType:d.mimeType,sha256:d.sha256,byteCount:d.byteCount,private:true});
    if(!["STORED","EXISTS"].includes(put?.status))deny();
   }
   // No blind overwrite, no trust from storage response metadata alone.
   exactBytes(await storage.getBytes(d.logicalKey,d.byteCount),d);
   const current=await auth.verifyApplicant(requestContext);if(current?.userId!==identity.userId)deny();
   const second=await author();
   if(second.logicalKey!==d.logicalKey||second.byteCount!==d.byteCount||second.mimeType!==d.mimeType||second.sha256!==d.sha256)deny();
   d=second;
   const r=await db.commitUpload(identity.userId,id,d.sha256,d.mimeType,d.byteCount);
   if(!r||r.intentId!==id||!ID.test(r.receiptId||"")||r.status!=="PENDING_REVIEW"||typeof r.receivedAt!=="string"||!Number.isFinite(Date.parse(r.receivedAt))||d.receiptId&&r.receiptId!==d.receiptId)deny();
   return {intentId:id,receiptId:r.receiptId,status:"PENDING_REVIEW",receivedAt:r.receivedAt};
  }catch{deny();}
 };
}
