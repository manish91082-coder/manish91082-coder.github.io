// Detached 0212 component contract with in-browser fake data only; not host/DB acceptance.
const {chromium}=require('playwright');const {createServer}=require('node:http');const {createHash}=require('node:crypto');const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),sha=x=>createHash('sha256').update(x).digest('hex'),id=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111';
const [S,P,V,O,L,F,SITE,POL,D,M,LOT,T,SHIP,INS]=Array.from({length:14},(_,i)=>id(i+1));
const terms='QA synthetic supply terms';const evidence={manifestText:'QA manifest',originText:'QA origin',rightsText:'QA media permission',complianceTexts:{ART:'QA material'}};
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMISCgAAAIkASH86sb2AAAAAElFTkSuQmCC';const meta={draft_id:D,manifest_id:M,manifest_sha256:sha(evidence.manifestText),origin_sha256:sha(evidence.originText),rights_sha256:sha(evidence.rightsText),compliance_sha256:{ART:sha(evidence.complianceTexts.ART)},media_sha256:sha(Buffer.from(png,'base64'))};
const common=['list_my_city_commercial_catalogue_work','read_my_city_commercial_catalogue_permissions'];
const byRole={seller:[...common,'read_my_city_commercial_catalogue_context','submit_city_commercial_catalogue_draft'],producer:[...common,'confirm_city_commercial_catalogue_producer'],verifier:[...common,'read_city_commercial_catalogue_review_evidence','review_city_commercial_catalogue'],operations:[...common,'publish_city_commercial_catalogue']};
async function run(b,width,base){const p=await b.newPage({viewport:{width,height:800}});await p.goto(base);await p.evaluate(async fixture=>{const mod=await import('/city-commercial-catalogue.js');window.qa={...fixture,row:null,role:'seller',actor:fixture.ids.S,wrong:false,calls:[]};const context={policy:{policy_id:qa.ids.POL},seller_sites:[{location_id:qa.ids.L,location_name:'QA Ujjain'}],sources:[{location_id:qa.ids.L,producer_site_id:qa.ids.SITE,public_name:'QA producer',site_name:'QA site',district:'Ujjain',activity_types:['MADE']}],families:[{family_id:qa.ids.F,family_name:'QA art'}]};
window.mountCatalogue=async(role,enabled=true,subset=null)=>{qa.role=role;qa.actor=qa.ids[{seller:'S',producer:'P',verifier:'V',operations:'O'}[role]];document.body.replaceChildren();const target=document.createElement('main');document.body.append(target);const allowed=subset||qa.byRole[role];mod.configureCityCommercialCatalogue({enabled,ops0212:true,allowedActions:allowed,getSession:async()=>({user:{id:qa.actor}}),callRpc:async(name,args)=>{if(!allowed.includes(name))throw Error('unapproved');qa.calls.push({role,name,args});if(name==='read_my_city_commercial_catalogue_context'){if(role!=='seller')throw Error('wrong lane');return context;}if(name==='list_my_city_commercial_catalogue_work')return qa.row?[qa.row]:[];if(name==='read_my_city_commercial_catalogue_permissions')return {draft_id:qa.row.draft_id,can_producer_confirm:role==='producer',can_review:role==='verifier',can_publish:role==='operations'};if(name==='read_city_commercial_catalogue_review_evidence')return {...qa.meta,draft_id:qa.row.draft_id};if(name==='submit_city_commercial_catalogue_draft'){qa.row={draft_id:args.p_draft,manifest_id:qa.ids.M,policy_id:qa.ids.POL,product_name:args.p_name,variant_name:args.p_variant,producer_name:'QA producer',seller_name:'QA seller',pack_quantity:args.p_quantity,pack_unit:args.p_unit,price_minor:args.p_price_minor,supply_terms_sha256:qa.termsSha};return args.p_draft;}if(name==='confirm_city_commercial_catalogue_producer'){if(Object.hasOwn(args,'p_terms_sha256'))throw Error('caller SHA forbidden');qa.row.producer_confirmed=true;return args.p_draft;}if(name==='review_city_commercial_catalogue'){qa.row.reviewed=true;return args.p_draft;}if(name==='publish_city_commercial_catalogue'){qa.row.listing_id=qa.ids.L;qa.row.sku_id=qa.ids.F;return {listing_id:qa.row.listing_id,sku_id:qa.row.sku_id,sale_ready:false};}throw Error('unknown');},loadApprovedSupplyTerms:async()=>qa.wrong?'altered':qa.terms,loadReviewedEvidence:async()=>({...qa.evidence,mediaType:'image/png',mediaBytes:Uint8Array.from(atob(qa.png),x=>x.charCodeAt(0))})});await mod.renderCityCommercialCatalogue('/workspace/'+role+'/catalogue',target);};}, {ids:{S,P,V,O,L,F,SITE,POL,D,M,LOT,T,SHIP,INS},terms,termsSha:sha(terms),evidence,png,meta,byRole});
 await p.evaluate(()=>mountCatalogue('seller',false));assert.equal(await p.locator('form').count(),0);await p.evaluate(()=>mountCatalogue('seller'));const f=p.locator('form');for(const [n,val] of Object.entries({site:L,source:SITE,family:F,activity:'MADE'}))await f.locator('[name='+n+']').selectOption(val);for(const [n,val] of Object.entries({name:'QA art',variant:'blue',materials:'QA cotton',quantity:'1',price:'25.00'}))await f.locator('[name='+n+']').fill(val);await f.locator('[name=confirm]').check();await f.locator('button[type=submit]').click();await p.getByText('उत्पादक की पुष्टि बाकी।').waitFor();
 await p.evaluate(()=>{qa.wrong=true;return mountCatalogue('producer');});await p.getByRole('button',{name:'स्वीकृत आपूर्ति शर्तें पढ़ें'}).click();await p.getByText('स्वीकृत शर्तें नहीं मिलीं। पुष्टि बंद है।').waitFor();assert.equal(await p.getByRole('button',{name:'उत्पादक पुष्टि दर्ज करें'}).count(),0);
 await p.evaluate(()=>{qa.wrong=false;return mountCatalogue('producer');});await p.getByRole('button',{name:'स्वीकृत आपूर्ति शर्तें पढ़ें'}).click();await p.getByText(terms,{exact:true}).waitFor();await p.locator('form input[type=checkbox]').check();await p.getByRole('button',{name:'उत्पादक पुष्टि दर्ज करें'}).click();await p.getByText('उत्पादक की पुष्टि दर्ज। प्रमाण की स्वतंत्र जाँच बाकी।').waitFor();
 await p.evaluate(()=>mountCatalogue('verifier'));await p.getByRole('button',{name:'वास्तविक प्रमाण खोलें'}).click();await p.getByAltText('जाँचा वास्तविक उत्पाद चित्र').waitFor();await p.locator('form input[type=checkbox]').check();await p.getByRole('button',{name:'स्वतंत्र समीक्षा दर्ज करें'}).click();await p.getByText('स्वतंत्र जाँच पूरी। अलग संचालन मंज़ूरी बाकी।').waitFor();
 await p.evaluate(()=>mountCatalogue('operations',true,qa.byRole.operations.filter(x=>x!=='publish_city_commercial_catalogue')));assert.equal(await p.getByRole('button',{name:'संचालन सूची मंज़ूर करें'}).count(),0);await p.evaluate(()=>mountCatalogue('operations'));await p.locator('form input[type=checkbox]').check();await p.getByRole('button',{name:'संचालन सूची मंज़ूर करें'}).click();await p.getByText('सूची तैयार है। स्टॉक, मार्ग, ऑफ़र और बिक्री की अलग मंज़ूरी बाकी।').waitFor();
 assert(!(await p.evaluate(()=>qa.calls)).some(x=>x.role!=='seller'&&x.name==='read_my_city_commercial_catalogue_context'));
 await p.close();console.log('PASS 0212 mock catalogue author, producer no raw SHA, verifier actual decoded synthetic bytes, separate publish no sale',width);
}
async function stockRun(b,width,base){const p=await b.newPage({viewport:{width,height:800}});await p.goto(base);const sample={RECEIVE:{p_listing:L,p_location:SITE,p_receipt:D,p_shipment_ref:SHIP,p_quantity:4},INSPECT:{p_receipt:D,p_inspection:INS,p_counted:4,p_accepted:3},DISPATCH:{p_transfer_id:T,p_route_id:F,p_source_lot_id:LOT,p_quantity:1},CUSTODY_RECEIVE:{p_transfer_id:T,p_received_quantity:1,p_received_intact:true}};await p.evaluate(async ({sample,S,V,D,INS,T,LOT})=>{const mod=await import('/city-commercial-assigned-stock.mjs');const legacy=await import('/city-commercial-stock.js');let handle=null;window.qa={sample,S,V,D,INS,T,LOT,actor:S,calls:[],recorded:false,wrong:false,deny:false};window.mountStock=(kind,{wrong=false,deny=false}={})=>{handle?.dispose();document.body.replaceChildren();const panel=document.createElement('main');document.body.append(panel);qa.recorded=false;qa.changedQuantity=null;qa.wrong=wrong;qa.deny=deny;qa.actor=kind==='INSPECT'?V:S;const packetId={RECEIVE:D,INSPECT:INS,DISPATCH:T,CUSTODY_RECEIVE:T}[kind];const expected=qa.actor,expiresAt=new Date(Date.now()+60000).toISOString();handle=mod.mountAssignedCityStock(panel,{kind,expectedActor:expected,config:{mode:'test',getSession:async()=>{
 if(qa.pauseVerification){
  qa.pauseVerification=false;
  await new Promise(resolve=>{qa.resumeVerification=resolve;});
 }
 return {user:{id:qa.actor}};
}},actApprovedStockPacket:deny?undefined:async args=>{if(Object.keys(args).sort().join(',')!=='p_confirmed,p_handle'||args.p_handle!==packetId||args.p_confirmed!==true)throw Error('forbidden input');qa.calls.push({kind,args});
 if(qa.pauseAction){
  qa.pauseAction=false;
  await new Promise(resolve=>{qa.resumeAction=resolve;});
 }
 qa.recorded=true;return {status:'APPLIED'};},listApprovedStockPackets:deny?undefined:async()=>[{operation:{RECEIVE:'receive_city_commercial_source_inventory',INSPECT:'inspect_city_commercial_source_inventory',DISPATCH:'dispatch_city_inventory_custody',CUSTODY_RECEIVE:'receive_city_inventory_custody'}[kind],action_handle:packetId,label_hi:'QA synthetic batch',site_label_hi:'QA Ujjain site',planned_quantity:qa.changedQuantity??(kind==='RECEIVE'||kind==='INSPECT'?4:1),accepted_quantity:kind==='INSPECT'?3:null,expires_at:expiresAt,status:qa.recorded?'ALREADY_APPLIED':'PENDING',...(wrong?{forbidden:'unexpected canonical id'}:{})}]});};window.mountStockRead=()=>{handle?.dispose();document.body.replaceChildren();const panel=document.createElement('main');document.body.append(panel);qa.actor=S;handle=legacy.mountCityCommercialStock(panel,'seller','inventory',{enabled:true,mode:'test',ops0212:true,getSession:async()=>({user:{id:S}}),callRpc:async(name)=>{if(name!=='list_my_city_commercial_stock_dashboard')throw Error('nonread');return {mode:'test',actor_id:S,lots:[],dispatch:[{route_id:sample.DISPATCH.p_route_id,source_lot_id:LOT,transfer_id:null,lot_code:'QA lot',product_name:'QA art',owner_name:'QA seller',source_site:'QA source',destination_site:'QA distributor',quantity:3,status:'DISPATCH_READY'}],receive:[],history:[]};}});};},{sample,S,V,D,INS,T,LOT});await p.evaluate(()=>mountStockRead());await p.getByText('सर्वर के वर्तमान स्टॉक रिकॉर्ड दिख रहे हैं।').waitFor();assert.equal(await p.locator('input[name=evidence]').count(),0);assert.equal(await p.locator('form').count(),0);await p.evaluate(()=>mountStock('RECEIVE',{deny:true}));await p.getByText('स्वतंत्र आवंटित रिकॉर्ड की पुष्टि नहीं मिली। कोई नया काम नहीं भेजा जाएगा।').waitFor();assert.equal(await p.locator('form').count(),0);await p.evaluate(()=>mountStock('RECEIVE',{wrong:true}));await p.getByText('स्वतंत्र आवंटित रिकॉर्ड की पुष्टि नहीं मिली। कोई नया काम नहीं भेजा जाएगा।').waitFor();assert.equal(await p.locator('form').count(),0);for(const k of Object.keys(sample)){await p.evaluate(k=>mountStock(k),k);await p.getByRole('button',{name:'जाँचा काम दर्ज करें'}).waitFor();assert.equal(await p.locator('input:not([type=checkbox])').count(),0);await p.locator('input[type=checkbox]').check();await p.getByRole('button',{name:'जाँचा काम दर्ज करें'}).click();await p.getByText('सर्वर ने यह काम दर्ज होने की पुष्टि की।').waitFor();}assert.equal((await p.evaluate(()=>qa.calls)).length,4);
 const submit=p.getByRole('button',{name:'जाँचा काम दर्ज करें'});
 const confirm=p.locator('input[type=checkbox]');
 const count=()=>p.evaluate(()=>qa.calls.length);
 await p.evaluate(()=>mountStock('DISPATCH'));
 await submit.waitFor();await confirm.check();
 await p.evaluate(()=>{qa.recorded=true;});
 await submit.click();
 await p.getByText('सर्वर ने यह काम दर्ज होने की पुष्टि की।').waitFor();
 assert.equal(await count(),4,'a completed assignment must not send a second write from an open form');
 assert.equal(await submit.count(),0);

 await p.evaluate(()=>mountStock('DISPATCH'));
 await submit.waitFor();await confirm.check();
 await p.evaluate(()=>{qa.changedQuantity=2;});
 await submit.click();
 await p.getByText('निर्धारित मात्रा 2',{exact:true}).waitFor();
 await p.getByText('आवंटन बदल गया है। नए विवरण जाँचकर फिर पुष्टि करें।',{exact:true}).waitFor();
 assert.equal(await count(),4,'a changed quantity must wait for fresh confirmation');
 assert.equal(await confirm.isChecked(),false);
 await confirm.check();await submit.click();
 await p.getByText('सर्वर ने यह काम दर्ज होने की पुष्टि की।').waitFor();
 assert.equal(await count(),5);
 await p.evaluate(()=>mountStock('DISPATCH'));await p.getByRole('button',{name:'जाँचा काम दर्ज करें'}).waitFor();await p.evaluate(()=>{qa.actor=qa.V;});await p.locator('input[type=checkbox]').check();await p.getByRole('button',{name:'जाँचा काम दर्ज करें'}).click();await p.getByText('स्वतंत्र आवंटित रिकॉर्ड की पुष्टि नहीं मिली। कोई नया काम नहीं भेजा जाएगा।').waitFor();assert.equal((await p.evaluate(()=>qa.calls)).length,5);
 await p.evaluate(()=>mountStock('DISPATCH'));
 await confirm.check();
 const status=p.getByRole('status');
 await p.evaluate(()=>{qa.pauseVerification=true;qa.pauseAction=true;});
 await submit.press('Enter');
 await p.waitForFunction(()=>typeof qa.resumeVerification==='function');
 const checkingMessage=await status.textContent();
 const checkingFocus=await status.evaluate(node=>node===document.activeElement);
 await p.locator('form').dispatchEvent('submit',{cancelable:true});
 const countWhileChecking=await count();
 await p.evaluate(()=>qa.resumeVerification());
 await p.waitForFunction(()=>typeof qa.resumeAction==='function');
 const writingMessage=await status.textContent();
 const writingFocus=await status.evaluate(node=>node===document.activeElement);
 await p.locator('form').dispatchEvent('submit',{cancelable:true});
 const countWhileWriting=await count();
 await p.evaluate(()=>qa.resumeAction());
 await p.getByText('सर्वर ने यह काम दर्ज होने की पुष्टि की।').waitFor();
 assert.equal(checkingMessage,'दर्ज करने से पहले आवंटन की नवीन स्थिति जाँची जा रही है…');
 assert.equal(writingMessage,'स्वतंत्र आवंटन का काम सर्वर पर दर्ज हो रहा है…');
 assert(checkingFocus&&writingFocus,'status retains keyboard focus during check and submission');
 assert(await status.evaluate(node=>node===document.activeElement));
 assert.equal(countWhileChecking,5);
 assert.equal(countWhileWriting,6);
 assert.equal(await count(),6);
 await p.close();console.log('PASS 0215 opaque-handle mock source/inspection and custody, readback, no canonical IDs/SHA, wrong actor denied',width);}
const server=createServer((q,r)=>{if(q.url==='/'){r.setHeader('content-type','text/html');r.end('<!doctype html><html lang="hi"><body></body></html>');return;}if(!['/city-commercial-catalogue.js','/city-commercial-assigned-stock.mjs','/city-commercial-stock.js'].includes(q.url)){r.writeHead(404).end();return;}r.setHeader('content-type','text/javascript');r.end(fs.readFileSync(path.join(root,q.url.slice(1))));});
(async()=>{await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const w of [1440,390]){await run(b,w,'http://127.0.0.1:'+server.address().port);await stockRun(b,w,'http://127.0.0.1:'+server.address().port);}}finally{await b.close();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
