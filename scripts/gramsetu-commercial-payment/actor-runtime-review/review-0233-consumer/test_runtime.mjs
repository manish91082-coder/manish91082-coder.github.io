import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mountOfferPreview} from './rich-offer-preview.mjs';
class Node extends EventTarget{
 constructor(tag){super();this.tag=tag;this.children=[];this.textContent='';this.disabled=false;this.checked=false;this.value='';}
 append(...x){this.children.push(...x)} prepend(...x){this.children.unshift(...x)} replaceChildren(...x){this.children=x} setAttribute(){} click(){if(!this.disabled)this.dispatchEvent(new Event('click'))}
 all(fn){return [this,...this.children.flatMap(x=>x.all(fn))].filter(fn)} text(){return this.textContent+this.children.map(x=>x.text()).join(' ')}
}
const win=new EventTarget();globalThis.addEventListener=win.addEventListener.bind(win);globalThis.removeEventListener=win.removeEventListener.bind(win);
globalThis.document=new EventTarget();document.createElement=x=>new Node(x);document.hidden=false;
globalThis.location={origin:'https://gramsetu-test.invalid'};
const sha=x=>createHash('sha256').update(x).digest('hex');
const canon=x=>Array.isArray(x)?x.map(canon):x&&Object.getPrototypeOf(x)===Object.prototype?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
const routes={list:'/api/gramsetu/test/customer/offer-preview/list',review:'/api/gramsetu/test/customer/offer-preview/review'};
const actor='12345678-1234-4234-8234-123456789abc', generation='test-only-session';
const approval={sourceSha:'ebf31cd8e1eb22d272d25de3efe7d2916f8fab08',origin:location.origin,routeManifestSha256:'a'.repeat(64),hostReviewSha256:'b'.repeat(64),allowlistSha256:sha(JSON.stringify(['gramsetu_offer_preview_runtime.challenge()','gramsetu_offer_preview_runtime.review_cart(uuid,text,text,text,text,bigint,text)'])),routes};
const component={productName:'उज्जैन उत्पाद',quantity:1,unitMinor:5000,taxMinor:500,pickupMinor:100,totalMinor:5600,currency:'INR'};
const offer={handle:'1'.repeat(64),quoteHash:'2'.repeat(64),kind:'OFFER',category:'FESTIVAL',title:'त्योहार',components:[component],baseMinor:5600,discountMinor:500,gramsetuMinor:300,sellerMinor:200,previewMinor:5100,currency:'INR',checkoutAllowed:false,state:'PREVIEW_ONLY'};
const box={...offer,handle:'3'.repeat(64),quoteHash:'4'.repeat(64),kind:'BOX',category:'BUDGET',title:'बॉक्स',components:[component,{...component,productName:'दूसरा उत्पाद'}],baseMinor:11200,discountMinor:0,gramsetuMinor:0,sellerMinor:0,previewMinor:11200};
const payload={testOnly:true,base:component,offers:[offer,box],selected:null,checkoutAllowed:false};
const tick=()=>new Promise(r=>setTimeout(r,20));
const until=async fn=>{for(let i=0;i<30;i++){if(fn())return;await tick()}assert.fail('timed out')};
const root=new Node('main');let session, mode, calls, mount;
const cfg={testOnly:true,actor,generation,approval,approvalSha256:sha(JSON.stringify(canon(approval))),getSession:()=>session,isCurrent:()=>true};
function reset(overrides={}){mount?.dispose();calls=[];session={userId:actor,generation,role:'BUYER'};mode='good';mount=mountOfferPreview(root,{...cfg,...overrides});}
const buttons=()=>root.all(n=>n.tag==='button');
globalThis.fetch=async (path,opt)=>{calls.push([path,JSON.parse(opt.body)]);assert.equal(opt.method,'POST');assert.equal(opt.headers['X-GramSetu-Expected-Actor'],actor);assert.equal(opt.credentials,'same-origin');assert.equal(opt.redirect,'error');let v={...payload};if(path===routes.review)v.selected=payload.offers.find(o=>o.handle===JSON.parse(opt.body).handle);if(mode==='bad')v.checkoutAllowed=true;if(mode==='extra')v.secret='LEAK';if(mode==='stale')session={...session,generation:'changed'};if(mode==='oversized')v.extra='x'.repeat(40000);const r=new Response(JSON.stringify(v),{headers:{'content-type':'application/json','cache-control':'no-store'}});Object.defineProperty(r,'url',{value:location.origin+path});return r;};
test('closed by default, wrong pin and no requests before explicit action',async()=>{reset({testOnly:false});await tick();assert.equal(buttons().length,0);reset({approvalSha256:'0'.repeat(64)});await tick();assert.equal(buttons().length,0);reset();await until(()=>buttons().length);assert.equal(calls.length,0);});
test('explicit list: totals and funding, local filter, explicit re-review',async()=>{reset();await until(()=>buttons().length);buttons()[0].click();await until(()=>root.all(n=>n.tag==='article').length===2);assert.deepEqual(calls,[[routes.list,{}]]);assert.match(root.text(),/GramSetu/);assert(!root.text().includes(offer.handle));const pref=root.all(n=>n.tag==='select')[0];pref.value='LOCAL';pref.dispatchEvent(new Event('change'));assert.equal(root.all(n=>n.tag==='article').length,1);pref.value='BUDGET';pref.dispatchEvent(new Event('change'));assert.equal(root.all(n=>n.tag==='article').length,2);const art=root.all(n=>n.tag==='article')[0],btn=art.all(n=>n.tag==='button')[0],ck=art.all(n=>n.tag==='input')[0];assert(btn.disabled);btn.click();assert.equal(calls.length,1);ck.checked=true;ck.dispatchEvent(new Event('change'));btn.click();await until(()=>root.text().includes('पात्रता फिर जाँची गई'));assert.deepEqual(calls[1],[routes.review,{handle:offer.handle,quoteHash:offer.quoteHash,confirmed:true}]);});
test('malformed, extra, oversized, stale session responses never render',async()=>{for(const m of ['bad','extra','oversized','stale']){reset();await until(()=>buttons().length);mode=m;buttons()[0].click();await until(()=>root.text().includes('उपलब्ध नहीं'));assert.equal(root.all(n=>n.tag==='article').length,0);assert(!root.text().includes('LEAK'));}});
test('changed preflight session blocks request; navigate clears and prevents calls',async()=>{reset();await until(()=>buttons().length);session.generation='changed';buttons()[0].click();await until(()=>root.text().includes('उपलब्ध नहीं'));assert.equal(calls.length,0);reset();await until(()=>buttons().length);buttons()[0].click();await until(()=>root.all(n=>n.tag==='article').length===2);win.dispatchEvent(new Event('hashchange'));assert.equal(root.all(n=>n.tag==='article').length,0);assert.equal(buttons().length,0);mount.dispose();});
