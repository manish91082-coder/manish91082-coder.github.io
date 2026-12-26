// Actual Chromium UI against intercepted synthetic statements and opaque refund reads.
// No hosted payment, finance mutation, payout or native database claim.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'..'),origin='https://gs-original-finance.invalid',base=origin+'/gramsetu/marketplace/',F='00000001-1111-4111-8111-111111111111',X='00000002-1111-4111-8111-111111111111',sha=x=>createHash('sha256').update(x).digest('hex'),sourceSha='a'.repeat(40);
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html;charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
const row={label:'GS-ST-ABCDEF012345',kind:'FINANCE_ASSIGNED_ORDER',state:'REVIEWED_STATEMENT_MATCH',amountMinor:12000,currency:'INR',reviewCurrent:true,paidBySystem:false,capturedMinor:13000,refundedMinor:0,providerFeeMinor:1000,providerFeeTaxMinor:0,sellerPayableMinor:10000,counterPayableMinor:500,commissionPayableMinor:500,merchantServicePayableMinor:500,taxLiabilityMinor:500};
const refund={handle:'b'.repeat(64),orderLabel:'GS-REF-ABCDEF012345',state:'REFUNDED',amountMinor:2500,recordedRefundMinor:2500,currency:'INR',kind:'RETURN',canonicalRecorded:true};
const original=['/workspace/ops/finance','/workspace/finance/settlements'],target='/workspace/finance/refund-status';
async function run(browser,width){const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});let actor=F,statement=true,refundGate=false,missingRead=false,denyRead=false;const calls=[],errors=[];
 let heldRefundRead;
 await ctx.route('**/*',async r=>{const q=r.request(),u=new URL(q.url());if(u.origin!==origin)return r.abort();const json=(v,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(v)});
  if(u.pathname.startsWith('/api/')){const h=await q.allHeaders();assert.equal(h.authorization,undefined);
   if(u.pathname==='/api/gramsetu/auth/session')return actor?json({userId:actor,expiresAtMs:Date.now()+60000}):json({code:'AUTH_REQUIRED'},401);
   if(h['x-gramsetu-expected-actor']!==actor)return json({code:'AUTH_REQUIRED'},401);
   assert.equal(q.method(),'POST');const a=q.postDataJSON();calls.push([u.pathname,actor,a]);
   if(u.pathname==='/api/gramsetu/beneficiary-statements/finance/list'){assert(statement);assert.deepEqual(a,{offset:0});return json({testOnly:true,scope:'PICKUP_AND_EXACT_WHOLESALE',rows:actor===F?[row]:[],nextOffset:null,wholesale:[],wholesaleTruncated:false,payoutsEnabled:false});}
   if(u.pathname==='/api/gramsetu/refund-status/finance/list'){assert(refundGate&&!missingRead);assert.deepEqual(a,{offset:0});return json({rows:actor===F?[refund]:[],nextOffset:null});}
   if(u.pathname==='/api/gramsetu/refund-status/finance/read'){
    assert(refundGate&&!missingRead);
    assert.deepEqual(a,{handle:refund.handle,offset:0});
    if(actor!==F||denyRead)return json({error:'refund_discovery_unavailable'},403);
    if(heldRefundRead){
     heldRefundRead.started();
     await heldRefundRead.response;
    }
    return json(refund);
   }
   throw Error('unexpected endpoint '+u.pathname);
  }
  const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';
  if(rel==='rich-city-build.js'){const m={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:'c'.repeat(64),routes:{guest:[],private:[],operations:[],auth:['session'],payment:[],packet:[],aftercare:[],refundStatus:refundGate?['finance-list',...(missingRead?[]:['finance-read'])]:[]},offerArtifacts:{}},raw=JSON.stringify(m),digest=sha(raw),config={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:digest},stmt=JSON.stringify({version:'GS_BENEFICIARY_STATEMENT_ROUTE_V1',mode:'test',origin,sourceSha,routeManifestSha256:digest,hostReviewSha256:'e'.repeat(64),aclSha256:'e745865e707ccc305ba9b946c7073a9338b6ae7000943753e771426b81998cf3',roles:['finance']}),statementUi=statement?{version:'GS_RICH_BENEFICIARY_UI_V1',manifestJson:stmt,manifestSha256:sha(stmt)}:null,refundUi=refundGate?{version:'GS_RICH_REFUND_UI_V1',mode:'test',sourceSha,routeManifestSha256:digest,uiReviewSha256:'d'.repeat(64),roles:['finance']}:null;
   return r.fulfill({contentType:'text/javascript',body:'export const RICH_CITY_BUILD='+JSON.stringify(config)+';export const RICH_CITY_OPS_UI_BUILD=null;export const RICH_CITY_CATALOGUE_STOCK_BUILD=null;export const RICH_CITY_PACKET_UI_BUILD=null;export const RICH_CITY_AFTERCARE_UI_BUILD=null;export const RICH_CITY_REFUND_UI_BUILD='+JSON.stringify(refundUi)+';export const RICH_CITY_COLLECTION_UI_BUILD=null;export const RICH_CITY_STATEMENT_UI_BUILD='+JSON.stringify(statementUi)+';'});
  }
  const f=path.join(root,rel==='index.html'?'rich-city-index.html':rel);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});return r.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});
 });
 const p=await ctx.newPage(),panel=p.locator('[data-rich-city-panel]'),link=panel.getByRole('link',{name:'आवंटित धनवापसी स्थिति जाँचें'});p.on('pageerror',e=>errors.push(e.message));
 // Fixture changes model a fresh document. A same-document hash navigation would
 // briefly run the previous build's flags against the new fixture.
 const go=async route=>{
  await p.goto('about:blank');
  await p.goto(base+'#'+route);
 },refundCalls=()=>calls.filter(x=>x[0].includes('/refund-status/')).length;
 for(const route of original){await go(route);await panel.getByRole('heading',{name:row.label}).waitFor();await panel.getByText('धनवापसी स्थिति की अलग सेवा अभी उपलब्ध नहीं है।').waitFor();assert.equal(await link.count(),0);}
 assert.equal(refundCalls(),0);
 refundGate=true;missingRead=true;await go(original[0]);await panel.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(await link.count(),0);assert.equal(refundCalls(),0); // malformed route pair closes the entire reviewed binding
 missingRead=false;
 for(const route of original){const before=refundCalls();await go(route);await panel.getByRole('heading',{name:row.label}).waitFor();assert.equal(await link.getAttribute('href'),'#'+target);assert.equal(refundCalls(),before);await link.click();await panel.getByRole('heading',{name:refund.orderLabel}).waitFor();assert.equal(refundCalls(),before+1);assert.equal(await panel.locator('form,input').count(),0);assert(!(await panel.innerText()).includes(refund.handle));await panel.getByRole('button',{name:'अभी की स्थिति खोलें'}).click();await panel.getByRole('heading',{name:'ताज़ा सर्वर पुष्टि'}).waitFor();assert.equal(refundCalls(),before+2);assert(!(await panel.innerText()).includes(refund.handle));}
 statement=false;let before=refundCalls();await go(original[0]);await link.waitFor();assert.equal(await panel.getByRole('heading',{name:row.label}).count(),0);assert.equal(refundCalls(),before);await link.click();await panel.getByRole('heading',{name:refund.orderLabel}).waitFor();denyRead=true;await panel.getByRole('button',{name:'अभी की स्थिति खोलें'}).click();await panel.getByText('अधिकृत धनवापसी रिकॉर्ड सत्यापित नहीं हुआ।',{exact:false}).waitFor();assert.equal(await panel.getByRole('heading',{name:'ताज़ा सर्वर पुष्टि'}).count(),0);
 actor=X;await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));await go(original[1]);await link.click();await panel.getByText('इस पेज पर कोई अधिकृत रिकॉर्ड नहीं।').waitFor();assert(!(await panel.innerText()).includes(refund.orderLabel));assert.equal(await panel.getByRole('button',{name:'अभी की स्थिति खोलें'}).count(),0);
 // Revoking a session while a valid Finance read is pending must clear the panel.
 actor=F;
 statement=true;
 denyRead=false;
 await go(target);
 const refundHeading=panel.getByRole('heading',{name:refund.orderLabel});
 const refundDetail=panel.getByRole('heading',{name:'ताज़ा सर्वर पुष्टि'});
 const checkRefund=panel.getByRole('button',{name:'अभी की स्थिति खोलें'});
 await refundHeading.waitFor();
 let markStarted, releaseResponse, readTimeout;
 const readStarted=new Promise(resolve=>{markStarted=resolve;});
 heldRefundRead={started:markStarted,response:new Promise(resolve=>{releaseResponse=resolve;})};
 try{
  await checkRefund.click();
  await Promise.race([
   readStarted,
   new Promise((_,reject)=>{readTimeout=setTimeout(()=>reject(Error('Finance read did not reach the fixture')),10000);}),
  ]);
  actor=null;
  await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));
  await refundHeading.waitFor({state:'detached'});
 }finally{
  clearTimeout(readTimeout);
  releaseResponse();
  heldRefundRead=undefined;
 }
 await p.waitForLoadState('networkidle');
 assert.equal(await refundHeading.count(),0);
 assert.equal(await refundDetail.count(),0);
 assert.equal(await checkRefund.count(),0);
 const signedOutReadCount=refundCalls();
 await p.reload();
 await panel.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();
 assert.equal(await refundHeading.count(),0);
 assert.equal(await refundDetail.count(),0);

 assert.equal(refundCalls(),signedOutReadCount);

 actor=F;
 await go(target);
 await refundHeading.waitFor();
 assert.equal(await refundDetail.count(),0);
 await checkRefund.click();
 await refundDetail.waitFor();
 assert(!(await panel.innerText()).includes(refund.handle));
 console.log('PASS Finance session loss clears pending refund details; authorized session reload and fresh read work',width);
 actor=X;
 statement=false;
 await go('/workspace/seller/billing');await panel.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(await link.count(),0);
 await go(original[0]+'/suffix');await panel.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(await link.count(),0);
 refundGate=false;await go(original[0]);await panel.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(await link.count(),0);assert.deepEqual(errors,[]);assert(calls.every(x=>/^\/api\/gramsetu\/(beneficiary-statements\/finance\/list|refund-status\/finance\/(list|read))$/.test(x[0])));
 await ctx.close();console.log('PASS original Ops finance and Finance settlements: statement retained, independent refund status only, no auto or write, foreign/closed/stale controls',width);
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const w of [1440,390])await run(b,w);}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1);});
