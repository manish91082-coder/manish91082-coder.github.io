// Dedicated 0227 reviewed TEST-only native route contract, browser network intercepted.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'..'),origin='https://gs-rich-delivery-new.invalid',base=origin+'/gramsetu/marketplace/',uid=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111',A=uid(1),V=uid(2),O=uid(3),X=uid(4),E=uid(5),POL=uid(6),DP=uid(7),DOC=uid(8),AS=uid(9),sha=x=>createHash('sha256').update(x).digest('hex'),sourceSha='a'.repeat(40),terms='काल्पनिक डिलीवरी परीक्षण शर्तें',privacy='काल्पनिक निजता सूचना',template='काल्पनिक स्वीकृत कार्ड',termsSha=sha(terms),privacySha=sha(privacy),templateSha=sha(template),pv='GRAMSETU-REGISTRATION-PRIVACY-1.0';
const acceptedAt='2026-12-24T12:00:00Z',issuedAt='2026-12-24T12:10:00Z';
const methods=['read_city_commercial_enrollment_policy','read_my_city_commercial_enrollments','read_my_city_commercial_delivery_status','submit_city_commercial_delivery_enrollment','list_my_city_commercial_membership_documents','read_my_city_commercial_membership_document','issue_my_city_commercial_membership_document','list_my_city_commercial_enrollment_review_work','act_my_city_commercial_enrollment_review','approve_my_city_commercial_delivery_assignment'];
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html;charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
async function run(browser,width){
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});let actor=A,gate=false,submitted=false,attested=false,bound=false,admission=false,issued=false,expired=false,missing=false,lostResponse=false,hideOwnEnrollment=false,hideIssuedDocument=false,requests=[],holdDeliveryRead=null;const calls=[];
 const row=()=>({enrollment_id:E,policy_id:POL,role:'DELIVERY',policy_current:true,intake_status:'SUBMITTED'}),status=()=>({enrollment_id:E,intake_status:'SUBMITTED',admission_id:admission?uid(10):null,admission_current:admission,transport_mode:null,max_daily_deliveries:null,max_load_grams:null,home_delivery_active:false,coverage:[]}),assignment=()=>({assignment_id:AS,enrollment_id:E,role:'DELIVERY',organisation_display_name:'काल्पनिक डिलीवरी',district:'उज्जैन',pincode:'456001',application_status:'APPROVED_IN_PRINCIPLE',is_reviewer:actor===V,is_operations:actor===O,attested,pending_bound:bound,activation_recorded:false,capability_current:false,identity_ready:true,site_ready:true,can_attest:actor===V&&!attested,can_bind:actor===O&&attested&&!bound,can_activate:actor===O&&bound});
 await ctx.route('**/*',async r=>{const q=r.request(),u=new URL(q.url());if(u.origin!==origin)return r.abort();const json=(v,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(v)});if(u.pathname.startsWith('/api/')){const h=await q.allHeaders();assert.equal(h.authorization,undefined);if(u.pathname==='/api/gramsetu/auth/session')return json({userId:actor,expiresAtMs:Date.now()+60000});if(h['x-gramsetu-expected-actor']!==actor)return json({code:'AUTH_REQUIRED'},401);assert.equal(q.method(),'POST');const args=q.postDataJSON();calls.push([u.pathname,actor,args]);if(u.pathname.startsWith('/api/gramsetu/ops/artifacts/text/')){assert([A,X].includes(actor));assert.deepEqual(args,{});const t={ [termsSha]:terms,[privacySha]:privacy,[templateSha]:template}[u.pathname.split('/').at(-1)];assert.ok(t);return r.fulfill({status:200,contentType:'text/plain',body:t});}
 const m=u.pathname.split('/').at(-1);assert(u.pathname.startsWith('/api/gramsetu/ops/private/')&&methods.includes(m));
 if(m===methods[0])return json({value:{role:'DELIVERY',policy_id:POL,terms_version:'T1',privacy_version:pv,terms_sha256:termsSha,privacy_sha256:privacySha}});
 if(m===methods[1])return json({value:actor===A&&submitted&&!hideOwnEnrollment?[row()]:[]});
 if(m===methods[2]){
  if(holdDeliveryRead){
   const hold=holdDeliveryRead;holdDeliveryRead=null;
   hold.started();await hold.ready;
  }
  return json({value:actor===A&&submitted&&!hideOwnEnrollment?[status()]:[]});
 }
 if(m===methods[3]){assert.equal(actor,A);assert.equal(args.p_policy_id,POL);assert.equal(args.p_terms_sha256,termsSha);assert.equal(args.p_privacy_sha256,privacySha);assert.equal(args.p_confirmed,true);assert.equal(args.p_payload.profile.partner_type,'DELIVERY');assert.equal(args.p_payload.application_type,'DELIVERY');assert.equal(args.p_payload.operating_site.pincode,'456001');assert(!Object.hasOwn(args,'p_role'));requests.push(args.p_request_id);if(expired)return json({code:'DENIED'},403);submitted=true;if(lostResponse)return r.abort();return json({value:E});}
 if(m===methods[4])return json({value:actor===A&&submitted?[{...row(),role_current:admission,accepted_at:acceptedAt,privacy_version:pv,terms_version:'T1',terms_sha256:termsSha,templates:[{document_policy_id:DP,kind:'ROLE_CARD',template_version:'D1',template_sha256:templateSha,can_issue:admission,document_id:issued&&!hideIssuedDocument?DOC:null}]}]:[]});
 if(m===methods[5]){assert.equal(actor,A);assert.deepEqual(args,{p_document_id:DOC});return json({value:{document_id:DOC,kind:'ROLE_CARD',role:'DELIVERY',template_version:'D1',template_sha256:templateSha,policy_id:POL,terms_version:'T1',privacy_version:pv,terms_sha256:termsSha,official_government_credential:false,digital_signature:false,status:'CURRENT_GRAMSETU_ROLE',issued_at:issuedAt,accepted_at:acceptedAt}});}
 if(m===methods[6]){assert.equal(actor,A);assert(admission);assert.equal(args.p_enrollment_id,E);assert.equal(args.p_document_policy_id,DP);assert(args.p_confirmed);issued=true;return json({value:DOC});}
 if(m===methods[7])return json({value:!expired&&[V,O].includes(actor)&&submitted?[assignment()]:[]});
 if(m===methods[8]){assert.equal(args.p_assignment,AS);assert.equal(args.p_confirmed,true);if(expired)return json({code:'DENIED'},403);if(args.p_action==='ATTEST'){assert.equal(actor,V);attested=true;}else{assert.equal(args.p_action,'BIND_PENDING');assert.equal(actor,O);assert(attested);bound=true;}return json({value:{assignment_id:AS,enrollment_id:E,action:args.p_action,sale_ready:false}});}
 throw Error('Dedicated final admission must not be exposed without staff readback');
 }
 const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';
 if(rel==='rich-city-build.js'){const m={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:'b'.repeat(64),routes:{guest:[],private:[],operations:missing?methods.filter(x=>x!==methods[3]):methods,auth:['session'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{}},raw=JSON.stringify(m),digest=sha(raw),config={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:digest},artifact=JSON.stringify({version:'GS_OPS_APPROVED_TEXTS_V1',sourceSha,origin,mode:'test',reviewSha256:'c'.repeat(64),enrollmentArtifacts:{[POL]:{role:'DELIVERY',termsVersion:'T1',privacyVersion:pv,termsSha,privacySha}},documentArtifacts:{[DP]:{templateVersion:'D1',sha256:templateSha}}}),approval=gate?{version:'GS_RICH_OPS_UI_BINDING_V1',mode:'test',sourceSha,routeManifestSha256:digest,opsUiReviewSha256:'d'.repeat(64),groups:['deliveryRead','deliveryEnrollment','deliveryDocuments','deliveryReview'],artifactConfig:{manifestJson:artifact,manifestSha256:sha(artifact)}}:null;return r.fulfill({contentType:'text/javascript',body:'export const RICH_CITY_BUILD='+JSON.stringify(config)+';export const RICH_CITY_OPS_UI_BUILD='+JSON.stringify(approval)+';export const RICH_CITY_CATALOGUE_STOCK_BUILD=null;export const RICH_CITY_PACKET_UI_BUILD=null;export const RICH_CITY_AFTERCARE_UI_BUILD=null;export const RICH_CITY_REFUND_UI_BUILD=null;export const RICH_CITY_COLLECTION_UI_BUILD=null;'});}
 const f=path.join(root,rel==='index.html'?'rich-city-index.html':rel);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});return r.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});});
 const p=await ctx.newPage(),panel=p.locator('[data-rich-city-panel]'),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(base+'#/apply/delivery');await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(calls.length,0);gate=true;missing=true;await p.reload();await p.getByText('अपने खाते में डिलीवरी आवेदन का रिकॉर्ड नहीं मिला। नया पंजीकरण अभी बंद है।').waitFor();assert.equal(await panel.locator('form').count(),0);missing=false;await p.goto(base+'#/workspace/delivery/overview');await p.reload();
 await p.getByText(/अपने खाते में डिलीवरी आवेदन का रिकॉर्ड नहीं मिला/).waitFor();
 const apply=panel.getByRole('link',{name:'नया परीक्षण डिलीवरी आवेदन खोलें',exact:true});
 assert.equal(await apply.count(),1,'an admitted empty delivery dashboard must provide the existing test application link');
 assert.equal(requests.length,0);
 const refresh=panel.getByRole('button',{name:'स्थिति फिर जाँचें',exact:true});
 const statusReads=()=>calls.filter(([name])=>name.endsWith('/'+methods[2])).length;
 const beforeRefresh=statusReads();
 let started,release;
 const observed=new Promise(resolve=>{started=resolve;});
 const ready=new Promise(resolve=>{release=resolve;});
 holdDeliveryRead={started,ready};
 try{
  await refresh.press('Enter');
  await observed;
  await panel.getByText('अपना रिकॉर्ड जाँचा जा रहा है।',{exact:true}).waitFor();
  assert.equal(await refresh.evaluate(button=>document.activeElement===button),true,'delivery refresh must retain keyboard focus while loading');
  assert.equal(await refresh.getAttribute('aria-disabled'),'true');
  await p.keyboard.press('Space');
  assert.equal(statusReads(),beforeRefresh+1);
 }finally{release();}
 await apply.waitFor();
 assert.equal(await refresh.evaluate(button=>document.activeElement===button),true);
 assert.equal(await refresh.getAttribute('aria-disabled'),null);
 assert.equal(statusReads(),beforeRefresh+1);
 await panel.getByText(/नया आवेदन केवल परीक्षण के लिए है/).waitFor();
 await apply.press('Enter');
 await p.getByText('जाँची शर्तें उपलब्ध हैं। पढ़कर अलग-अलग पुष्टि करें।').waitFor();
 async function fill(){const f=panel.locator('form');for(const [k,v] of Object.entries({public_name:'QA partner',representative_name:'QA rep',site_name:'QA site',village:'QA village',district:'Ujjain',pincode:'456001'}))await f.locator('[name='+k+']').fill(v);await f.locator('input[type=checkbox]').evaluateAll(xs=>xs.forEach(x=>x.click()));return f;}
 expired=true;let f=await fill();await f.getByRole('button',{name:'पुष्टि करके आवेदन भेजें'}).click();await p.getByText('निजी रिकॉर्ड उपलब्ध नहीं हैं। अनुमति या खाते की स्थिति फिर जाँचें।').waitFor();assert.equal(await panel.getByRole('button',{name:'स्थिति फिर जाँचें',exact:true}).count(),1);assert.equal(await panel.locator('form').count(),0);assert.equal(submitted,false);assert.equal(requests.length,1);
 expired=false;await p.reload();await p.getByText('जाँची शर्तें उपलब्ध हैं। पढ़कर अलग-अलग पुष्टि करें।').waitFor();f=await fill();lostResponse=true;await f.getByRole('button',{name:'पुष्टि करके आवेदन भेजें'}).click();await p.getByText('काम का परिणाम अभी सत्यापित नहीं हुआ। पहले स्थिति फिर जाँचें। बिना जाँच दोबारा आवेदन या भुगतान न करें।').waitFor();assert.equal(requests.length,2);assert.notEqual(requests[0],requests[1]);assert.equal(submitted,true);lostResponse=false;await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await p.getByText('सर्वर से अपना आवेदन मिल गया।').waitFor();assert.equal(requests.length,2);
 hideOwnEnrollment=true;
 const oldReference=panel.locator('[data-enrollment-reference]');
 const formRefresh=panel.getByRole('button',{name:'स्थिति फिर जाँचें',exact:true});
 await formRefresh.press('Enter');
 await p.waitForFunction(()=>document.querySelector('[data-city-commercial-enrollment] [data-refresh]')?.getAttribute('aria-disabled')===null);
 assert.equal(await panel.locator('form').count(),0,'a stale applicant list must not reopen an already verified enrollment submission');
 const missingReference='पहले दर्ज आवेदन नई सूची में नहीं मिला। नया आवेदन न भेजें। स्थिति फिर जाँचें।';
 await panel.getByText(missingReference,{exact:true}).waitFor();
 assert.equal(await oldReference.count(),0);
 await p.goto(base+'#/workspaces');
 await p.getByRole('heading',{name:'GramSetu के कार्य क्षेत्र'}).waitFor();
 await p.goto(base+'#/workspace/partner/delivery-application');
 await panel.getByText(missingReference,{exact:true}).waitFor();
 assert.equal(await panel.locator('form').count(),0);
 assert.equal(requests.length,2);
 hideOwnEnrollment=false;
 await formRefresh.press('Enter');
 await panel.getByText('सर्वर से अपना आवेदन मिल गया।').waitFor();
 assert.equal(await oldReference.textContent(),E);
 actor=V;await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));await p.goto(base+'#/workspace/verifier/enrollment');await p.reload();await p.getByRole('button',{name:'स्वतंत्र पुष्टि दर्ज करें'}).waitFor();expired=true;await panel.locator('form input').check();await panel.locator('form button').click();await p.getByText('काम की पुष्टि नहीं मिली। स्थिति जाँचें; उसी काम की फिर पुष्टि करें। स्वतः दोबारा नहीं भेजा जाएगा।').waitFor();assert.equal(attested,false);expired=false;await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await panel.locator('form input').check();await panel.locator('form button').click();await p.getByText('स्वतंत्र पुष्टि दर्ज, अलग संचालन मंज़ूरी बाकी।').waitFor();assert(attested);
 actor=O;await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));await p.goto(base+'#/workspace/operations/enrollment');await p.reload();await p.getByRole('button',{name:'लंबित संस्था दर्ज करें'}).waitFor();await panel.locator('form input').check();await panel.locator('form button').click();await p.getByText('प्रारंभिक संस्था लंबित; डिलीवरी की स्वतंत्र अंतिम मंज़ूरी इस स्क्रीन पर अभी बंद है।').waitFor();assert(bound);assert.equal(await panel.locator('form').count(),0);
 actor=A;await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));await p.goto(base+'#/workspace/delivery/documents');await p.reload();await p.getByText('यह दस्तावेज़ वर्तमान मंज़ूरी में उपलब्ध नहीं है।').waitFor();assert.equal(await panel.locator('form').count(),0);admission=true;await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await p.getByRole('button',{name:'दस्तावेज़ जारी करें'}).waitFor();await panel.locator('form input').check();await panel.locator('form button').click();await p.getByRole('button',{name:'प्रिंट योग्य HTML डाउनलोड करें'}).waitFor();assert(issued);
 const documentRefresh=panel.getByRole('button',{name:'स्थिति फिर जाँचें',exact:true});
 hideIssuedDocument=true;
 await documentRefresh.press('Enter');
 await panel.getByText('अपने खाते की स्थिति सर्वर से जाँची गई।',{exact:true}).waitFor();
 assert.equal(await panel.getByRole('button',{name:'दस्तावेज़ जारी करें',exact:true}).count(),0,'a stale membership list must not offer to reissue a known document');
 const missingDocument='पहले जारी दस्तावेज़ नई सूची में नहीं मिला। नया दस्तावेज़ न माँगें। स्थिति फिर जाँचें।';
 await panel.getByText(missingDocument,{exact:true}).waitFor();
 assert.equal(await panel.getByRole('button',{name:'प्रिंट योग्य HTML डाउनलोड करें'}).count(),0);
 await p.goto(base+'#/workspace/delivery/overview');
 await panel.getByRole('heading',{name:'डिलीवरी पार्टनर · आवेदन की स्थिति',exact:true}).waitFor();
 await p.goto(base+'#/workspace/delivery/documents');
 await panel.getByText(missingDocument,{exact:true}).waitFor();
 assert.equal(await panel.getByRole('button',{name:'दस्तावेज़ जारी करें',exact:true}).count(),0);
 hideIssuedDocument=false;
 await documentRefresh.press('Enter');
 await panel.getByRole('button',{name:'दस्तावेज़ खोलें',exact:true}).click();
 await panel.getByRole('button',{name:'प्रिंट योग्य HTML डाउनलोड करें'}).waitFor();
 assert.equal(calls.filter(([name])=>name.endsWith('/issue_my_city_commercial_membership_document')).length,1);
 actor=X;await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));assert.equal(await panel.getByRole('button',{name:'प्रिंट योग्य HTML डाउनलोड करें'}).count(),0);await p.goto(base+'#/workspace/delivery/overview');await p.reload();await p.getByText('अपने खाते में डिलीवरी आवेदन का रिकॉर्ड नहीं मिला।').waitFor();assert.equal(await panel.getByRole('heading',{name:'मेरा डिलीवरी आवेदन'}).count(),0);
 await panel.getByRole('link',{name:'नया परीक्षण डिलीवरी आवेदन खोलें',exact:true}).click();
 await p.getByText('जाँची शर्तें उपलब्ध हैं। पढ़कर अलग-अलग पुष्टि करें।').waitFor();
 assert.equal(await panel.locator('[data-enrollment-reference]').count(),0);
 assert.equal(requests.length,2);
 assert(!calls.some(([name])=>name.endsWith('/approve_my_city_commercial_delivery_assignment')));assert.deepEqual(errors,[]);await ctx.close();console.log('PASS dedicated 0227 enrollment, idempotent readback, assigned review only, current delivery documents, actor/expired gates',width);
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const w of [1440,390])await run(b,w);}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1);});
