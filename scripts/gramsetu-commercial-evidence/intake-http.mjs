// Fetch transport for the private 0184 intake; no deployment/storage credentials.
import {createPrivateEvidenceIntake} from "./intake.mjs";
const ID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const PATH=/^\/api\/gramsetu\/commercial\/private-evidence\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;
const TYPES=new Set(["image/png","image/jpeg","image/webp","application/pdf"]),MAX=8*1024*1024;
const response=(status,body={error:"PRIVATE_UPLOAD_UNAVAILABLE"})=>Response.json(body,{status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
export function createEvidenceIntakeDb({query}={}){
 if(typeof query!=="function")throw TypeError("restricted_query_required");
 const one=async(sql,args)=>{const r=await query(sql,args);if(r?.rows?.length!==1)throw Error("private_upload_unavailable");return r.rows[0].result;};
 return {
  authorizeUpload:(owner,id)=>one("SELECT gramsetu_evidence_intake_runtime.authorize_upload($1::uuid,$2::uuid) AS result",[owner,id]),
  commitUpload:(owner,id,sha,mime,count)=>one("SELECT gramsetu_evidence_intake_runtime.commit_upload($1::uuid,$2::uuid,$3::text,$4::text,$5::integer) AS result",[owner,id,sha,mime,count])
 };
}
export function createEvidenceIntakeHttp({origin,auth,db,storage,rateLimit}={}){
 if(typeof origin!=="string"||new URL(origin).origin!==origin||!origin.startsWith("https://")||typeof rateLimit!=="function")throw TypeError("private_upload_host_unconfigured");
 const intake=createPrivateEvidenceIntake({auth,db,storage});
 return async request=>{
  let reader;
  try{
   const url=new URL(request.url), match=PATH.exec(url.pathname),mime=request.headers.get("content-type"), rawLength=request.headers.get("content-length");
   if(request.method!=="POST"||url.origin!==origin||url.search||!match||request.headers.get("origin")!==origin||request.headers.get("sec-fetch-site")==="cross-site"||
      !TYPES.has(mime)||request.headers.get("content-encoding")||!request.body)return response(403);
   if(rawLength!==null&&(!/^[1-9][0-9]{0,7}$/.test(rawLength)||Number(rawLength)>MAX))return response(413);
   const identity=await auth.verifyApplicant(request);
   if(!ID.test(identity?.userId||""))return response(403);
   if(await rateLimit({actorId:identity.userId,intentId:match[1]})!==true)return response(429);
   const descriptor=await db.authorizeUpload(identity.userId,match[1]);
   const size=descriptor?.byteCount;
   if(descriptor?.intentId!==match[1]||descriptor?.mimeType!==mime||!Number.isSafeInteger(size)||size<1||size>MAX||rawLength!==null&&Number(rawLength)!==size)return response(400);
   // Bound total bytes before retaining/copying any chunk. Content-Length is advisory only.
   reader=request.body.getReader();let count=0;const chunks=[];
   while(true){const {done,value}=await reader.read();if(done)break;
    if(!(value instanceof Uint8Array)||count+value.byteLength>size){await reader.cancel();return response(413);}
    count+=value.byteLength;chunks.push(Buffer.from(value));
   }
   if(count!==size)return response(400);
   const result=await intake(request,{intentId:match[1]},Buffer.concat(chunks,count));
   return response(200,result);
  }catch{return response(403);}finally{if(reader)try{await reader.cancel();}catch{}}
 };
}
