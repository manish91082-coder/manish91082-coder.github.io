// 0228 + 0229 independently reviewed, intercepted TEST-only source.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..'),origin='https://gs-rich-dashboard.invalid',base=origin+'/gramsetu/marketplace/',uid=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111',A=uid(1),S=uid(2),F=uid(3),D=uid(4),C=uid(5),X=uid(6),FIN=uid(7),draft=uid(8),sha=x=>createHash('sha256').update(x).digest('hex'),sourceSha=process.env.GS_EXPECTED_SOURCE_SHA;
assert.match(sourceSha,/^[a-f0-9]{40}$/);assert.equal(require('node:child_process').execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),sourceSha);
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html;charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
const kinds={seller:'SELLER_PAYABLE',franchise:'FRANCHISE_SELLER_PAYABLE',counter:'COUNTER_PAYABLE',producer:'PRODUCER_NO_DIRECT_ALLOCATION',finance:'FINANCE_ASSIGNED_ORDER'},actors={seller:S,franchise:F,counter:C,producer:A,finance:FIN};
const ops=['read_my_city_commercial_actor_activations','read_my_city_commercial_enrollments','list_my_city_commercial_catalogue_work','read_my_city_commercial_catalogue_permissions','list_my_city_commercial_stock_dashboard','read_my_city_commercial_delivery_status','list_my_reviewed_packet_actions'];
async function run(browser,width){
 const packetExpiry=new Date(Date.now()+600000).toISOString();
 let duplicateListing=false;
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});let actor=A,gate=false,badDigest=false,revoked=false,staleAfter=false,activationReads=0,badRow=false,statementDenied=false,packetGate=false,applied=false,wrongStock=false,listingMode='draft',foreign=false,permitReads=0,holdListing=null;const calls=[];
 await ctx.route('**/*',async r=>{const q=r.request(),u=new URL(q.url());if(u.origin!==origin)return r.abort();const json=(v,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(v)});if(u.pathname.startsWith('/api/')){const h=await q.allHeaders();assert.equal(h.authorization,undefined);if(u.pathname==='/api/gramsetu/auth/session')return json({userId:actor,expiresAtMs:Date.now()+60000});if(h['x-gramsetu-expected-actor']!==actor)return json({code:'AUTH_REQUIRED'},401);assert.equal(q.method(),'POST');const args=q.postDataJSON();calls.push([u.pathname,actor,args]);
 const sm=/^\/api\/gramsetu\/beneficiary-statements\/(seller|franchise|counter|producer|finance)\/list$/.exec(u.pathname);
 if(sm){const role=sm[1];assert.deepEqual(Object.keys(args),['offset']);if(actors[role]!==actor||statementDenied)return json({error:'statement_unavailable'},403);const row={label:'GS-ST-ABCDEF012345',kind:kinds[role],state:role==='producer'?'NO_DIRECT_PRODUCER_ALLOCATION':'REVIEWED_STATEMENT_MATCH',amountMinor:role==='producer'?null:12000,currency:'INR',reviewCurrent:role!=='producer',paidBySystem:false};if(role==='finance')Object.assign(row,{capturedMinor:13000,refundedMinor:0,providerFeeMinor:1000,providerFeeTaxMinor:0,sellerPayableMinor:10000,counterPayableMinor:500,commissionPayableMinor:500,merchantServicePayableMinor:500,taxLiabilityMinor:500});if(badRow)row.providerId='secret-provider';return json({testOnly:true,scope:'PICKUP_AND_EXACT_WHOLESALE',rows:args.offset===0?[row]:[],nextOffset:args.offset===0?20:null,wholesale:args.offset===0&&['seller','franchise'].includes(role)?[{label:'GS-WH-ABCDEF012345',kind:role==='seller'?'SUPPLIER_PAID_EVIDENCE':'FRANCHISE_PURCHASE_EVIDENCE',state:'RECORDED_PAID_TITLE',amountMinor:33000,currency:'INR',paidBySystem:false}]:[],wholesaleTruncated:false,payoutsEnabled:false});}
 const m=u.pathname.split('/').at(-1),role=actor===A?'PRODUCER':actor===S?'SELLER':actor===F?'FRANCHISE':actor===D?'DISTRIBUTOR':'OTHER';
 if(m===ops[0]){activationReads++;return json({value:role==='OTHER'?[]:[{role,activation_id:uid(9),capability_current:!revoked&&!(staleAfter&&activationReads>1)}]});}
 if(m===ops[1])return json({value:role==='OTHER'?[]:[{role,policy_current:true,review_attested:true,private_evidence_current:true,intake_status:'APPROVED',membership_status:'ACTIVE',private_secret:'never display'}]});
 if(m===ops[2]){if(holdListing)await holdListing;const row={draft_id:draft,product_name:'QA authored craft',variant_name:'कपड़ा',producer_name:'QA producer',seller_name:'QA seller',pack_quantity:1,pack_unit:'piece',price_minor:2500,producer_confirmed:listingMode!=='draft',reviewed:listingMode!=='draft',sku_id:listingMode==='draft'?null:uid(22),listing_id:listingMode==='draft'?null:listingMode==='bad'?'invalid':uid(23)};return json({value:duplicateListing?[row,{...row,product_name:'Conflicting draft',listing_id:null}]:[row]});}
 if(m===ops[3]){assert.deepEqual(args,{p_draft:draft});permitReads++;return json({value:{draft_id:draft,is_author:actor===S&&!revoked&&!(foreign&&permitReads>1)}});}
 if(m===ops[4])return json({value:{actor_id:wrongStock?X:actor,mode:'test',lots:[{product_name:'QA lot',location_name:'QA site',view_scope:'CUSTODY',reviewable_available_quantity:2,active_held_quantity:1,sale_scope_status:'TEST',private_secret:'never display'}],dispatch:[],receive:[]}});
 if(m===ops[6]){assert.deepEqual(args,{p_limit:20});return json({value:actor===S&&!revoked?[{action_handle:uid(42),operation:'receive_city_commercial_source_inventory',label_hi:'QA Ujjain source receipt',planned_quantity:1,accepted_quantity:null,site_label_hi:'QA site',expires_at:packetExpiry,status:applied?'ALREADY_APPLIED':'PENDING'}]:[]});}
 if(u.pathname==='/api/gramsetu/ops/packet-action'){assert.equal(actor,S);assert.deepEqual(args,{p_handle:uid(42),p_confirmed:true});assert.equal(applied,false);applied=true;return json({value:{status:'APPLIED'}});}
 if(m===ops[5])return json({value:actor===D?[{admission_current:!revoked,coverage:[{district:'उज्जैन',pincode:'456001',daily_capacity:3,status:'REVIEWED_PENDING_ROUTE'}],home_delivery_active:false}]:[]});
 if(m==='list_my_city_commercial_operations_work'){assert.equal(actor,F);assert.equal(args.p_operation,'HANDOVER');return json({value:{actor_id:actor,mode:'test',operation:'HANDOVER',rows:[]}});}
 throw Error('unexpected '+m);}
 const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';
 if(rel==='rich-city-build.js'){const m={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:'b'.repeat(64),routes:{guest:[],private:[],operations:ops,auth:['session'],payment:[],packet:['action'],aftercare:['list_my_city_commercial_operations_work'],refundStatus:[]},offerArtifacts:{}},raw=JSON.stringify(m),digest=sha(raw),config={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:digest},artifact=JSON.stringify({version:'GS_OPS_APPROVED_TEXTS_V1',sourceSha,origin,mode:'test',reviewSha256:'c'.repeat(64),enrollmentArtifacts:{},documentArtifacts:{}}),approval=gate?{version:'GS_RICH_OPS_UI_BINDING_V1',mode:'test',sourceSha,routeManifestSha256:digest,opsUiReviewSha256:'d'.repeat(64),groups:['dashboardRead'],artifactConfig:{manifestJson:artifact,manifestSha256:sha(artifact)}}:null,stmt=JSON.stringify({version:'GS_BENEFICIARY_STATEMENT_ROUTE_V1',mode:'test',origin,sourceSha,routeManifestSha256:digest,hostReviewSha256:'e'.repeat(64),aclSha256:'e745865e707ccc305ba9b946c7073a9338b6ae7000943753e771426b81998cf3',roles:Object.keys(kinds)}),statement=gate?{version:'GS_RICH_BENEFICIARY_UI_V1',manifestJson:stmt,manifestSha256:badDigest?'f'.repeat(64):sha(stmt)}:null;return r.fulfill({contentType:'text/javascript',body:'export const RICH_CITY_BUILD='+JSON.stringify(config)+';export const RICH_CITY_OPS_UI_BUILD='+JSON.stringify(approval)+';export const RICH_CITY_CATALOGUE_STOCK_BUILD='+JSON.stringify(gate?{version:'GS_RICH_CATALOGUE_STOCK_V1',mode:'test',sourceSha,routeManifestSha256:digest,uiReviewSha256:'e'.repeat(64),groups:['catalogueRead']}:null)+';export const RICH_CITY_PACKET_UI_BUILD='+JSON.stringify(packetGate?{version:'GS_RICH_PACKET_UI_V1',mode:'test',sourceSha,routeManifestSha256:digest,uiReviewSha256:'e'.repeat(64)}:null)+';export const RICH_CITY_AFTERCARE_UI_BUILD=null;export const RICH_CITY_REFUND_UI_BUILD=null;export const RICH_CITY_COLLECTION_UI_BUILD=null;export const RICH_CITY_STATEMENT_UI_BUILD='+JSON.stringify(statement)+';'});}
 const f=path.join(root,rel==='index.html'?'rich-city-index.html':rel);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});return r.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});});
 const p=await ctx.newPage(),panel=p.locator('[data-rich-city-panel]'),errors=[];p.on('pageerror',e=>errors.push(e.message));
 async function route(hash){await p.goto(base+'#'+hash);}async function switchActor(a,hash){actor=a;await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));assert.equal(await panel.getByText('GS-ST-ABCDEF012345').count(),0);await route(hash);await p.reload();}
 const overview='/workspace/seller/products',receive='/workspace/seller/source-receipt',nav=panel.getByRole('navigation',{name:'विक्रेता के अगले स्वतंत्र माल कार्य'}),action=()=>calls.filter(x=>x[0].endsWith('/packet-action')).length;
 actor=S;await route(overview);await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(calls.length,0);
 gate=true;await p.reload();await p.getByText('अपने खाते की स्थिति सर्वर से जाँची गई।').waitFor();assert.equal(await nav.count(),0);
 packetGate=true;await p.reload();await p.getByText('अपने खाते की स्थिति सर्वर से जाँची गई।').waitFor();assert.equal(await nav.count(),0);
 listingMode='bad';await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await p.getByText('सूची की पूर्ण पुष्टि नहीं मिली। स्टॉक या बिक्री की मंज़ूरी नहीं।').waitFor();assert.equal(await nav.count(),0);
 listingMode='published';await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await nav.waitFor();assert.equal(await nav.getByRole('link').count(),1);assert.equal(action(),0);
 const refresh=p.getByRole('button',{name:'स्थिति फिर जाँचें'});
 const listingReads=()=>calls.filter(([url])=>url.endsWith('/'+ops[2])).length;
 const duplicatePermissionReads=permitReads;
 duplicateListing=true;
 await refresh.press('Enter');
 await p.getByText('अधिकृत सूची उपलब्ध नहीं। कोई काम नहीं भेजा गया।',{exact:true}).waitFor({timeout:3500});
 assert.equal(permitReads,duplicatePermissionReads);
 assert.equal(await nav.count(),0);
 assert.equal(await panel.getByText(/QA authored craft|Conflicting draft/).count(),0);
 assert.equal(action(),0);
 duplicateListing=false;
 await refresh.press('Enter');
 await nav.waitFor();
 assert.equal(await panel.getByRole('heading',{name:/QA authored craft/}).count(),1);
 console.log('PASS contradictory duplicate seller draft hides rows and permissions until clean refresh',width);
 const beforeRefresh=listingReads();
 let releaseListing;
 holdListing=new Promise(resolve=>{releaseListing=resolve;});
 listingMode='bad';
 await refresh.focus();
 await p.keyboard.press('Enter');
 try{
  await p.getByText('स्थिति जाँची जा रही है…',{exact:true}).waitFor();
  assert.equal(await nav.count(),0);
  assert.equal(await refresh.evaluate(button=>document.activeElement===button),true);
  assert.equal(await refresh.getAttribute('aria-disabled'),'true');
  await p.keyboard.press('Enter');
  await p.keyboard.press('Space');
 }finally{const release=releaseListing;holdListing=null;release();}
 await p.getByText('सूची की पूर्ण पुष्टि नहीं मिली। स्टॉक या बिक्री की मंज़ूरी नहीं।').waitFor();
 assert.equal(await nav.count(),0);
 assert.equal(listingReads(),beforeRefresh+1);
 assert.equal(await refresh.evaluate(button=>document.activeElement===button),true);
 listingMode='published';
 permitReads=0;foreign=true;await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await p.getByText('अपने खाते की स्थिति सर्वर से जाँची गई।').waitFor();assert.equal(await nav.count(),0);foreign=false;
 await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await nav.waitFor();await nav.getByRole('link',{name:'मूल स्थल पर माल प्राप्ति का आवंटन जाँचें'}).click();
 await p.getByRole('heading',{name:'QA Ujjain source receipt'}).waitFor();assert.equal(action(),0);await panel.locator('input[type=checkbox]').check();await panel.getByRole('button',{name:'जाँचा काम दर्ज करें'}).click();await panel.getByText('सर्वर ने यह काम दर्ज होने की पुष्टि की।').waitFor();assert.equal(action(),1);
 await switchActor(X,overview);await p.getByText('अपने खाते की स्थिति सर्वर से जाँची गई।').waitFor();assert.equal(await nav.count(),0);assert.equal(await panel.getByText('QA authored craft',{exact:false}).count(),0);await route(receive);await p.getByText('अभी कोई चालू स्वतंत्र आवंटन नहीं।').waitFor();assert.equal(await panel.locator('form').count(),0);assert.equal(action(),1);
 await route(receive+'/extra');await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(action(),1);
 assert.deepEqual(errors,[]);await ctx.close();console.log('PASS exact seller published catalogue -> source receipt, malformed/unpublished/revoked/foreign/default close',width);
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const w of [1440,390])await run(b,w);}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1);});
