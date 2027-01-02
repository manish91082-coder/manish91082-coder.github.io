// Current customer navigation, controlled exact-source browser fixture; no real calls.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'..'),origin='https://gs-customer-nav.invalid',base=origin+'/gramsetu/marketplace/',id=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111',A=id(1),B=id(2),sha=x=>createHash('sha256').update(x).digest('hex'),sourceSha='a'.repeat(40);
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html;charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
const labels=['मेरी झलक','मेरे ऑर्डर','कार्ट preview','पसंद की चीज़ें','डिलीवरी पता','मदद और शिकायत'];
async function run(browser,width){
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});let actor=A,enabled=false,extras=false;const calls=[],errors=[];let heldSession=null, supportUnavailable=false;
 const getConfig=()=>{const m={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:'b'.repeat(64),routes:{guest:[],private:['list_my_city_commercial_orders'],operations:[],auth:['session'],payment:[],packet:[],aftercare:extras?['list_my_city_commercial_support','read_my_city_commercial_support_case']:[],refundStatus:[]},offerArtifacts:{}},raw=JSON.stringify(m),digest=sha(raw),config=enabled?{enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:digest}:null;
 const address=JSON.stringify({version:'GS_SAVED_ADDRESS_ROUTE_V1',mode:'test',origin,sourceSha,routeManifestSha256:digest,hostReviewSha256:'e'.repeat(64),aclSha256:'424ae7f48436918ac3ace0f4c02968d503b40748588580f3832e09a9940bf236',route:'/api/gramsetu/saved-addresses/list'}),wishlist=JSON.stringify({version:'GS_WISHLIST_ROUTE_V1',mode:'test',origin,sourceSha,routeManifestSha256:digest,hostReviewSha256:'e'.repeat(64),aclSha256:'bf1c010cc34c1b22de9be70382b66835ccd6eb0ee7bbaff5a0fa7cbe406da0bc',actions:['list']});
 const declarations={RICH_CITY_BUILD:config,RICH_CITY_OPS_UI_BUILD:null,RICH_CITY_CATALOGUE_STOCK_BUILD:null,RICH_CITY_PACKET_UI_BUILD:null,RICH_CITY_AFTERCARE_UI_BUILD:extras?{version:'GS_RICH_AFTERCARE_UI_V1',mode:'test',sourceSha,routeManifestSha256:digest,uiReviewSha256:'c'.repeat(64),groups:['buyerSupportRead']}:null,RICH_CITY_REFUND_UI_BUILD:null,RICH_CITY_COLLECTION_UI_BUILD:null,RICH_CITY_SAVED_ADDRESS_UI_BUILD:extras?{version:'GS_RICH_SAVED_ADDRESS_UI_V1',manifestJson:address,manifestSha256:sha(address)}:null,RICH_CITY_WISHLIST_UI_BUILD:extras?{version:'GS_RICH_WISHLIST_UI_V1',manifestJson:wishlist,manifestSha256:sha(wishlist)}:null};
 return Object.entries(declarations).map(([k,v])=>'export const '+k+'='+JSON.stringify(v)+';').join('\n');};
 await ctx.route('**/*',async r=>{const q=r.request(),u=new URL(q.url());if(u.origin!==origin)return r.abort();const json=(v,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(v)});
  if(u.pathname.startsWith('/api/')){const h=await q.allHeaders();assert.equal(h.authorization,undefined);if(u.pathname==='/api/gramsetu/auth/session'){if(heldSession){const x=heldSession;heldSession=null;x.observed();await x.wait;}return actor?json({userId:actor,expiresAtMs:Date.now()+60000}):json({error:'authentication_required'},401);}assert.equal(h['x-gramsetu-expected-actor'],actor);assert(actor);const args=q.postDataJSON();calls.push([actor,u.pathname,args]);
  if(u.pathname==='/api/gramsetu/rpc/private/list_my_city_commercial_orders')return json({value:[]});
  if(u.pathname==='/api/gramsetu/wishlist/list'){assert.deepEqual(args,{});return json({testOnly:true,candidate:{handle:sha(actor),productName:actor===A?'QA पसंद A':'QA पसंद B',saved:false,reviewCurrent:true},rows:[],checkoutAllowed:false});}
  if(u.pathname==='/api/gramsetu/saved-addresses/list'){assert.deepEqual(args,{offset:0});return json({testOnly:true,rows:[{label:'GS-ADR-000000000001',district:actor===A?'उज्जैन':'रतलाम',pincode:actor===A?'456001':'457001',confirmed:true,reviewCurrent:true}],nextOffset:null,homeBookingEnabled:false});}
  if(u.pathname==='/api/gramsetu/aftercare/private/list_my_city_commercial_support'){assert.deepEqual(args,{p_limit:20});return supportUnavailable?json({error:'unavailable'},503):json({value:[]});}
  throw Error('unexpected API '+u.pathname);}
 const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';if(rel==='rich-city-build.js')return r.fulfill({contentType:'text/javascript',body:getConfig()});const f=path.join(root,rel==='index.html'?'rich-city-index.html':rel);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});return r.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});});
 const p=await ctx.newPage(),nav=p.locator('[data-rich-customer-nav]'),panel=p.locator('[data-rich-city-panel]');p.on('pageerror',e=>errors.push(e.message));
 await p.goto(base+'#/workspace/customer/overview');await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(await nav.count(),0);assert.equal(calls.length,0);
 enabled=true;await p.reload();await p.getByText('अभी कोई ऑर्डर नहीं मिला।').waitFor();assert.equal(await nav.locator('a').count(),2);assert.equal(await nav.locator('[aria-disabled=true]').count(),4);assert.equal(await nav.locator('[aria-current=page]').innerText(),labels[0]);
 extras=true;await p.reload();await nav.getByRole('link',{name:labels[3],exact:true}).waitFor();assert.equal(await nav.locator('a').count(),5);assert.equal(await nav.locator('[aria-disabled=true]').innerText(),'कार्ट preview · अभी बंद');
 assert.deepEqual(await nav.locator(':scope > *').allTextContents(),labels.map(x=>x===labels[2]?x+' · अभी बंद':x));
 assert((await nav.locator('a').evaluateAll(xs=>xs.map(x=>x.getAttribute('href')))).every(h=>h.startsWith('#/workspace/customer/')));
 await nav.getByRole('link',{name:labels[3],exact:true}).press('Enter');await p.getByRole('heading',{name:'QA पसंद A'}).waitFor();assert.equal(await nav.locator('[aria-current=page]').innerText(),labels[3]);assert.equal(await panel.getByRole('button',{name:'पसंद में रखें'}).count(),0);
 await nav.getByRole('link',{name:labels[4],exact:true}).click();await p.getByRole('heading',{name:'दर्ज किया गया जिला: उज्जैन · पिन: 456001'}).waitFor();assert.equal(await nav.locator('[aria-current=page]').innerText(),labels[4]);assert.equal(await panel.locator('form').count(),0);
 await nav.getByRole('link',{name:labels[5],exact:true}).click();await p.getByText('सर्वर से वर्तमान शिकायतें जाँची गईं।').waitFor();assert.equal(await nav.locator('[aria-current=page]').innerText(),labels[5]);assert.equal(await panel.locator('[data-support-intake]').count(),0);
 supportUnavailable=true;
 await p.reload();
 await panel.getByText('अधिकृत शिकायत सेवा अभी उपलब्ध नहीं।',{exact:true}).waitFor();
 assert.equal(await panel.getByText('सर्वर से वर्तमान शिकायतें जाँची गईं।',{exact:true}).count(),0);
 assert.equal(new URL(p.url()).hash,'#/workspace/customer/support');
 const beforeRetry=calls.length;
 supportUnavailable=false;
 await panel.getByRole('button',{name:'स्थिति फिर जाँचें',exact:true}).click();
 await panel.getByText('सर्वर से वर्तमान शिकायतें जाँची गईं।',{exact:true}).waitFor();
 assert.deepEqual(calls.slice(beforeRetry),[[A,'/api/gramsetu/aftercare/private/list_my_city_commercial_support',{p_limit:20}]]);
 assert.equal(await panel.locator('[data-support-intake]').count(),0);
 await nav.getByRole('link',{name:labels[1],exact:true}).click();await p.getByText('अभी कोई ऑर्डर नहीं मिला।').waitFor();assert.equal(await nav.locator('[aria-current=page]').innerText(),labels[1]);assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert(await nav.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
 await nav.getByRole('link',{name:labels[3],exact:true}).click();await p.getByRole('heading',{name:'QA पसंद A'}).waitFor();let observe,release;const observed=new Promise(r=>observe=r),waiting=new Promise(r=>release=r);heldSession={observed:observe,wait:waiting};actor=null;await p.evaluate(()=>window.dispatchEvent(new StorageEvent('storage',{key:'gramsetu-rich-account-session-v1'})));await observed;assert.equal(await nav.count(),0);assert.equal(await panel.getByRole('heading',{name:'QA पसंद A'}).count(),0);release();await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(await nav.count(),0);
 actor=B;await p.reload();await p.getByRole('heading',{name:'QA पसंद B'}).waitFor();assert.equal(await panel.getByRole('heading',{name:'QA पसंद A'}).count(),0);assert.equal(await nav.locator('[aria-current=page]').innerText(),labels[3]);
 await nav.getByRole('link',{name:labels[4],exact:true}).click();
 for (const reload of [false,true]) {
  if (reload) await p.reload();
  const address=panel.getByRole('heading',{name:'दर्ज किया गया जिला: रतलाम · पिन: 457001',exact:true});
  await address.waitFor();
  assert.equal(await address.count(),1);
  assert.equal(new URL(p.url()).hash,'#/workspace/customer/addresses');
  assert.equal(await nav.locator('[aria-current=page]').innerText(),labels[4]);
  assert.equal(await panel.getByText(/उज्जैन.*456001/).count(),0);
  assert.equal(await panel.locator('form').count(),0);
 }
 await p.goto(base+'#/workspace/seller/overview');await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(await nav.count(),0);
 assert(calls.every(x=>['/api/gramsetu/rpc/private/list_my_city_commercial_orders','/api/gramsetu/wishlist/list','/api/gramsetu/saved-addresses/list','/api/gramsetu/aftercare/private/list_my_city_commercial_support'].includes(x[1])));assert.deepEqual(errors,[]);await ctx.close();console.log('PASS current scoped customer navigation, keyboard, capability labels, account switch, no writes',width);}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const w of [1440,390,320])await run(b,w);}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1);});
