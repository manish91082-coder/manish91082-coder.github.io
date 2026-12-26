// Actual existing rich shell + native canonical RPC results (local interception).
// Fixture-only origin, no real browser network, issuer or deployment.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{createInterface}=require('node:readline');
const repo=process.env.GS_REPO_ROOT;assert(repo);const {chromium}=require(path.join(repo,'gramsetu/marketplace/e2e/node_modules/playwright'));
const root=path.join(repo,'gramsetu/marketplace'),origin='https://gs-e03-review.example.test',base=origin+'/gramsetu/marketplace/',sourceSha='7b7e3e41eccaad82bcceac87d3cb53ce4856fb60';
const h=x=>createHash('sha256').update(x).digest('hex'),lines=createInterface({input:process.stdin,terminal:false})[Symbol.asyncIterator]();
const read=async()=>{const x=await lines.next();if(x.done)throw Error('fixture ended');return JSON.parse(x.value)};
const write=x=>process.stdout.write(JSON.stringify(x)+'\n');let queue=Promise.resolve();
function cb(op,args){const run=queue.then(async()=>{write({op,args});const r=await read();assert.equal(r.op,op);return r});queue=run.catch(()=>{});return run;}
const roles=['BUYER','SELLER','PRODUCER','FRANCHISE','DISTRIBUTOR'],paths={BUYER:'customer',SELLER:'seller',PRODUCER:'producer',FRANCHISE:'franchise',DISTRIBUTOR:'distributor'},kinds=['AGREEMENT_RECEIPT','ROLE_CARD','MEMBERSHIP_CERTIFICATE'];
const operations=['list_my_city_commercial_membership_documents','issue_my_city_commercial_membership_document','read_my_city_commercial_membership_document'];
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.webmanifest':'application/manifest+json'};
(async()=>{
 const cfg=await read();
 const manifest={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:h('E03 local native fixture only'),routes:{guest:[],private:[],operations,auth:['session'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{}};
 const raw=JSON.stringify(manifest),config={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:h(raw)};
 const textManifest=JSON.stringify({version:'GS_OPS_APPROVED_TEXTS_V1',sourceSha,origin,mode:'test',reviewSha256:h('E03 canonical fixture text bytes'),enrollmentArtifacts:cfg.enrollmentArtifacts,documentArtifacts:cfg.documentArtifacts});
 const approval={version:'GS_RICH_OPS_UI_BINDING_V1',mode:'test',sourceSha,routeManifestSha256:config.routeManifestSha256,opsUiReviewSha256:h('local controlled document fixture'),groups:['membership'],artifactConfig:{manifestJson:textManifest,manifestSha256:h(textManifest)}};
 const browser=await chromium.launch({headless:true,executablePath:process.env.GS_CHROMIUM_EXECUTABLE,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',acceptDownloads:true});
 let actor=cfg.owners.BUYER,admitted=true,controlled=false,errors=[],phase='initial',counts={},lastRoute='none';
 const count=(key)=>{counts[key]=(counts[key]||0)+1;lastRoute=key;};
 await context.route('**/*',async route=>{
  const q=route.request(),u=new URL(q.url());if(u.origin!==origin)return route.abort();
  const json=(value,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)});
  try{
   if(u.pathname==='/api/gramsetu/auth/session'){count(actor?'auth:200':'auth:401');return actor?json({userId:actor,expiresAtMs:Date.now()+60000}):json({code:'CONTROLLED_TEST_ACCOUNT_REQUIRED'},401);}
   if(u.pathname.startsWith('/api/')){
    const headers=await q.allHeaders();assert.equal(headers.authorization,undefined);assert.equal(headers['x-gramsetu-expected-actor'],actor);
    if(u.pathname.startsWith('/api/gramsetu/ops/artifacts/text/')){const sha=u.pathname.split('/').at(-1);count('artifact:start');const a=await cb('artifact',{actor,sha});count('artifact:'+a.status);return a.status===200?route.fulfill({status:200,contentType:'text/plain; charset=utf-8',body:a.value}):json({error:'CLOSED'},403);}
    if(u.pathname.startsWith('/api/gramsetu/ops/private/')){const method=u.pathname.split('/').at(-1);assert(operations.includes(method));count(method+':start');const a=await cb('rpc',{actor,method,payload:JSON.parse(q.postData()||'{}')});count(method+':'+a.status);return a.status===200?json({value:a.value}):json({error:'CLOSED'},403);}
    throw Error('unexpected API route');
   }
   const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';
   if(rel==='rich-city-build.js'){
    const buildManifest=controlled?{...manifest,audience:'controlled_review',routes:{...manifest.routes,operations:[]}}:manifest,raw=JSON.stringify(buildManifest),build={...config,routeManifestJson:raw,routeManifestSha256:h(raw)};
    return route.fulfill({contentType:'text/javascript',body:'export const RICH_CITY_BUILD='+JSON.stringify(build)+';export const RICH_CITY_OPS_UI_BUILD='+JSON.stringify(admitted?{...approval,routeManifestSha256:build.routeManifestSha256}:null)+';export const RICH_CITY_CATALOGUE_STOCK_BUILD=null;export const RICH_CITY_PACKET_UI_BUILD=null;export const RICH_CITY_AFTERCARE_UI_BUILD=null;export const RICH_CITY_REFUND_UI_BUILD=null;export const RICH_CITY_COLLECTION_UI_BUILD=null;'});
   }
   const f=path.join(root,rel==='index.html'?'rich-city-index.html':rel);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return route.fulfill({status:404,body:''});
   return route.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});
  }catch(e){errors.push(e.name);count('route-error:'+e.name);return route.abort();}
 });
 const page=await context.newPage();page.on('pageerror',e=>{errors.push(e.name);count('page-error:'+e.name);});page.setDefaultTimeout(15000);
 const panel=page.locator('[data-city-commercial-membership-documents]'),closed=()=>page.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();
 const go=async role=>{await page.goto(base+'#/workspace/'+paths[role]+'/documents');await page.reload();};
 const load=async (role,label='load')=>{phase=role+':'+label;await go(role);await panel.getByText('अपने खाते की स्थिति सर्वर से जाँची गई।').waitFor();};
 const switchTo=async role=>{actor=cfg.owners[role];await page.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));assert.equal(await panel.count(),0);};
 try{
  phase='BUYER:unadmitted';admitted=false;await go('BUYER');await closed();phase='BUYER:controlled';admitted=true;controlled=true;await go('BUYER');await closed();controlled=false;
  const downloads=[];
  async function expiryCheck(role,kind,action,width){
   await switchTo(role);await page.setViewportSize({width,height:900});await load(role,'expiry-preopen');const item=panel.locator('[data-membership-kind='+kind+']');await item.getByRole('button',{name:'दस्तावेज़ खोलें'}).click();const btn=item.getByRole('button',{name:'प्रिंट योग्य HTML डाउनलोड करें'});await btn.waitFor();
   phase=role+':'+action;const mutation=await cb('fixture-mutation',{action});assert.equal(mutation.status,200);let downloaded=false;const mark=()=>{downloaded=true};page.on('download',mark);await btn.click();await panel.getByText('दस्तावेज़ की वर्तमान मंज़ूरी नहीं मिली। डाउनलोड नहीं हुआ।').waitFor();page.off('download',mark);assert.equal(downloaded,false);
   await load(role,'expiry-reload');assert.equal(await panel.locator('[data-membership-kind='+kind+']').getByRole('button',{name:'दस्तावेज़ खोलें'}).count(),0);
   write({op:'result',args:{role,viewport:width,denied:action,reload:'PASS'}});
  }
  for(const [i,role] of roles.entries()){
   await switchTo(role);await page.setViewportSize({width:i%2?390:1440,height:900});await load(role,'initial-documents');assert.equal(await panel.locator('[data-membership-kind]').count(),3);
   for(const kind of kinds){phase=role+':issue-download:'+kind;const item=panel.locator('[data-membership-kind='+kind+']');const form=item.locator('form');await form.locator('input[type=checkbox]').check();await form.locator('button').click();
    const btn=item.getByRole('button',{name:'प्रिंट योग्य HTML डाउनलोड करें'});await btn.waitFor();const dlPromise=page.waitForEvent('download');await btn.click();const dl=await dlPromise;const data=fs.readFileSync(await dl.path(),'utf8');assert(data.includes('यह सरकारी प्रमाणपत्र, लाइसेंस या डिजिटल हस्ताक्षर नहीं है'));assert(data.includes('केवल काल्पनिक परीक्षण'));assert(data.includes('निजी खाता दस्तावेज़'));downloads.push(dl.suggestedFilename());await dl.delete();
   }
   await load(role,'issued-reload');assert.equal(await panel.getByRole('button',{name:'दस्तावेज़ जारी करें'}).count(),0);assert.equal(await panel.getByRole('button',{name:'दस्तावेज़ खोलें'}).count(),3);
   const item=panel.locator('[data-membership-kind=AGREEMENT_RECEIPT]');await item.getByRole('button',{name:'दस्तावेज़ खोलें'}).click();await item.getByRole('heading',{name:'स्वीकृत शर्तें',exact:true}).waitFor();await item.getByRole('button',{name:'प्रिंट योग्य HTML डाउनलोड करें'}).waitFor();
   write({op:'result',args:{role,viewport:i%2?390:1440,issued:3,reload:'PASS',download:'PASS'}});if(role==='SELLER')await expiryCheck('SELLER','ROLE_CARD','EXPIRE_SELLER_CARD',1440);
  }
  assert.equal(new Set(downloads).size,15);
  phase='OUTSIDER:foreign-role';await switchTo('OUTSIDER');await go('SELLER');await panel.getByText('इस भूमिका का स्वीकृत पंजीकरण अभी नहीं मिला।').waitFor();assert.equal(await panel.getByRole('button',{name:'दस्तावेज़ खोलें'}).count(),0);
  phase='SELLER:wrong-buyer-role';await switchTo('SELLER');await go('BUYER');await panel.getByText('इस भूमिका का स्वीकृत पंजीकरण अभी नहीं मिला।').waitFor();
  await expiryCheck('BUYER','MEMBERSHIP_CERTIFICATE','REVOKE_BUYER',390);
  assert.deepEqual(errors,[]);write({op:'done'});
 }catch(e){
   // Report only a fixed classification and aggregate route outcomes; never
   // include body text, fixture actor IDs, tokens, document IDs or artifacts.
   const status=await panel.locator('[role=status]').first().textContent({timeout:1000}).catch(()=>null);
   const labels=['दस्तावेज़ जाँचे जा रहे हैं…','अपने सुरक्षित खाते में साइन इन करें।','अनुमोदित दस्तावेज़ अभी उपलब्ध नहीं हैं।','अपने खाते की स्थिति सर्वर से जाँची गई।'];
   console.error('E03_BROWSER_DIAGNOSTIC '+JSON.stringify({phase,panelStatus:labels.includes(status)?labels.indexOf(status):'absent-or-other',counts,lastRoute,errorNames:errors.slice(-12)}));
   throw e;
 }finally{await context.close();await browser.close();}
 process.exit(0);
})().catch(e=>{console.error(e.message);process.exit(1)});
