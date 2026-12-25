import {test} from 'node:test';import assert from 'node:assert/strict';import https from 'node:https';import {execFileSync} from 'node:child_process';import {mkdtemp,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {createRichNodeHttpsIngress} from './node-ingress.mjs';
async function fixture(t,dispatch,{enabled=true,deadline=1000,max=1024}={}){
 const d=await mkdtemp(join(tmpdir(),'gs-ingress-'));t.after(()=>rm(d,{recursive:true,force:true}));
 const key=join(d,'key'),cert=join(d,'cert');execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1,DNS:localhost'],{stdio:'ignore'});
 const c=await readFile(cert),k=await readFile(key);let handler;const server=https.createServer({key:k,cert:c,maxHeaderSize:16384},(req,res)=>handler(req,res));await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});t.after(()=>new Promise(r=>server.close(r)));
 const origin='https://127.0.0.1:'+server.address().port;handler=createRichNodeHttpsIngress({enabled,origin,dispatch,requestDeadlineMs:deadline,maxResponseBytes:max});
 const req=(path,method='GET',headers={},body)=>new Promise((resolve,reject)=>{const q=https.request(origin+path,{method,ca:c,servername:'localhost',headers},res=>{const chunks=[];res.on('data',d=>chunks.push(d));res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(chunks),headers:res.headers}));res.on('error',reject)});q.on('error',reject);q.end(body)});return {origin,req,ca:c};
}
test('closed ingress never calls dispatcher; exact TLS host, forwarded metadata stripped, raw webhook unchanged, multiple cookies retained',async t=>{
 let calls=0;const off=await fixture(t,()=>{calls++;return new Response('bad')},{enabled:false});assert.equal((await off.req('/')).status,503);assert.equal(calls,0);
 const raw=Buffer.from('{"test":true, "n":1}\n');let observed;
 const f=await fixture(t,async r=>{calls++;observed=r;const h=new Headers();h.append('set-cookie','a=one; Secure; HttpOnly');h.append('set-cookie','b=two; Secure; HttpOnly');return new Response(await r.arrayBuffer(),{headers:h})});
 const v=await f.req('/api/gramsetu/payment/webhook','POST',{'content-type':'application/json','content-length':raw.length,'x-forwarded-host':'attacker.invalid','x-gramsetu-platform-role':'admin'},raw);
 assert.equal(v.status,200);assert.deepEqual(v.body,raw);assert.equal(v.headers['set-cookie'].length,2);assert.equal(v.headers['cache-control'],'private, no-store');assert.equal(observed.url,f.origin+'/api/gramsetu/payment/webhook');assert.equal(observed.headers.get('x-forwarded-host'),null);assert.equal(observed.headers.get('x-gramsetu-platform-role'),null);assert.equal(calls,1);
 const wrong=await f.req('/','GET',{host:'attacker.invalid'});assert.equal(wrong.status,403);assert.equal(calls,1)
});
test('bounded authentication request and response, unknown methods denied, no automatic retry',async t=>{
 let calls=0;const f=await fixture(t,async r=>{calls++;return new Response('x'.repeat(1200))});
 const oversized=Buffer.alloc(8193,32);assert.equal((await f.req('/api/gramsetu/auth/signin','POST',{'content-length':oversized.length},oversized)).status,403);assert.equal(calls,0);
 assert.equal((await f.req('/','DELETE')).status,403);assert.equal(calls,0);
 assert.equal((await f.req('/')).status,403);assert.equal(calls,1)
});
test('aggregate timeout closes response and prevents late completion being returned',async t=>{
 let calls=0,signal;const f=await fixture(t,async r=>{calls++;signal=r.signal;await new Promise(r=>setTimeout(r,100));return new Response('late')},{deadline:25});
 const v=await f.req('/');assert.equal(v.status,504);assert.match(v.body.toString(),/request_unavailable/);assert.equal(calls,1);assert.equal(signal.aborted,true);await new Promise(r=>setTimeout(r,120));assert.equal(calls,1)
});

test('slow partial inbound request exceeds aggregate deadline before any dispatch',async t=>{
 let calls=0;const f=await fixture(t,async()=>{calls++;return new Response('unexpected')},{deadline:30});
 const v=await new Promise((resolve,reject)=>{const q=https.request(f.origin+'/api/gramsetu/auth/signin',{method:'POST',ca:f.ca,servername:'localhost',headers:{'content-type':'application/json'}},r=>{const parts=[];r.on('data',d=>parts.push(d));r.on('end',()=>{q.destroy();resolve({status:r.statusCode,body:Buffer.concat(parts)})});r.on('error',reject)});q.on('error',reject);q.write('{');});
 assert.equal(v.status,504);assert.match(v.body.toString(),/request_unavailable/);assert.equal(calls,0)
});
test('ambiguous raw paths and connection-nominated authority headers are denied before dispatch',async t=>{
 let calls=0;const f=await fixture(t,async()=>{calls++;return new Response('unexpected')});
 assert.equal((await f.req('/%2Fapi/gramsetu/auth/session')).status,403);
 assert.equal((await f.req('/api/gramsetu/auth/session','GET',{'connection':'close, cookie','cookie':'test-only'})).status,403);
 const v=await new Promise((resolve,reject)=>{const q=https.request({hostname:'127.0.0.1',port:new URL(f.origin).port,path:'/foo/../api/gramsetu/auth/session',method:'GET',ca:f.ca,servername:'localhost'},r=>{r.resume();r.on('end',()=>resolve(r.statusCode))});q.on('error',reject);q.end()});assert.equal(v,403);assert.equal(calls,0)
});
