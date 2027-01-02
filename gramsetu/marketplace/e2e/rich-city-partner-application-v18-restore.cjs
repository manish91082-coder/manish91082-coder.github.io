// Exact partner chooser/readback; no unsupported generic partner role/action.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'..'),origin='https://gs-rich-partner.invalid',base=origin+'/gramsetu/marketplace/',uid=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111',A=uid(1),B=uid(2),X=uid(3),P=uid(4),sha=x=>createHash('sha256').update(x).digest('hex'),sourceSha='a'.repeat(40);
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html;charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
const fullOps=['read_city_commercial_enrollment_policy','read_my_city_commercial_enrollments','read_my_city_commercial_actor_activations','submit_city_commercial_enrollment','activate_my_city_commercial_buyer','read_my_city_commercial_delivery_status','submit_city_commercial_delivery_enrollment'];
const terms='QA independently reviewed terms',privacy='QA independently reviewed privacy',termsSha=sha(terms),privacySha=sha(privacy),pv='GRAMSETU-REGISTRATION-PRIVACY-1.0';
const row=(role,i,policyCurrent=true,intakeStatus='SUBMITTED')=>({role,enrollment_id:uid(i),policy_id:uid(i+10),policy_current:policyCurrent,intake_status:intakeStatus});
async function run(browser,width){
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});let actor=A,gate=false,write=false,malformed=false,denied=false,holdRead=null;const calls=[];
 await ctx.route('**/*',async r=>{const q=r.request(),u=new URL(q.url());if(u.origin!==origin)return r.abort();const json=(v,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(v)});if(u.pathname.startsWith('/api/')){const h=await q.allHeaders();assert.equal(h.authorization,undefined);if(u.pathname==='/api/gramsetu/auth/session')return actor?json({userId:actor,expiresAtMs:Date.now()+60000}):json({error:'authentication_required'},401);if(denied||actor===X||h['x-gramsetu-expected-actor']!==actor)return json({code:'AUTH_REQUIRED'},401);const args=q.postDataJSON(),method=u.pathname.split('/').at(-1);calls.push([actor,method,args]);
 if(u.pathname.startsWith('/api/gramsetu/ops/artifacts/text/')){assert.equal(actor,B);assert.deepEqual(args,{});return r.fulfill({status:200,contentType:'text/plain',body:method===termsSha?terms:privacy});}
 assert.equal(q.method(),'POST');assert(u.pathname.startsWith('/api/gramsetu/ops/private/'));if(method==='read_my_city_commercial_enrollments'){
  if(holdRead){const held=holdRead;holdRead=null;await held;}
  return json({value:actor===A?[row('DISTRIBUTOR',5),malformed?{...row('DELIVERY',6),policy_id:'invalid'}:row('DELIVERY',6,false,'SUBMITTED'),row('SELLER',7),row('PRODUCER',8)]:[]});}
 if(method==='read_city_commercial_enrollment_policy'){assert.equal(actor,B);assert(['DISTRIBUTOR','DELIVERY'].includes(args.p_role));return json({value:{role:args.p_role,policy_id:P,terms_version:'T1',privacy_version:pv,terms_sha256:termsSha,privacy_sha256:privacySha}});}
 if(method==='read_my_city_commercial_actor_activations'||method==='read_my_city_commercial_delivery_status')return json({value:[]});throw Error('No mutation or generic partner method admitted by test');}
 const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';if(rel==='rich-city-build.js'){const m={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:'b'.repeat(64),routes:{guest:[],private:[],operations:write?fullOps:['read_my_city_commercial_enrollments'],auth:['session'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{}},raw=JSON.stringify(m),digest=sha(raw),config={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:digest},artifact=JSON.stringify({version:'GS_OPS_APPROVED_TEXTS_V1',sourceSha,origin,mode:'test',reviewSha256:'c'.repeat(64),enrollmentArtifacts:{[P]:{role:width===390?'DELIVERY':'DISTRIBUTOR',termsVersion:'T1',privacyVersion:pv,termsSha,privacySha}},documentArtifacts:{}}),approval=gate?{version:'GS_RICH_OPS_UI_BINDING_V1',mode:'test',sourceSha,routeManifestSha256:digest,opsUiReviewSha256:'d'.repeat(64),groups:['partnerApplicationRead',...(write?(width===390?['deliveryEnrollment']:['applicant']):[])],artifactConfig:{manifestJson:artifact,manifestSha256:sha(artifact)}}:null;return r.fulfill({contentType:'text/javascript',body:'export const RICH_CITY_BUILD='+JSON.stringify(config)+';export const RICH_CITY_OPS_UI_BUILD='+JSON.stringify(approval)+';export const RICH_CITY_CATALOGUE_STOCK_BUILD=null;export const RICH_CITY_PACKET_UI_BUILD=null;export const RICH_CITY_AFTERCARE_UI_BUILD=null;export const RICH_CITY_REFUND_UI_BUILD=null;export const RICH_CITY_COLLECTION_UI_BUILD=null;'});}
 const f=path.join(root,rel==='index.html'?'rich-city-index.html':rel);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});return r.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});});
 const p=await ctx.newPage(),panel=p.locator('[data-rich-city-panel]'),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(base+'#/workspace/partner/application');await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(calls.length,0);gate=true;await p.reload();await p.getByRole('heading',{name:'वितरक',exact:true}).waitFor();await p.getByRole('heading',{name:'डिलीवरी पार्टनर',exact:true}).waitFor();assert.equal(await panel.getByText('नया आवेदन इस परीक्षण में स्वीकृत नहीं। केवल वर्तमान रिकॉर्ड पढ़ सकते हैं।').count(),2);assert.equal(await panel.getByText('स्वीकृत शर्तों की नई जाँच आवश्यक।').count(),1);assert.equal(await panel.getByRole('heading',{name:'विक्रेता',exact:true}).count(),0);assert.equal(await panel.locator('input,form').count(),0);assert(!(await panel.innerText()).includes(uid(5)));
 const refresh=panel.getByRole('button',{name:'स्थिति फिर जाँचें',exact:true});
 const live=panel.getByRole('status');
 const expectedStatus='अपने खाते में वितरक के 1 और डिलीवरी पार्टनर के 1 आवेदन मिले। भूमिका की मंज़ूरी अलग से जाँची जाएगी।';
 let releaseRead;
 holdRead=new Promise(resolve=>{releaseRead=resolve;});
 const requested=p.waitForRequest(q=>q.url().endsWith('/read_my_city_commercial_enrollments'));
 const beforeRefresh=calls.length;
 try{
  await refresh.focus();
  await p.keyboard.press('Enter');
  await requested;
  assert.equal(await live.innerText(),'अपने आवेदन जाँचे जा रहे हैं।');
  assert(await refresh.evaluate(button=>button===document.activeElement),'partner refresh must retain keyboard focus while loading');
  assert.equal(await refresh.getAttribute('aria-disabled'),'true');
  await p.keyboard.press('Space');
 }finally{releaseRead();}
 await panel.getByText(expectedStatus,{exact:true}).waitFor();
 assert.equal(await live.innerText(),expectedStatus);
 assert.equal(await live.getAttribute('aria-live'),'polite');
 assert.equal(await refresh.getAttribute('aria-disabled'),null);
 assert(await refresh.evaluate(button=>button===document.activeElement));
 assert.equal(calls.length,beforeRefresh+1);
 await p.reload();
 await panel.getByText(expectedStatus,{exact:true}).waitFor();
 assert.equal(await live.innerText(),expectedStatus);
 malformed=true;await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await p.getByText('अपने पार्टनर आवेदन की वर्तमान पुष्टि नहीं मिली।').waitFor();assert.equal(await panel.locator('article').count(),0);malformed=false;
 actor=X;await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));assert.equal(await panel.locator('article').count(),0);await p.reload();await p.getByText('निजी रिकॉर्ड उपलब्ध नहीं हैं। अनुमति या खाते की स्थिति फिर जाँचें।').waitFor();assert.equal(await panel.getByRole('button',{name:'स्थिति फिर जाँचें',exact:true}).count(),1);assert.equal(await panel.locator('article').count(),0);actor=B;write=true;await p.reload();await p.getByText('अपने खाते में इस भूमिका का आवेदन नहीं मिला।').first().waitFor();const enabledRole=width===390?'डिलीवरी पार्टनर':'वितरक',disabledRole=width===390?'वितरक':'डिलीवरी पार्टनर';await p.getByRole('link',{name:enabledRole+' का अलग नियंत्रित आवेदन / स्थिति'}).waitFor();assert.equal(await panel.getByRole('link',{name:disabledRole+' का अलग नियंत्रित आवेदन / स्थिति'}).count(),0);assert.equal(await panel.locator('form').count(),0);
 await p.getByRole('link',{name:enabledRole+' का अलग नियंत्रित आवेदन / स्थिति'}).click();await p.getByText('जाँची शर्तें उपलब्ध हैं। पढ़कर अलग-अलग पुष्टि करें।').waitFor();assert.equal(await p.locator('[data-city-commercial-enrollment='+(width===390?'DELIVERY':'DISTRIBUTOR')+']').count(),1);
 assert(!calls.some(x=>x[1].startsWith('submit_')));const count=calls.length;await p.goto(base+'#/workspace/partner/application/extra');await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(calls.length,count);assert.deepEqual(errors,[]);await ctx.close();console.log('PASS V18 own partner role selection status read, distinct admitted distributor form, unrelated/foreign/default-closed, no generic mutation',width);
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const w of [1440,390])await run(b,w);}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1);});
