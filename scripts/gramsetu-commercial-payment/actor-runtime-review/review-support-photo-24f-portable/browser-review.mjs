import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url), playwright=process.env.GRAMSETU_PLAYWRIGHT_PATH;
if(!playwright)throw Error('Set GRAMSETU_PLAYWRIGHT_PATH to existing pinned playwright package; no installation.');
const {chromium}=require(playwright);
const args=process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE?{executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE}:{};
const sources={original:await readFile(new URL('./original.mjs',import.meta.url)),fixed:await readFile(new URL('./fixed.mjs',import.meta.url))};
assert.equal(createHash('sha256').update(sources.original).digest('hex'),'0a8c40a3afc6155927c6ca098a5dfe85b867630fee58a7950e21a72f8bad0eab');
assert.equal(createHash('sha256').update(sources.fixed).digest('hex'),'03a21d6fbb5335a46674de90118e582711dd4978b055b98c5ef0a098441409a7');
const U='11111111-1111-4111-8111-111111111111',OTHER='22222222-2222-4222-8222-222222222222',T='33333333-3333-4333-8333-333333333333',I='44444444-4444-4444-8444-444444444444',R='55555555-5555-4555-8555-555555555555';
const base='https://qa-support-photo.invalid',unknown='पिछली फोटो का परिणाम स्पष्ट नहीं।';
const browser=await chromium.launch({headless:true,...args});
async function context(source,viewport,role='OWNER',scenario='lost'){
 const c=await browser.newContext({viewport,serviceWorkers:'block'}),page=await c.newPage();let unexpected=[];
 await c.route('**/*',async r=>{const u=r.request().url();if(u===base+'/')return r.fulfill({status:200,contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><main id="root"></main>'});if(u===base+'/module.mjs')return r.fulfill({status:200,contentType:'text/javascript',body:sources[source]});unexpected.push(u);return r.abort();});
 await page.goto(base+'/');await page.evaluate(async ({U,OTHER,T,I,R,role,scenario})=>{
  const m=await import('/module.mjs'),s=window.qa={user:U,calls:[],committed:false,first:true,held:false,release:null};
  const root=document.querySelector('#root'),row={ticket_id:T,mode:'test',ticket_status:'OPEN',category:'PRODUCT',revision:0,created_at:'2026-12-24T12:00:00Z',is_owner:role==='OWNER',is_assigned_support:role==='ASSIGNED',can_assign:role==='OPS_ASSIGN'};
  m.configureCityCommercialSupport({enabled:role!=='DISABLED',mode:'test',richAftercareRole:role,richAftercareWrite:true,getSession:async()=>({user:{id:s.user}}),callRpc:async name=>name==='list_my_city_commercial_support'?(s.user===U?[row]:[]):name==='read_my_city_commercial_support_case'?{ticket_id:T,revision:0,history:[{revision:0,action:'OPEN',status:'OPEN',actor_role:'CUSTOMER',message:'QA private synthetic complaint'}]}:[],complaintPhoto:{enabled:true,request:async(t,op,args)=>{
   if(s.user!==U||t!==T||role!=='OWNER'&&['intent','upload'].includes(op))throw Error('SYNTHETIC_DENY');s.calls.push({op,args});
   if(op==='intent') {if(scenario==='concurrent'&&s.calls.filter(x=>x.op==='intent').length===1){s.held=true;await new Promise(r=>s.release=r);}return {intentId:I,status:s.committed?(scenario==='expired'?'EXPIRED':'PENDING_REVIEW'):'AWAITING_PRIVATE_UPLOAD'};}
   if(op==='upload'){s.committed=true;if(s.first){s.first=false;throw Error('SYNTHETIC_LOST_RESPONSE');}return {intentId:I,receiptId:R,status:'PENDING_REVIEW'};}
   if(op==='list')return s.committed?[{receiptId:R,status:'PENDING_REVIEW'}]:[];throw Error('SYNTHETIC_DENY');
  }}});s.mounted=m.mountCityCommercialSupport('/workspace/support/tickets',root);
 },{U,OTHER,T,I,R,role,scenario});return {c,page,unexpected};}
const stats=async page=>page.evaluate(()=>({intents:qa.calls.filter(x=>x.op==='intent').map(x=>x.args),uploads:qa.calls.filter(x=>x.op==='upload').length,total:qa.calls.length}));
const photo=p=>p.locator('[data-private-complaint-photo]');
async function choose(p,n){const a=photo(p);await a.locator('input[type=file]').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from([n])});await a.locator('input[type=checkbox]').check();return a;}
async function waitStatus(p,text){await photo(p).getByRole('status').filter({hasText:text}).waitFor({state:'visible'});}
async function submit(p,n,text){const a=await choose(p,n);await a.getByRole('status').evaluate(x=>x.textContent='QA waiting for actual handler result');await a.getByRole('button',{name:'निजी फोटो भेजें'}).click();await waitStatus(p,text);}
const viewports=[{width:1440,height:900},{width:390,height:844}];
try{for(const viewport of viewports){
 for(const source of ['original','fixed']){const {c,page,unexpected}=await context(source,viewport);try{
  await submit(page,1,source==='original'?'फोटो की स्थिति स्पष्ट नहीं':unknown);assert.equal((await stats(page)).uploads,1);
  await page.getByRole('button',{name:'स्थिति फिर जाँचें',exact:true}).click();await photo(page).waitFor();
  await submit(page,2,source==='original'?'निजी फोटो: 1':unknown);let after=await stats(page);
  if(source==='original'){assert.equal(after.intents.length,2);assert.notEqual(after.intents[0].requestId,after.intents[1].requestId);assert.equal(after.uploads,2);console.log(`OLD_REPRODUCED_${viewport.width} new request and second upload after refresh (mock transport)`);}
  else{assert.equal(after.intents.length,1);assert.equal(after.uploads,1);await submit(page,1,'निजी फोटो: 1');after=await stats(page);assert.equal(after.uploads,1);assert.equal(after.intents.length,2);assert.deepEqual(after.intents[0],after.intents[1]);
   await page.evaluate(({OTHER})=>{qa.user=OTHER;window.dispatchEvent(new Event('gramsetu:staging-session-changed'));},{OTHER});await page.getByText('QA private synthetic complaint',{exact:true}).waitFor({state:'detached'});await photo(page).waitFor({state:'detached'});assert.deepEqual(await stats(page),after);console.log(`FIXED_PASS_${viewport.width} different blocked; exact committed intent replay no upload; actor switch clears DOM`);}
  assert.deepEqual(unexpected,[]);
 }finally{await c.close();}}
 for(const scenario of ['concurrent','expired']){const {c,page,unexpected}=await context('fixed',viewport,'OWNER',scenario);try{
  if(scenario==='concurrent'){const a=await choose(page,1);await a.locator('form').evaluate(f=>{f.requestSubmit();f.requestSubmit();});await page.waitForFunction(()=>qa.held===true);assert.equal((await stats(page)).intents.length,1);await page.evaluate(()=>qa.release());await waitStatus(page,unknown);assert.equal((await stats(page)).uploads,1);}
  else {await submit(page,1,unknown);await submit(page,1,'पिछला फोटो अनुरोध समाप्त हो गया है');const a=await stats(page);assert.equal(a.intents.length,2);assert.deepEqual(a.intents[0],a.intents[1]);assert.equal(a.uploads,1);assert.equal(await photo(page).locator('input[type=file]').evaluate(x=>x.files.length),0);}
  assert.deepEqual(unexpected,[]);console.log(`FIXED_PASS_${viewport.width}_${scenario}`);
 }finally{await c.close();}}
 for(const role of ['ASSIGNED','OPS_ASSIGN','DISABLED']){const {c,page,unexpected}=await context('fixed',viewport,role);try{if(role==='ASSIGNED'){await photo(page).waitFor();assert.equal(await photo(page).locator('form').count(),0);await photo(page).getByRole('button',{name:'निजी फोटो की स्थिति जाँचें'}).click();await waitStatus(page,'निजी फोटो: 0');assert.deepEqual((await stats(page)).intents,[]);}else{if(role==='OPS_ASSIGN')await page.getByText(/जाँचा शिकायत रिकॉर्ड/).waitFor();assert.equal(await photo(page).count(),0);}assert.deepEqual(unexpected,[]);console.log(`FIXED_ROLE_${viewport.width}_${role}`);}finally{await c.close();}}
}}finally{await browser.close();}
