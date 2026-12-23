import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createCatalogueEvidenceRetrieval} from "./retrieval.mjs";
import {createCommercialEvidenceHandler} from "./http.mjs";
const D="11111111-1111-4111-8111-111111111111",M="22222222-2222-4222-8222-222222222222",U="33333333-3333-4333-8333-333333333333";
const sha=b=>createHash("sha256").update(b).digest("hex");
function fixture(){
 const byteMap=new Map();
 const bytes=[["MANIFEST","",Buffer.from("QA manifest"),"text/plain"],["ORIGIN","",Buffer.from("QA origin"),"text/plain"],
 ["RIGHTS","",Buffer.from("QA rights"),"text/plain"],["COMPLIANCE","QA_ART",Buffer.from("QA compliance"),"text/plain"],
 ["MEDIA","",Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGMUS0lhYGBgYmBgYGBgAAAKRADiZOxTEQAAAABJRU5ErkJggg==","base64"),"image/png"]];
 const artifacts=bytes.map(([kind,complianceType,body,mimeType])=>{const logicalKey="catalogue-evidence/"+M+"/"+kind;byteMap.set(logicalKey,body);return {kind,complianceType,logicalKey,sha256:sha(body),mimeType,byteCount:body.length};});
 const state={auth:0,db:0,reads:[],identity:U,descriptors:{draftId:D,manifestId:M,artifacts}};
 const ports={auth:{verifyReviewer:async()=>{state.auth++;return {userId:state.identity};}},db:{authorizeReviewArtifacts:async(user,draft,manifest)=>{state.db++;assert.deepEqual([user,draft,manifest],[U,D,M]);return structuredClone(state.descriptors);}},storage:{getBytes:async(key,max)=>{state.reads.push(key);assert.equal(max,byteMap.get(key).length);return byteMap.get(key);}}};
 return {state,ports,byteMap};
}
test("exact authorized evidence: two authorization reads, all byte hashes verified, no locator or secret returned",async()=>{
 const {state,ports}=fixture();
 const out=await createCatalogueEvidenceRetrieval(ports)({}, {draftId:D,manifestId:M});
 assert.equal(out.originText,"QA origin");assert.equal(out.manifestText,"QA manifest");assert.equal(out.rightsText,"QA rights");assert.equal(out.complianceTexts.QA_ART,"QA compliance");assert.equal(out.mediaType,"image/png");
 assert.equal(state.auth,2);assert.equal(state.db,2);assert.equal(state.reads.length,5);
 assert(!JSON.stringify(out).includes("catalogue-evidence/"));assert(!JSON.stringify(out).includes("sha256"));assert(!JSON.stringify(out).includes(U));
});
test("reject caller storage keys, identity input, unverified caller or foreign scope before any read",async()=>{
 for(const input of [{draftId:D,manifestId:M,logicalKey:"secret"},{draftId:D,manifestId:M,userId:U},{draftId:"bad",manifestId:M}]){
  const {state,ports}=fixture();await assert.rejects(createCatalogueEvidenceRetrieval(ports)({},input),/commercial_evidence_unavailable/);assert.equal(state.reads.length,0);
 }
 const {state,ports}=fixture();state.identity=null;await assert.rejects(createCatalogueEvidenceRetrieval(ports)({}, {draftId:D,manifestId:M}),/commercial_evidence_unavailable/);assert.equal(state.db,0);
});
test("reject path traversal/URL/foreign manifest, duplicate, unsupported MIME, malformed/oversized descriptors",async()=>{
 for(const mutate of [
  a=>a[0].logicalKey="https://private.example/x",a=>a[0].logicalKey="catalogue-evidence/"+M+"/../secret",
  a=>a[0].logicalKey="catalogue-evidence/"+D+"/private",a=>a[0].mimeType="text/html",
  a=>a[0].byteCount=256001,a=>a.push(structuredClone(a[0])),a=>a.pop(),a=>a[3].complianceType="__proto__"
 ]){const {state,ports}=fixture();mutate(state.descriptors.artifacts);await assert.rejects(createCatalogueEvidenceRetrieval(ports)({}, {draftId:D,manifestId:M}),/commercial_evidence_unavailable/);assert.equal(state.reads.length,0);}
});
test("reject hash mismatch, short/long bytes, non-binary response, invalid UTF8 or image signature",async()=>{
 for(const bad of [Buffer.from("bad"),Buffer.alloc(11),{url:"https://private.example/secret"}]){
  const {ports}=fixture();ports.storage.getBytes=async()=>bad;
  await assert.rejects(createCatalogueEvidenceRetrieval(ports)({}, {draftId:D,manifestId:M}),/commercial_evidence_unavailable/);
 }
 for(const [kind,bytes] of [["ORIGIN",Buffer.from([255,254])],["MEDIA",Buffer.from("not an image")]]){
  const {state,ports,byteMap}=fixture();const a=state.descriptors.artifacts.find(x=>x.kind===kind);byteMap.set(a.logicalKey,bytes);a.byteCount=bytes.length;a.sha256=sha(bytes);
  await assert.rejects(createCatalogueEvidenceRetrieval(ports)({}, {draftId:D,manifestId:M}),/commercial_evidence_unavailable/);
 }
});
test("late authorization revoke or identity change prevents any evidence response",async()=>{
 for(const kind of ["deny","change","identity"]){
  const {state,ports}=fixture();const original=ports.db.authorizeReviewArtifacts;const verify=ports.auth.verifyReviewer;
  if(kind==="identity")ports.auth.verifyReviewer=async()=>state.auth>=1?{userId:D}:verify();
  else ports.db.authorizeReviewArtifacts=async(...args)=>{if(state.db>=1){if(kind==="deny")throw Error("private key or provider failure");state.descriptors.artifacts[0].sha256="0".repeat(64);}return original(...args);};
  await assert.rejects(createCatalogueEvidenceRetrieval(ports)({}, {draftId:D,manifestId:M}),/commercial_evidence_unavailable/);
 }
});

test("HTTP requires exact same-origin verified bearer, no-store response, no private locator",async()=>{const {state,ports}=fixture();const origin="https://evidence-fixture.invalid";let active=true;
const handler=createCommercialEvidenceHandler({enabled:true,origin,auth:{verifySession:async()=>active?{verified:true,active:true,userId:U}:null},storage:ports.storage,runCommitted:async(sql,args)=>{assert.equal(sql,"SELECT gramsetu_catalogue_evidence_runtime.authorize_review_artifacts($1::uuid,$2::uuid,$3::uuid) AS value");return {rows:[{value:await ports.db.authorizeReviewArtifacts(...args)}]};},limitRequest:async()=>({allowed:true})});
const req=(body={draftId:D,manifestId:M},from=origin)=>new Request(origin+"/api/gramsetu/evidence/review",{method:"POST",headers:{Origin:from,"Content-Type":"application/json",Authorization:"Bearer fake-test-bearer-12345"},body:JSON.stringify(body)});
const denied=await handler(req({draftId:D,manifestId:M,logicalKey:"private"}));assert.equal(denied.status,403);assert.equal(state.reads.length,0);
assert.equal((await handler(req({draftId:D,manifestId:M},"https://wrong.invalid"))).status,403);
const ok=await handler(req());assert.equal(ok.status,200);assert.equal(ok.headers.get("cache-control"),"private, no-store");const data=await ok.json();assert.equal(data.originText,"QA origin");assert.ok(!JSON.stringify(data).includes("catalogue-evidence/"));assert.equal(state.db,2);
active=false;assert.equal((await handler(req())).status,401);assert.equal(state.db,2);
});
