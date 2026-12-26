// Local browser only: canonical managed-cookie JWT verifier, synthetic provider,
// explicit independent native fixture mapping and actual signed native SQL.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash,generateKeyPairSync,sign,randomBytes}=require('node:crypto'),{createInterface}=require('node:readline'),{pathToFileURL}=require('node:url');
const canonical=process.env.GS_REPO_ROOT,root=process.env.GS_MARKET_ROOT;assert(canonical&&root);
const {chromium}=require(path.join(canonical,'gramsetu/marketplace/e2e/node_modules/playwright'));
const sourceSha='c13e0adec6e2424a416834f6f28167cd5285134e',origin='https://protected.example.invalid',base=origin+'/gramsetu/marketplace/',h=x=>createHash('sha256').update(x).digest('hex');
const lines=createInterface({input:process.stdin,terminal:false})[Symbol.asyncIterator](),read=async()=>{const x=await lines.next();if(x.done)throw Error('fixture ended');return JSON.parse(x.value)},write=x=>process.stdout.write(JSON.stringify(x)+'\n');let queue=Promise.resolve();
const cb=(op,args)=>{const run=queue.then(async()=>{write({op,args});const x=await read();assert.equal(x.op,op);return x});queue=run.catch(()=>{});return run;};
const enrollmentMethods=['read_city_commercial_enrollment_policy','read_my_city_commercial_enrollments','read_my_city_commercial_actor_activations','submit_city_commercial_enrollment','activate_my_city_commercial_buyer','read_my_city_commercial_delivery_status','submit_city_commercial_delivery_enrollment','list_my_city_commercial_membership_documents','read_my_city_commercial_membership_document','issue_my_city_commercial_membership_document','list_my_city_commercial_enrollment_review_work','act_my_city_commercial_enrollment_review','approve_my_city_commercial_delivery_assignment'];
const methods=[...enrollmentMethods,'read_my_city_commercial_catalogue_context','list_my_city_commercial_catalogue_work','read_my_city_commercial_catalogue_permissions','submit_city_commercial_catalogue_draft','confirm_city_commercial_catalogue_producer','read_city_commercial_catalogue_review_evidence','review_city_commercial_catalogue','publish_city_commercial_catalogue','list_my_city_commercial_stock_dashboard'];
const archiveSha='153b927689c407a3fabd667b8652e53d8cdd8e2f1526947d2577b1a27c81934a',manifestBytes=fs.readFileSync(path.join(root,'review-manifest.json'));assert.equal(h(manifestBytes),'d35f6b486cb67308526496aa7883f709ac8eead2da3d7a320153e97c48967ad4');const inventory=JSON.parse(manifestBytes);assert.equal(inventory.source_sha,sourceSha);const assets=new Map(Object.entries(inventory.files).map(([n,digest])=>{const b=fs.readFileSync(path.join(root,n));assert.equal(h(b),digest);return [n,b]}));
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.webmanifest':'application/manifest+json'};
(async()=>{
 const f=await read();assert.equal(f.sourceSha,sourceSha);
 const browser=await chromium.launch({headless:true,executablePath:process.env.GS_CHROMIUM_EXECUTABLE,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:'block',acceptDownloads:true});
 const R=path.join(canonical,'scripts/gramsetu-commercial-payment'),{createNeonCommercialAuth,LOCAL_SESSION_COOKIE}=await import(pathToFileURL(path.join(R,'neon-auth.mjs')).href),{createCommercialAuthProxy}=await import(pathToFileURL(path.join(R,'auth-proxy.mjs')).href);
 const {OPS_ARG_SHAPES}=await import(pathToFileURL(path.join(root,'ops-route-arg-shapes-0227.mjs')).href);
 const issuer='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech',authBase=issuer+'/gramsetu_stock_test_918273645abc/auth',cookieName='__Secure-neon-auth.session_token';
 const key=generateKeyPairSync('ed25519'),jwk={...key.publicKey.export({format:'jwk'}),kid:'fixture',alg:'EdDSA',use:'sig'},enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
 const jwt=uid=>{const ts=Math.floor(Date.now()/1000),s=enc({alg:'EdDSA',kid:'fixture',typ:'JWT'})+'.'+enc({iss:issuer,aud:issuer,sub:uid,role:'authenticated',iat:ts-1,exp:ts+90});return s+'.'+sign(null,Buffer.from(s),key.privateKey).toString('base64url')};
 const cookieRecords=new Map(),byRole=new Map(Object.entries(f.sessions).map(([r,m])=>[r,{...m,role:r,revoked:false}]));
 let verified=true,admission=true,admitted=false,controlled=false,errs=[],nativeCount=0,cat=null,actionRole=null;
 const fetchImpl=async(url,o)=>{
   assert.equal(o.redirect,'error');assert.equal(o.cache,'no-store');
   if(url===authBase+'/.well-known/jwks.json')return Response.json({keys:[jwk]});
   if(url===authBase+'/sign-in/email'){const b=JSON.parse(o.body),role=b.email.split('@')[0].toUpperCase(),m=byRole.get(role);if(!m||b.password!=='SyntheticOnlyFixture')return Response.json({}, {status:401});const token=randomBytes(32).toString('hex');cookieRecords.set(token,{...m,expiresAt:Date.now()+120000});return Response.json({success:true},{headers:{'set-cookie':cookieName+'='+token+'; Secure; HttpOnly'}})}
   const token=o.headers.Cookie?.slice(cookieName.length+1),m=cookieRecords.get(token);
   if(url===authBase+'/sign-out'){cookieRecords.delete(token);return Response.json({success:true})}
   assert.equal(url,authBase+'/get-session?disableCookieCache=true');
   if(!m||m.expiresAt<=Date.now())return Response.json({}, {status:401});
   return Response.json({user:{id:m.actor,emailVerified:verified},session:{id:'managed-'+m.session+'-'+m.generation,userId:m.actor,expiresAt:new Date(m.expiresAt).toISOString()}},{headers:{'set-auth-jwt':jwt(m.actor)}})
 };
 const auth=createNeonCommercialAuth({baseUrl:authBase,issuer,audience:issuer,allowedOrigin:origin,cookieName,fetchImpl});
 const budget=new Map(),consume=(key,max=400)=>{const v=budget.get(key)||0;budget.set(key,v+1);return v<max};
 const authProxy=createCommercialAuthProxy({enabled:true,baseUrl:authBase,allowedOrigin:origin,cookieName,fetchImpl,auth,limitRequest:async({scope,subject})=>({allowed:consume(scope+':'+subject,3000)})});
 async function mapping(req){
   const s=await auth.currentSession(req);if(!s||!admission)return null;
   const m=[...byRole.values()].find(r=>r.actor===s.userId);if(!m||m.revoked||s.sessionId!==('managed-'+m.session+'-'+m.generation)||!consume(m.actor))return null;
   return {...m,expiresAtMs:s.expiresAtMs};
 }
 async function response(route,res){const headers=Object.fromEntries(res.headers);return route.fulfill({status:res.status,headers,body:Buffer.from(await res.arrayBuffer())})}
 await context.route('**/*',async route=>{
  const q=route.request(),u=new URL(q.url());if(u.origin!==origin)return route.abort();
  const json=(value,status=200)=>route.fulfill({status,headers:{'content-type':'application/json','cache-control':'no-store, private'},body:JSON.stringify(value)});
  try{
    if(u.pathname.startsWith('/api/')){
     const headers=await q.allHeaders(),body=q.postData()||'{}';
     if(q.method()!=='POST'||u.search||headers.origin!==origin||body.length>16384||headers.authorization)return json({error:'CLOSED'},403);
     const req=new Request(q.url(),{method:'POST',headers,body});
     if(u.pathname==='/api/gramsetu/auth/session'){const m=await mapping(req);return m?json({userId:m.actor,expiresAtMs:Math.min(Date.now()+30000,m.expiresAtMs)}):json({error:'AUTH_REQUIRED'},401)}
     if(u.pathname.startsWith('/api/gramsetu/auth/'))return response(route,await authProxy(req)); // signup/reset/OTP remain closed
     const m=await mapping(req);if(!m||headers['x-gramsetu-expected-actor']!==m.actor)return json({error:'CLOSED'},403);
     const actor={actor:m.actor,session:m.session,generation:m.generation};
     if(u.pathname.startsWith('/api/gramsetu/ops/artifacts/text/')){const sha=u.pathname.split('/').at(-1);if(!/^[a-f0-9]{64}$/.test(sha)||body!=='{}')return json({error:'CLOSED'},403);const a=await cb('artifact',{...actor,sha});return a.status===200?route.fulfill({status:200,contentType:'text/plain; charset=utf-8',body:a.value}):json({error:'CLOSED'},403);}
     if(u.pathname.startsWith('/api/gramsetu/catalogue-review/')){const kind=u.pathname.split('/').at(-1);if(!cat||!['terms','evidence'].includes(kind))return json({error:'CLOSED'},403);const a=await cb('catalogue_artifact',{...actor,kind,payload:JSON.parse(body)});return a.status===200?json(a.value):json({error:'CLOSED'},403);}
     if(!u.pathname.startsWith('/api/gramsetu/ops/private/'))return json({error:'CLOSED'},403);
     const method=u.pathname.split('/').at(-1),payload=JSON.parse(body);if(!methods.includes(method)||Object.getPrototypeOf(payload)!==Object.prototype)return json({error:'CLOSED'},403);
     const fields=OPS_ARG_SHAPES[method];if(!fields||Object.keys(payload).some(k=>!fields.some(p=>p.name===k))||fields.some(p=>!p.optional&&!Object.hasOwn(payload,p.name)))return json({error:'CLOSED'},403);
     if(!consume('global',2000))return json({error:'RATE'},429);
     nativeCount++;const a=await cb('rpc',{...actor,method,payload});if(method==='submit_city_commercial_catalogue_draft'&&a.status===200)cat.draft=a.value;return a.status===200?json({value:a.value}):json({error:'CLOSED'},403);
    }
    const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';
    if(rel==='rich-city-build.js'){
     const m={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:controlled?'controlled_review':'full_synthetic',reviewSha256:archiveSha,routes:{guest:[],private:[],operations:controlled?[]:(cat?methods:enrollmentMethods),auth:['session'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{}},raw=JSON.stringify(m),digest=h(raw),config={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:digest};
     const artifact=JSON.stringify({version:'GS_OPS_APPROVED_TEXTS_V1',sourceSha,origin,mode:'test',reviewSha256:h('reviewed synthetic role text bytes'),enrollmentArtifacts:f.enrollmentArtifacts,documentArtifacts:f.documentArtifacts});
     const approval={version:'GS_RICH_OPS_UI_BINDING_V1',mode:'test',sourceSha,routeManifestSha256:digest,opsUiReviewSha256:h('local reviewed role UI fixture'),groups:['applicant','staffReview','membership','deliveryRead','deliveryEnrollment','deliveryDocuments','deliveryReview','deliveryApprove'],artifactConfig:{manifestJson:artifact,manifestSha256:h(artifact)}};
     const catalogue={version:'GS_RICH_CATALOGUE_STOCK_V1',mode:'test',sourceSha,routeManifestSha256:digest,uiReviewSha256:archiveSha,groups:['catalogueRead','stockRead','sellerDraft']};
     const role=actionRole,expected={producer:f.actors.PRODUCER,verifier:f.actors.VERIFIER,operations:f.actors.OPS}[role];const a=role&&cat?{version:'GS_CATALOGUE_ACTION_REVIEW_V1',mode:'test',sourceSha,routeManifestSha256:digest,origin,reviewSha256:archiveSha,actor:expected,role,policy:cat.policy,draft:cat.draft,manifest:role==='verifier'?cat.manifest:null,termsSha:role==='producer'?cat.termsSha:null,manifestSha:role==='verifier'?cat.manifestSha:null}:null,action=a?{version:'GS_RICH_CATALOGUE_ACTION_UI_V1',manifestJson:JSON.stringify(a),manifestSha256:h(JSON.stringify(a))}:null;
     let text=assets.get(rel).toString();for(const [name,value] of Object.entries({RICH_CITY_BUILD:config,RICH_CITY_OPS_UI_BUILD:admitted?approval:null,RICH_CITY_CATALOGUE_STOCK_BUILD:cat&&admitted&&!controlled?catalogue:null,RICH_CITY_CATALOGUE_ACTION_UI_BUILD:action})){let token='export const '+name+'=null;';assert.equal(text.split(token).length,2);text=text.replace(token,'export const '+name+'='+JSON.stringify(value)+';');}return route.fulfill({contentType:'text/javascript',body:text});
    }
    const bytes=assets.get(rel);if(!bytes)return route.fulfill({status:404,body:''});return route.fulfill({contentType:mime[path.extname(rel)]||'application/octet-stream',body:bytes});
  }catch(e){errs.push('route '+u.pathname+' '+e.message);return route.abort();}
 });
 const page=await context.newPage();page.setDefaultTimeout(30000);page.on('pageerror',e=>errs.push(e.message));const panel=page.locator('[data-rich-city-panel]'),docs=page.locator('[data-city-commercial-membership-documents]');
 const go=async hash=>{await page.goto(base+'#'+hash);await page.reload();};
 const raw=async(path,args={},actor)=>page.evaluate(async({path,args,actor})=>{const r=await fetch(path,{method:'POST',headers:{'content-type':'application/json',...(actor?{'x-gramsetu-expected-actor':actor}:{})},body:JSON.stringify(args),credentials:'same-origin'});return {status:r.status,value:await r.json()}},{path,args,actor});
 const login=async role=>{await raw('/api/gramsetu/auth/logout');const v=await raw('/api/gramsetu/auth/signin',{email:role.toLowerCase()+'@example.invalid',password:'SyntheticOnlyFixture'});assert.equal(v.status,200);const r=await raw('/api/gramsetu/auth/session');assert.equal(r.status,200);assert.deepEqual(Object.keys(r.value).sort(),['expiresAtMs','userId']);assert.equal(r.value.userId,f.actors[role]);await page.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')))};
 const rpc=async(role,method,args)=>{const v=await raw('/api/gramsetu/ops/private/'+method,args,f.actors[role]);assert.equal(v.status,200,role+' '+method);return v.value.value};
 const ready=()=>docs.getByText('अपने खाते की स्थिति सर्वर से जाँची गई।',{exact:true}).waitFor();
 const download=async kind=>{const item=docs.locator('[data-membership-kind='+kind+']'),form=item.locator('form');await form.locator('input[type=checkbox]').check();await form.locator('button').click();const b=item.getByRole('button',{name:'प्रिंट योग्य HTML डाउनलोड करें'});await b.waitFor();const promise=page.waitForEvent('download');await b.click();const d=await promise,txt=fs.readFileSync(await d.path(),'utf8');assert(txt.includes('यह सरकारी प्रमाणपत्र, लाइसेंस या डिजिटल हस्ताक्षर नहीं है'));assert(txt.includes('केवल काल्पनिक परीक्षण'));await d.delete();};
 const docpath=role=>'/workspace/'+(role==='BUYER'?'customer':role.toLowerCase())+'/documents', applypath=role=>'/apply/'+role.toLowerCase(),uuid=()=>page.evaluate(()=>crypto.randomUUID());
 try{
  await go('/apply/buyer');await page.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();admitted=true;controlled=true;await go('/apply/buyer');await page.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();controlled=false;
  await login('BUYER');assert.equal((await raw('/api/gramsetu/auth/signup',{name:'Fixture',email:'fake@example.invalid',password:'SyntheticOnlyFixture'})).status,404);assert.equal((await raw('/api/gramsetu/auth/reset/send',{email:'fake@example.invalid'})).status,404);
  for(const [i,role] of ['BUYER','PRODUCER','SELLER','FRANCHISE','DISTRIBUTOR','DELIVERY'].entries()){
    await login(role);await page.setViewportSize({width:i%2?1440:390,height:900});await go(applypath(role));await panel.getByText('जाँची शर्तें उपलब्ध हैं। पढ़कर अलग-अलग पुष्टि करें।').waitFor();
    const form=panel.locator('[data-city-commercial-enrollment] form');
    if(role!=='BUYER'){
      for(const [k,v] of Object.entries({public_name:'QA synthetic '+role,representative_name:'QA synthetic',site_name:'QA synthetic site '+role,village:'QA synthetic village',district:'Ujjain',pincode:'456001'}))await form.locator('[name='+k+']').fill(v);
      if(role==='PRODUCER'){await form.locator('[name=kind]').selectOption('SHG');await form.locator('[name=activities][value=MADE]').check();await form.locator('[name=activities][value=PACKED]').check()}
      if(role==='SELLER')await form.locator('[name=kind]').selectOption('SELLER');
    }
    for(const name of ['terms','processing','accuracy','boundary'])await form.locator('[name='+name+']').check();
    await form.getByRole('button',{name:'पुष्टि करके आवेदन भेजें'}).click();await panel.getByText('सर्वर से अपना आवेदन मिल गया।').waitFor();
    await go(docpath(role));await ready();assert.equal(await docs.locator('[data-membership-kind=ROLE_CARD] form').count(),0);await download('AGREEMENT_RECEIPT');
    const stage=await cb('fixture',{role,stage:'PREPARE'});assert.equal(stage.status,200);
    if(role==='BUYER'){
       await go(applypath(role));const a=panel.getByRole('button',{name:'खरीदार प्रोफ़ाइल बनाएँ'});await a.locator('xpath=..').locator('input[type=checkbox]').check();await a.click();await panel.getByText(/क्षमता की वर्तमान जाँच पास/).waitFor();
    }else{
       const assignment=stage.value;
       await login('VERIFIER');const ar={p_assignment:assignment,p_request_id:await uuid(),p_action:'ATTEST',p_confirmed:true};assert.equal((await rpc('VERIFIER','act_my_city_commercial_enrollment_review',ar)).status,'ATTESTED');
       await login('OPS');assert.equal((await rpc('OPS','act_my_city_commercial_enrollment_review',{...ar,p_request_id:await uuid(),p_action:'BIND_PENDING'})).status,'PENDING_ROLE');
       assert.equal((await cb('fixture',{role,stage:'SITE'})).status,200);
       if(role==='DELIVERY')assert.equal((await rpc('OPS','approve_my_city_commercial_delivery_assignment',{p_assignment:assignment,p_request_id:await uuid(),p_confirmed:true})).home_delivery_active,false);
       else assert.equal((await rpc('OPS','act_my_city_commercial_enrollment_review',{...ar,p_request_id:await uuid(),p_action:'ACTIVATE'})).status,'VERIFIED_CAPABILITY');
       await login(role);
    }
    await go(docpath(role));await ready();await download('ROLE_CARD');await download('MEMBERSHIP_CERTIFICATE');await go(docpath(role));await ready();assert.equal(await docs.getByRole('button',{name:'दस्तावेज़ खोलें'}).count(),3);
    console.error('PASS actual V8 enrollment+documents '+role);
  }
  const card=docs.locator('[data-membership-kind=ROLE_CARD]');await card.getByRole('button',{name:'दस्तावेज़ खोलें'}).click();const down=card.getByRole('button',{name:'प्रिंट योग्य HTML डाउनलोड करें'});await down.waitFor();
  assert.equal((await cb('fixture',{role:'DELIVERY',stage:'REVOKE'})).status,200);await down.click();await docs.getByText('दस्तावेज़ की वर्तमान मंज़ूरी नहीं मिली। डाउनलोड नहीं हुआ।').waitFor();
  let count=nativeCount;assert.equal((await raw('/api/gramsetu/ops/private/read_my_city_commercial_enrollments',{},f.actors.BUYER)).status,403);assert.equal(nativeCount,count);
  const m=byRole.get('DELIVERY');m.generation++;assert.equal((await raw('/api/gramsetu/auth/session')).status,401);assert.equal((await raw('/api/gramsetu/ops/private/read_my_city_commercial_enrollments',{},f.actors.DELIVERY)).status,403);assert.equal(nativeCount,count);
  m.generation--;verified=false;assert.equal((await raw('/api/gramsetu/auth/session')).status,401);verified=true;
  await login('OUTSIDER');assert.deepEqual(await rpc('OUTSIDER','read_my_city_commercial_enrollments',{}),[]);await go(docpath('SELLER'));await docs.getByText('इस भूमिका का स्वीकृत पंजीकरण अभी नहीं मिला।').waitFor();
  const c=await cb('catalogue_setup',{});assert.equal(c.status,200);cat=c.value;
  const product=()=>panel.getByRole('heading',{name:'QA woven item · blue',exact:true});
  const current=()=>panel.getByText('अपने खाते की स्थिति सर्वर से जाँची गई।',{exact:true}).waitFor();
  await login('SELLER');await go('/workspace/seller/add-product');const submit=panel.getByRole('button',{name:'उत्पाद प्रारूप भेजें'});await submit.waitFor();const form=panel.locator('form');
  for(const [k,v] of Object.entries({site:cat.location,source:cat.site,family:cat.family,activity:'MADE'}))await form.locator('[name='+k+']').selectOption(v);
  for(const [k,v] of Object.entries({name:'QA woven item',variant:'blue',materials:'QA cotton',quantity:'1',price:'25.00'}))await form.locator('[name='+k+']').fill(v);
  await form.locator('[name=confirm]').check();await submit.click();await product().waitFor();await current();assert(cat.draft);console.error('PASS joined same enrolled seller author browser');
  await login('PRODUCER');await go('/workspace/producer/products');await product().waitFor();assert.equal(await panel.locator('form').count(),0);actionRole='producer';await go('/workspace/producer/products');await product().waitFor();
  await panel.getByRole('button',{name:'स्वीकृत आपूर्ति शर्तें पढ़ें'}).click();await panel.getByText(cat.termsText,{exact:true}).waitFor();let btn=panel.getByRole('button',{name:'उत्पादक पुष्टि दर्ज करें'});await btn.locator('xpath=ancestor::form').locator('input[type=checkbox]').check();await btn.click();await panel.getByText('उत्पादक की पुष्टि दर्ज। प्रमाण की स्वतंत्र जाँच बाकी।').waitFor();console.error('PASS joined same enrolled producer consent browser');actionRole=null;
  const e=await cb('catalogue_evidence',{});assert.equal(e.status,200);Object.assign(cat,e.value);
  await login('VERIFIER');actionRole='verifier';await go('/workspace/verifier/catalogue');await product().waitFor();await panel.getByRole('button',{name:'वास्तविक प्रमाण खोलें'}).click();await panel.getByText('QA synthetic test bytes only, no commercial rights',{exact:true}).waitFor();btn=panel.getByRole('button',{name:'स्वतंत्र समीक्षा दर्ज करें'});await btn.locator('xpath=ancestor::form').locator('input[type=checkbox]').check();await btn.click();await panel.getByText('स्वतंत्र जाँच पूरी। अलग संचालन मंज़ूरी बाकी।').waitFor();actionRole=null;console.error('PASS joined independent verifier browser');
  await login('OPS');actionRole='operations';await go('/workspace/ops/catalogue');await product().waitFor();btn=panel.getByRole('button',{name:'संचालन सूची मंज़ूर करें'});await btn.locator('xpath=ancestor::form').locator('input[type=checkbox]').check();await btn.click();await panel.getByText('सूची तैयार है। स्टॉक, मार्ग, ऑफ़र और बिक्री की अलग मंज़ूरी बाकी।').waitFor();actionRole=null;console.error('PASS joined independent ops publication browser');
  const l=await cb('catalogue_stock',{});assert.equal(l.status,200);await login('SELLER');await go('/workspace/seller/inventory');await panel.getByText('सर्वर के वर्तमान स्टॉक रिकॉर्ड दिख रहे हैं।').waitFor();const stock=panel.locator('[data-commercial-stock-lot="'+l.value.lot+'"]');await stock.waitFor();assert((await stock.innerText()).includes('3'));assert((await stock.innerText()).includes('बिक्री की पुष्टि बाकी'));
  await login('OUTSIDER');await go('/workspace/seller/catalogue');await panel.getByText('निजी रिकॉर्ड उपलब्ध नहीं हैं। अनुमति या खाते की स्थिति फिर जाँचें।').waitFor();assert.equal(await product().count(),0);
  await go('/workspace/seller/inventory');await panel.getByText('निजी रिकॉर्ड उपलब्ध नहीं हैं। अनुमति या खाते की स्थिति फिर जाँचें।').waitFor();assert.equal(await stock.count(),0);console.error('PASS joined same enrolled seller stock and foreign denial browser');
  assert.deepEqual(errs,[]);write({op:'done',args:{roles:6,docs:18,managedCookieSynthetic:true,wrongActor:true,oldGeneration:true,unverified:true}});
 }finally{await context.close();await browser.close()}
 process.exit(0);
})().catch(e=>{console.error(e.message);process.exit(1)});
