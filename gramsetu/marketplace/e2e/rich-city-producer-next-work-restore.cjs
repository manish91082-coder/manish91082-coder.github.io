// Current producer scoped next-work navigation; exact source fixture, read-only.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'..'),origin='https://gs-producer-next.invalid',base=origin+'/gramsetu/marketplace/',id=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111',A=id(1),B=id(2),D=id(3),P=id(4),foreignDraft=id(5),sha=x=>createHash('sha256').update(x).digest('hex'),sourceSha='a'.repeat(40);
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html;charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
const ops=['read_my_city_commercial_actor_activations','read_my_city_commercial_enrollments','list_my_city_commercial_catalogue_work','read_my_city_commercial_catalogue_permissions'];
async function run(browser,width){const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});let actor=A,gate=false,catalogueGate=false,badDigest=false,revoked=false,stale=false,readCount=0,badQueue=false,permissionFailed=false,showForeign=false,confirmed=false,held=null;const calls=[],errors=[];
 const config=()=>{const m={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:'b'.repeat(64),routes:{guest:[],private:[],operations:ops,auth:['session'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{}},raw=JSON.stringify(m),digest=sha(raw),build={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:digest},artifact=JSON.stringify({version:'GS_OPS_APPROVED_TEXTS_V1',sourceSha,origin,mode:'test',reviewSha256:'c'.repeat(64),enrollmentArtifacts:{},documentArtifacts:{}}),opsApproval=gate?{version:'GS_RICH_OPS_UI_BINDING_V1',mode:'test',sourceSha,routeManifestSha256:digest,opsUiReviewSha256:'d'.repeat(64),groups:['dashboardRead'],artifactConfig:{manifestJson:artifact,manifestSha256:sha(artifact)}}:null,catApproval=catalogueGate?{version:'GS_RICH_CATALOGUE_STOCK_V1',mode:'test',sourceSha,routeManifestSha256:badDigest?'f'.repeat(64):digest,uiReviewSha256:'c'.repeat(64),groups:['catalogueRead']}:null;
 return Object.entries({RICH_CITY_BUILD:build,RICH_CITY_OPS_UI_BUILD:opsApproval,RICH_CITY_CATALOGUE_STOCK_BUILD:catApproval,RICH_CITY_PACKET_UI_BUILD:null,RICH_CITY_AFTERCARE_UI_BUILD:null,RICH_CITY_REFUND_UI_BUILD:null,RICH_CITY_COLLECTION_UI_BUILD:null}).map(([k,v])=>'export const '+k+'='+JSON.stringify(v)+';').join('\n');};
 await ctx.route('**/*',async r=>{const q=r.request(),u=new URL(q.url());if(u.origin!==origin)return r.abort();const json=(v,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(v)});
 if(u.pathname.startsWith('/api/')){const h=await q.allHeaders();assert.equal(h.authorization,undefined);if(u.pathname==='/api/gramsetu/auth/session')return actor?json({userId:actor,expiresAtMs:Date.now()+60000}):json({error:'authentication_required'},401);
 const n=u.pathname.split('/').at(-1);assert.equal(u.pathname,'/api/gramsetu/ops/private/'+n);assert(ops.includes(n));assert.equal(h['x-gramsetu-expected-actor'],actor);const a=q.postDataJSON();calls.push([actor,n,a]);let rows;
 if(n===ops[0]){readCount++;return json({value:[{role:actor===A?'PRODUCER':'SELLER',activation_id:P,capability_current:!revoked&&!(stale&&readCount>1)}]});}
 if(n===ops[1])return json({value:[{role:actor===A?'PRODUCER':'SELLER',policy_current:true,review_attested:true,private_evidence_current:true,intake_status:'APPROVED',membership_status:'ACTIVE'}]});
 if(n===ops[2]){assert.deepEqual(a,{p_limit:30});rows=actor===A?[{draft_id:D,product_name:'QA अपना उत्पाद A',variant_name:'कपड़ा',producer_name:'QA producer',seller_name:'QA seller',pack_quantity:2,pack_unit:'piece',price_minor:4321,producer_confirmed:confirmed,reviewed:false,sku_id:null,listing_id:null}]:[];if(showForeign&&rows.length)rows.push({...rows[0],draft_id:foreignDraft,product_name:'QA foreign draft hidden'});if(held){const x=held;held=null;x.seen();await x.wait;}return json({value:badQueue?null:rows});}
 if(n===ops[3]){assert([D,foreignDraft].includes(a.p_draft));if(permissionFailed)return json({error:'unavailable'},503);return json({value:{draft_id:a.p_draft,can_producer_confirm:actor===A&&a.p_draft===D,is_author:false}});}throw Error('unexpected API');}
 const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';if(rel==='rich-city-build.js')return r.fulfill({contentType:'text/javascript',body:config()});const f=path.join(root,rel==='index.html'?'rich-city-index.html':rel);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});return r.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});});
 const p=await ctx.newPage(),panel=p.locator('[data-rich-city-panel]'),nav=p.locator('[data-rich-producer-next-work]'),refresh=p.getByRole('button',{name:'स्थिति फिर जाँचें'}),blocked=p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'});p.on('pageerror',e=>errors.push(e.message));
 const open=async x=>p.goto(base+'#'+x),overview='/workspace/producer/overview',orders='/workspace/producer/orders';
 await open(overview);await blocked.waitFor();assert.equal(calls.length,0);assert.equal(await nav.count(),0);
 gate=true;await p.reload();await nav.getByRole('link',{name:'जाँच की स्थिति'}).waitFor();assert.equal(await nav.getByRole('link',{name:'मेरे उत्पाद'}).count(),0);
 catalogueGate=true;badDigest=true;await p.reload();await nav.getByRole('link',{name:'जाँच की स्थिति'}).waitFor();assert.equal(await nav.getByRole('link',{name:'मेरे उत्पाद'}).count(),0);
 badDigest=false;await p.reload();await nav.getByRole('link',{name:'मेरे उत्पाद'}).waitFor();assert.equal(await nav.locator('a').count(),2);assert(await panel.getByText('उत्पादक की पुष्टि बाकी',{exact:true}).count());assert(!(await panel.innerText()).includes(D));assert((await nav.locator('a').evaluateAll(xs=>xs.map(x=>x.getAttribute('href')))).every(v=>v.startsWith('#/workspace/producer/')));
 await nav.getByRole('link',{name:'मेरे उत्पाद'}).press('Enter');await panel.getByRole('heading',{name:'QA अपना उत्पाद A · कपड़ा'}).waitFor();assert.equal(await panel.locator('form').count(),0);assert.equal(await panel.getByRole('button',{name:'स्वीकृत आपूर्ति शर्तें पढ़ें'}).count(),0);
 showForeign=true;
 await open(orders);await nav.getByRole('link',{name:'मेरे उत्पाद'}).waitFor();
 await panel.getByRole('heading',{name:'उत्पादक ऑर्डर · आपूर्ति सहमति'}).waitFor();
 await panel.getByText('इस सूची में बाकी सहमति: 1।',{exact:true}).waitFor();
 assert.equal(await panel.getByText('QA foreign draft hidden').count(),0);
 assert.equal(await panel.locator('form').count(),0);
 // A missing permission response cannot resolve the outstanding consent count.
 permissionFailed=true;
 let startRead,finishRead;
 const readStarted=new Promise(resolve=>{startRead=resolve;});
 const readWaiting=new Promise(resolve=>{finishRead=resolve;});
 held={seen:startRead,wait:readWaiting};
 await refresh.focus();
 await p.keyboard.press('Enter');
 await readStarted;
 try{
  assert.equal(await refresh.getAttribute('aria-disabled'),'true');
  assert.equal(await refresh.evaluate(button=>document.activeElement===button),true);
  assert.equal(await nav.count(),0);
  const requests=calls.length;
  await p.keyboard.press('Space');
  assert.equal(calls.length,requests);
 }finally{finishRead();}
 await panel.getByText('अधिकृत रिकॉर्ड की वर्तमान जाँच बाकी है।',{exact:true}).waitFor({timeout:4000});
 assert.equal(await nav.count(),0);
 assert.equal(await panel.getByText('इस सूची में कोई सहमति बाकी नहीं है।',{exact:true}).count(),0);
 assert.equal(await refresh.evaluate(button=>document.activeElement===button),true);
 permissionFailed=false;
 await p.keyboard.press('Enter');
 await panel.getByText('इस सूची में बाकी सहमति: 1।',{exact:true}).waitFor();
 console.log('PASS producer permission failure leaves consent count unavailable and keyboard refresh recovers',width);
 confirmed=true;await refresh.click();
 await panel.getByText('इस सूची में कोई सहमति बाकी नहीं है।',{exact:true}).waitFor();
 assert.equal(await panel.getByText('QA foreign draft hidden').count(),0);
 confirmed=false;showForeign=false;
await nav.getByRole('link',{name:'जाँच की स्थिति'}).click();await p.waitForURL('**/#/workspace/producer/verification');await nav.waitFor({state:'detached'});await panel.getByText('आवेदन और स्वतंत्र पुष्टि').waitFor();assert.equal(await nav.count(),0);
 await open(overview);await nav.getByRole('link',{name:'मेरे उत्पाद'}).waitFor();assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert(await nav.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
 badQueue=true;await refresh.click();await panel.getByText('अधिकृत रिकॉर्ड की वर्तमान जाँच बाकी है।').waitFor();assert.equal(await nav.count(),0);badQueue=false;await refresh.click();await nav.getByRole('link',{name:'मेरे उत्पाद'}).waitFor();
 readCount=0;stale=true;await refresh.click();await panel.getByText('इस भूमिका की वर्तमान मंज़ूरी प्रमाणित नहीं।').waitFor();assert.equal(await nav.count(),0);assert.equal(await panel.getByText('QA अपना उत्पाद A').count(),0);stale=false;await refresh.click();await nav.getByRole('link',{name:'मेरे उत्पाद'}).waitFor();
 revoked=true;await refresh.click();await panel.getByText('इस भूमिका की वर्तमान मंज़ूरी प्रमाणित नहीं।').waitFor();assert.equal(await nav.count(),0);revoked=false;await refresh.click();await nav.getByRole('link',{name:'मेरे उत्पाद'}).waitFor();
 let seen,release;const obs=new Promise(r=>seen=r),waiting=new Promise(r=>release=r);held={seen,wait:waiting};await refresh.click();await obs;actor=B;await p.evaluate(()=>window.dispatchEvent(new StorageEvent('storage',{key:'gramsetu-rich-account-session-v1'})));assert.equal(await nav.count(),0);assert.equal(await panel.getByText('QA अपना उत्पाद A').count(),0);release();await p.reload();await panel.getByText('इस भूमिका की वर्तमान मंज़ूरी प्रमाणित नहीं।').waitFor();assert.equal(await nav.count(),0);assert.equal(await panel.getByText('QA अपना उत्पाद A').count(),0);
 const count=calls.length;await open(overview+'/extra');await blocked.waitFor();assert.equal(await nav.count(),0);assert.equal(calls.length,count);
 assert(calls.every(x=>ops.includes(x[1])));assert.deepEqual(errors,[]);await ctx.close();console.log('PASS producer next work own scoped read, keyboard, denied/tampered/revoked/wrong-role/account-change, zero writes',width);}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const w of [1440,390,320])await run(b,w);}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1);});
