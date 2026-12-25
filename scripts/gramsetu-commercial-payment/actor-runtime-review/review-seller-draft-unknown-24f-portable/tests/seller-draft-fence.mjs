/** Old actual current module vs narrow corrected actual module, isolated controlled
 * browser adapter. Canonical-shaped synthetic reads only, no native/host claim. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve,join} from 'node:path';
const base=resolve(process.env.GS_BASE_REPO||'gramsetu-city-mvp-work'),require=createRequire(join(base,'gramsetu/marketplace/e2e/package.json')),{chromium}=require('playwright');
const original=await readFile(join(base,'gramsetu/marketplace/city-commercial-catalogue.js')),patched=await readFile(new URL('../source-overlay/gramsetu/marketplace/city-commercial-catalogue.js',import.meta.url)),sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(sha(original),'8a54b30b5d0d4a7c5502a25ebb63f9243d16cea7595e0184bb0729843d4818bb');
assert.equal(sha(patched),'2b0ff03be6bf05d4ca7f76b82c4f47520abc63bf6cede45543906090ea73af58');
const testHtml=`<!doctype html><html lang=hi><main id=host></main><script type=module>
import * as app from '/module.js';
const id=n=>'11111111-1111-4111-8111-'+String(n).padStart(12,'0'),A=id(1),B=id(2),policy=id(3),site=id(4),source=id(5),family=id(6);
const context={policy:{policy_id:policy},seller_sites:[{location_id:site,location_name:'QA seller site'}],sources:[{location_id:site,producer_site_id:source,public_name:'QA producer',site_name:'QA producer site',district:'QA Ujjain',activity_types:['MADE']}],families:[{family_id:family,family_name:'QA art'}]};
let actor=A,activeSeller=true,rows=[],permissionMode='owner',response='unknown',calls=[],lastDraft=null;
const rowOf=v=>({draft_id:v.p_draft,revision:1,policy_id:v.p_policy,product_name:v.p_name.trim(),variant_name:v.p_variant.trim(),pack_quantity:v.p_quantity,pack_unit:v.p_unit,price_minor:v.p_price_minor,activity_claim:v.p_activity,producer_name:'QA producer',seller_name:'QA seller',producer_confirmed:false,reviewed:false,sku_id:null,listing_id:null,sale_ready:false});
let pendingRow=null;
async function rpc(name,args){
 if(name==='read_my_city_commercial_actor_activations')return activeSeller?[{role:'SELLER',capability_current:true,activation_id:id(8)}]:[];
 if(name==='read_my_city_commercial_catalogue_context')return context;
 if(name==='list_my_city_commercial_catalogue_work')return rows;
 if(name==='read_my_city_commercial_catalogue_permissions')return {draft_id:args.p_draft,is_author:actor===A&&permissionMode!=='foreign',materials:permissionMode==='mismatch'?'QA wrong material':'QA cotton',activity_claim:'MADE',producer_site_name:'QA producer site'};
 if(name==='submit_city_commercial_catalogue_draft'){
   calls.push({draft:args.p_draft,actor});lastDraft=args.p_draft;pendingRow=rowOf(args);
   if(response==='unknown')throw Error('SYNTHETIC_LOST_ACK_NO_NATIVE_CLAIM');
   if(response==='ack-missing')return args.p_draft;
   if(response==='ack-visible'){rows=[pendingRow];return args.p_draft;}
 }
 throw Error('UNEXPECTED_ROUTE');
}
const allowedActions=['read_my_city_commercial_actor_activations','read_my_city_commercial_catalogue_context','list_my_city_commercial_catalogue_work','read_my_city_commercial_catalogue_permissions','submit_city_commercial_catalogue_draft'];
const disabledBefore=app.cityCommercialCatalogueEnabled('/workspace/seller/catalogue')===false;
async function mount(role='seller'){
 app.configureCityCommercialCatalogue({enabled:false});document.querySelector('#host').replaceChildren();
 app.configureCityCommercialCatalogue({enabled:true,getSession:async()=>({user:{id:actor}}),callRpc:rpc,ops0212:true,sellerDraft:role==='seller',roleProjection:role,allowedActions});
 await app.renderCityCommercialCatalogue('/workspace/'+role+'/catalogue',document.querySelector('#host'));
}
window.fixture={A,B,policy,site,source,family,disabledBefore,mount,setActor:v=>actor=v,setActive:v=>activeSeller=v,setPermission:v=>permissionMode=v,setResponse:v=>response=v,setRows:mode=>{
 if(mode==='empty')rows=[];
 if(mode==='wrong-id')rows=[{...pendingRow,draft_id:id(90)}];
 if(mode==='price-mismatch')rows=[{...pendingRow,price_minor:pendingRow.price_minor+1}];
 if(mode==='duplicate')rows=[pendingRow,pendingRow];
 if(mode==='full')rows=[pendingRow,...Array.from({length:29},(_,i)=>({...pendingRow,draft_id:id(100+i)}))];
 if(mode==='exact')rows=[pendingRow];
 },count:()=>calls.length,sameId:()=>calls.length===2&&calls[0].draft===calls[1].draft,distinctId:()=>calls.length===2&&calls[0].draft!==calls[1].draft};
</script>`;
const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE,args:['--no-sandbox']});
async function open(moduleBytes,label){
 const page=await browser.newPage({viewport:{width:390,height:900},serviceWorkers:'block'});let errors=[];page.on('pageerror',e=>errors.push(e.name));
 await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!=='https://gs-seller-draft-fence.invalid')return route.abort();if(u.pathname==='/module.js')return route.fulfill({contentType:'text/javascript',body:moduleBytes});if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:testHtml});return route.fulfill({status:403})});
 await page.goto('https://gs-seller-draft-fence.invalid/');await page.waitForFunction(()=>!!window.fixture);assert(await page.evaluate(()=>fixture.disabledBefore));
 await page.evaluate(()=>fixture.mount());return {page,errors,label};
}
const submit=page=>page.getByRole('button',{name:'उत्पाद प्रारूप भेजें',exact:true});
const refresh=page=>page.locator('[data-refresh]');
const counts=page=>page.evaluate(()=>fixture.count());
const set=async(page,method,value)=>page.evaluate(({method,value})=>fixture[method](value),{method,value});
async function fill(page){
 const ids=await page.evaluate(()=>({site:fixture.site,source:fixture.source,family:fixture.family}));
 await submit(page).waitFor({timeout:5000});
 await page.locator('select[name=site]').selectOption(ids.site);await page.locator('select[name=source]').selectOption(ids.source);await page.locator('select[name=family]').selectOption(ids.family);await page.locator('select[name=activity]').selectOption('MADE');
 await page.locator('input[name=name]').fill('QA craft');await page.locator('input[name=variant]').fill('QA blue');await page.locator('textarea[name=materials]').fill('QA cotton');await page.locator('input[name=quantity]').fill('1');await page.locator('input[name=price]').fill('25.00');await page.locator('input[name=confirm]').check();
}
async function refreshDone(page){await refresh(page).click();await page.waitForFunction(()=>!document.querySelector('[data-refresh]')?.disabled&&document.querySelector('[data-city-commercial-catalogue] [role=status]')?.textContent!=='स्थिति जाँची जा रही है…');}
async function blocked(page){await page.getByText('पिछले प्रारूप की वर्तमान पुष्टि नहीं मिली। पहले अपने सर्वर रिकॉर्ड जाँचें; दूसरी कार्रवाई बंद है।',{exact:true}).first().waitFor({timeout:5000});assert.equal(await submit(page).count(),0);assert.equal(await counts(page),1);}
try{
 let x=await open(original,'old'),p=x.page;
 try{await fill(p);await submit(p).click();await p.getByText(/काम की पुष्टि नहीं मिली/).waitFor();assert.equal(await counts(p),1);await refreshDone(p);await fill(p);await submit(p).click();await p.getByText(/काम की पुष्टि नहीं मिली/).waitFor();assert.equal(await counts(p),2);assert(await p.evaluate(()=>fixture.sameId()));assert.deepEqual(x.errors,[]);console.log('REPRODUCED old exact module blind same-request re-dispatch after absent own queue (canonical operation idempotent; no claim of duplicate record)');}finally{await p.close();}
 x=await open(patched,'corrected');p=x.page;
 try{
  await fill(p);await submit(p).click();await p.getByText(/काम की पुष्टि नहीं मिली/).waitFor();assert.equal(await counts(p),1);
  await refreshDone(p);await blocked(p);
  // Same document navigation/remount retains exact actor fence, not raw content.
  await p.evaluate(()=>fixture.mount());await blocked(p);
  const B=await p.evaluate(()=>fixture.B);await set(p,'setActor',B);await p.evaluate(()=>fixture.mount());await submit(p).waitFor();assert.equal(await counts(p),1);
  const A=await p.evaluate(()=>fixture.A);await set(p,'setActor',A);await p.evaluate(()=>fixture.mount());await blocked(p);
  for(const mode of ['wrong-id','price-mismatch','duplicate','full']){await set(p,'setRows',mode);await refreshDone(p);await blocked(p);}
  await set(p,'setRows','exact');await set(p,'setPermission','foreign');await refreshDone(p);await blocked(p);
  await set(p,'setPermission','mismatch');await refreshDone(p);await blocked(p);
  await set(p,'setPermission','owner');await set(p,'setActive',false);await refreshDone(p);assert.equal(await submit(p).count(),0);assert.equal(await counts(p),1);
  await set(p,'setActive',true);await refreshDone(p);await submit(p).waitFor();assert.equal(await counts(p),1);
  await set(p,'setResponse','ack-visible');await fill(p);await p.locator('input[name=name]').fill('QA separate craft');await submit(p).click();await p.waitForFunction(()=>fixture.count()===2&&document.querySelector('[data-city-commercial-catalogue] [role=status]')?.textContent==='अपने खाते की स्थिति सर्वर से जाँची गई।');await submit(p).waitFor();assert.equal(await counts(p),2);assert(await p.evaluate(()=>fixture.distinctId()));assert.deepEqual(x.errors,[]);
  console.log('PASS corrected exact current module: same actor missing/wrong/duplicate/capped/foreign/mismatched/revoked read stays fenced; switch/remount isolated; exact own server tuple clears; only separately confirmed new distinct draft dispatches');
 }finally{await p.close();}
 x=await open(patched,'ack missing');p=x.page;
 try{await set(p,'setResponse','ack-missing');await fill(p);await submit(p).click();await blocked(p);await refreshDone(p);await blocked(p);console.log('PASS acknowledged draft not returned by bounded own queue remains fenced');assert.deepEqual(x.errors,[]);}finally{await p.close();}
}finally{await browser.close();}
