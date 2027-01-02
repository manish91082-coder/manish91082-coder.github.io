import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createPrivateEvidenceIntake} from "./intake.mjs";
const U="11111111-1111-4111-8111-111111111111",I="22222222-2222-4222-8222-222222222222",R="33333333-3333-4333-8333-333333333333";
const sha=b=>createHash("sha256").update(b).digest("hex");
function fixture(){
 const bytes=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGMUS0lhYGBgYmBgYGBgAAAKRADiZOxTEQAAAABJRU5ErkJggg==","base64");
 const d={intentId:I,logicalKey:"private-evidence-intake/"+I,mimeType:"image/png",byteCount:bytes.length,sha256:sha(bytes),receiptId:null,status:"AWAITING_PRIVATE_UPLOAD"};
 const state={d,bytes,stored:null,auth:0,authorize:0,writes:0,reads:0,commits:0,user:U};
 const ports={auth:{verifyApplicant:async()=>{state.auth++;return {userId:state.user};}},db:{
  authorizeUpload:async(u,i)=>{state.authorize++;assert.deepEqual([u,i],[U,I]);return {...state.d};},
  commitUpload:async(u,i,h,m,n)=>{state.commits++;assert.deepEqual([u,i,h,m,n],[U,I,d.sha256,d.mimeType,d.byteCount]);state.d={...state.d,receiptId:R,status:"PENDING_REVIEW"};return {intentId:I,receiptId:R,status:"PENDING_REVIEW",receivedAt:"2026-12-24T12:00:00Z"};}},
 storage:{putIfAbsent:async(key,b,meta)=>{assert.equal(key,d.logicalKey);assert.equal(meta.private,true);state.writes++;if(state.stored)return {status:"EXISTS"};state.stored=Buffer.from(b);return {status:"STORED"};},getBytes:async(key,max)=>{state.reads++;assert.equal(key,d.logicalKey);assert.equal(max,d.byteCount);return state.stored;}}};
 return {state,ports};
}
test("exact private immutable upload and receipt replay no duplicate write; pending only",async()=>{
 const {state,ports}=fixture(),upload=createPrivateEvidenceIntake(ports);
 const r=await upload({}, {intentId:I},state.bytes);assert.deepEqual(Object.keys(r).sort(),["intentId","receiptId","receivedAt","status"]);assert.equal(r.status,"PENDING_REVIEW");assert.equal(state.auth,2);assert.equal(state.authorize,2);assert.equal(state.writes,1);
 assert.deepEqual(await upload({}, {intentId:I},state.bytes),r);assert.equal(state.writes,1);assert.equal(state.reads,2);
});
test("wrong input, foreign role, injected path or excessive bytes deny before storage",async()=>{
 for(const input of [{intentId:I,logicalKey:"secret"},{intentId:I,userId:U},{intentId:"bad"}]){
  const {state,ports}=fixture();await assert.rejects(createPrivateEvidenceIntake(ports)({},input,state.bytes),/commercial_private_upload_unavailable/);assert.equal(state.writes,0);
 }
 for(const mut of [s=>s.user=null,s=>s.d.logicalKey="https://example.test/x",s=>s.d.logicalKey="private-evidence-intake/../secret",s=>s.d.byteCount=9*1024*1024,s=>s.d.mimeType="text/html"]){
  const {state,ports}=fixture();mut(state);await assert.rejects(createPrivateEvidenceIntake(ports)({}, {intentId:I},state.bytes),/commercial_private_upload_unavailable/);assert.equal(state.writes,0);
 }
});
test("wrong bytes/hash/MIME signature and storage mismatch never commits",async()=>{
 for(const mut of [s=>s.d.sha256="0".repeat(64),s=>s.bytes=Buffer.alloc(s.bytes.length),s=>s.d.mimeType="application/pdf"]){
  const {state,ports}=fixture();mut(state);await assert.rejects(createPrivateEvidenceIntake(ports)({}, {intentId:I},state.bytes),/commercial_private_upload_unavailable/);assert.equal(state.commits,0);
 }
 const {state,ports}=fixture();ports.storage.getBytes=async()=>Buffer.alloc(state.bytes.length);
 await assert.rejects(createPrivateEvidenceIntake(ports)({}, {intentId:I},state.bytes),/commercial_private_upload_unavailable/);assert.equal(state.commits,0);
});
test("late revoke/identity change or duplicate private object never claims receipt prematurely",async()=>{
 for(const kind of ["revoke","identity"]){
  const {state,ports}=fixture();const auth=ports.auth.verifyApplicant,authorize=ports.db.authorizeUpload;
  if(kind==="revoke")ports.db.authorizeUpload=async(...args)=>{if(state.authorize>=1)throw Error("private server failure");return authorize(...args);};
  else ports.auth.verifyApplicant=async()=>state.auth>=1?{userId:I}:auth();
  await assert.rejects(createPrivateEvidenceIntake(ports)({}, {intentId:I},state.bytes),/commercial_private_upload_unavailable/);assert.equal(state.writes,1);assert.equal(state.commits,0);
 }
 const {state,ports}=fixture();state.stored=Buffer.from(state.bytes);const r=await createPrivateEvidenceIntake(ports)({}, {intentId:I},state.bytes);assert.equal(r.status,"PENDING_REVIEW");assert.equal(state.commits,1);
});
