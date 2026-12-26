import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createEvidenceIntakeHttp,createEvidenceIntakeDb} from "./intake-http.mjs";
const owner="11111111-1111-1111-1111-111111111111",other="22222222-2222-2222-2222-222222222222",intent="33333333-3333-3333-3333-333333333333",receipt="44444444-4444-4444-4444-444444444444",origin="https://qa.invalid",path="/api/gramsetu/commercial/private-evidence/"+intent;
const bytes=Buffer.from("%PDF-1.7\nQA only"),sha256=createHash("sha256").update(bytes).digest("hex");
function setup(){
 let stored,committed=false,puts=0,authCalls=0;
 const auth={verifyApplicant:async r=>{authCalls++;return {userId:r.headers.get("authorization")==="Bearer qa-owner"?owner:other};}};
 const db={authorizeUpload:async(user,id)=>{if(user!==owner||id!==intent)throw Error("denied");return {intentId:intent,logicalKey:"private-evidence-intake/"+intent,byteCount:bytes.length,mimeType:"application/pdf",sha256,status:committed?"PENDING_REVIEW":"AWAITING_PRIVATE_UPLOAD",receiptId:committed?receipt:null};},commitUpload:async()=>{committed=true;return {intentId:intent,receiptId:receipt,status:"PENDING_REVIEW",receivedAt:"2026-12-24T12:00:00Z"};}};
 const storage={putIfAbsent:async(_,b)=>{puts++;stored=b;return {status:"STORED"};},getBytes:async()=>stored};
 let allowed=true;const handler=createEvidenceIntakeHttp({origin,auth,db,storage,rateLimit:async()=>allowed});
 const request=(opts={})=>new Request(origin+path+(opts.suffix||""),{method:"POST",headers:{origin,"authorization":"Bearer qa-owner","content-type":"application/pdf",...opts.headers},body:opts.body||bytes,duplex:"half"});
 return {handler,request,stats:()=>({puts,committed,authCalls}),denyRate:()=>allowed=false};
}
test("bounded exact upload and immutable replay",async()=>{const x=setup();let r=await x.handler(x.request());assert.equal(r.status,200);assert.deepEqual(await r.json(),{intentId:intent,receiptId:receipt,status:"PENDING_REVIEW",receivedAt:"2026-12-24T12:00:00Z"});r=await x.handler(x.request());assert.equal(r.status,200);assert.equal(x.stats().puts,1);});
test("cross origin, foreign identity, route, MIME, rate denied",async()=>{const x=setup();for(const opts of [{headers:{origin:"https://evil.invalid"}},{headers:{authorization:"Bearer foreign"}},{suffix:"?x=1"},{headers:{"content-type":"text/html"}}])assert.equal((await x.handler(x.request(opts))).status,403);x.denyRate();assert.equal((await x.handler(x.request())).status,429);assert.equal(x.stats().puts,0);});
test("declared oversize and streamed excess denied before storage",async()=>{const x=setup();assert.equal((await x.handler(x.request({headers:{"content-length":"8388609"}}))).status,413);let stream=new ReadableStream({start(c){c.enqueue(bytes);c.enqueue(Buffer.from("extra"));c.close();}});assert.equal((await x.handler(x.request({body:stream}))).status,413);assert.equal(x.stats().puts,0);});
test("restricted adapter uses parameterized exact functions",async()=>{const calls=[];const d=createEvidenceIntakeDb({query:async(s,p)=>{calls.push([s,p]);return {rows:[{result:{ok:true}}]};}});await d.authorizeUpload(owner,intent);await d.commitUpload(owner,intent,sha256,"application/pdf",bytes.length);assert.match(calls[0][0],/authorize_upload\(\$1::uuid,\$2::uuid\)/);assert.deepEqual(calls[0][1],[owner,intent]);assert.deepEqual(calls[1][1],[owner,intent,sha256,"application/pdf",bytes.length]);});
