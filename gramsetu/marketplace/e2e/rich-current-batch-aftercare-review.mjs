import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';import{createHash,generateKeyPairSync,sign,randomUUID}from'node:crypto';import{createRequire}from'node:module';import{join}from'node:path';
const root=new URL('../',import.meta.url),require=createRequire(new URL('e2e/package.json',root)),{chromium}=require('playwright'),hash=x=>createHash('sha256').update(x).digest('hex');
const origin='https://gs-batch-review.invalid',sourceSha=process.env.GS_EXPECTED_SOURCE_SHA,closed=process.env.GS_CLOSED_ARCHIVE_ROOT;assert(closed);
const raw=await readFile(join(closed,'review-manifest.json'));const archived=JSON.parse(raw);assert.match(sourceSha,/^[a-f0-9]{40}$/);assert.equal(archived.source_sha,sourceSha);assert.equal(archived.production_ready,false);assert.equal(archived.deployable,false);
const files=new Map();for(const[n,d]of Object.entries(JSON.parse(raw).files)){const b=await readFile(join(closed,n));assert.equal(hash(b),d);files.set(n,b);}
const overlay=new Map();for(const n of ['rich-city-shell.js','rich-batch-aftercare-review.mjs']){const b=await readFile(new URL(n,root));assert.deepEqual(b,files.get(n));overlay.set(n,b);}
const existing=await readFile(new URL('rich-batch-action-test.mjs',root));assert.equal(hash(existing),'03981594bbbebcf20a7d37f9779f8fdfea9029e6722ab541b1004534e6ad52de');assert.equal(hash(existing),hash(files.get('rich-batch-action-test.mjs')));
const buildLocal=await readFile(new URL('rich-city-build.js',root));assert.equal(hash(buildLocal),hash(files.get('rich-city-build.js')));
const runtime=hash(Buffer.concat([...overlay.values(),existing,buildLocal])),manifest={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:runtime,routes:{guest:[],private:[],operations:[],auth:['session','signin','logout'],payment:[],packet:[],aftercare:[],refundStatus:[]},offerArtifacts:{}};
const json=JSON.stringify(manifest),cfg={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:json,routeManifestSha256:hash(json)},kp=generateKeyPairSync('ed25519'),approval={version:'GS_RICH_BATCH_TEST_V1',mode:'test',sourceSha,routeManifestSha256:cfg.routeManifestSha256,origin,reviewSha256:runtime,publicKey:Buffer.from(kp.publicKey.export({format:'jwk'}).x,'base64url').toString('base64')};
const rs={BUYER:randomUUID(),SELLER:randomUUID(),COUNTER:randomUUID(),FINANCE:randomUUID(),SUPPORT:randomUUID(),OPS:randomUUID()},batchRequest=randomUUID(),scopeA=randomUUID(),slotA=randomUUID(),scopeB=randomUUID(),slotB=randomUUID(),order=randomUUID(),declinedOrder=randomUUID(),returnId=randomUUID(),ticket=randomUUID(),supportRequest=randomUUID(),receiptId=randomUUID(),refundId=randomUUID();
const stage={
 RETURN_REQUEST:['/workspace/customer/returns','BUYER','DELIVERED','REQUESTED','एक गलत वस्तु की टेस्ट वापसी माँगें','टेस्ट वापसी अनुरोध दर्ज हुआ।'],
 RETURN_REVIEW:['/workspace/seller/returns','SELLER','REQUESTED','APPROVED','टेस्ट वापसी मंज़ूर करें','टेस्ट वापसी मंज़ूरी दर्ज हुई।'],
 RETURN_RECEIVE:['/workspace/franchise/returns','COUNTER','APPROVED','RECEIVED','एक पैक क्वारंटीन में लें','टेस्ट पैक क्वारंटीन में दर्ज हुआ।'],
 REFUND_FINANCE:['/workspace/finance/refund-status','FINANCE','RECEIVED','APPROVED_TEST_ONLY','केवल ₹25 टेस्ट धनवापसी मंज़ूर करें','टेस्ट वित्त मंज़ूरी दर्ज है; धनवापसी प्रमाण अलग से जाँचें।'],
 RETURN_STATUS:['/workspace/customer/returns','BUYER','RECEIVED',null,null,null],
 SUPPORT_OPEN:['/workspace/customer/support','BUYER','RECEIVED','OPEN','वापसी की टेस्ट शिकायत दर्ज करें','टेस्ट शिकायत दर्ज हुई।'],
 SUPPORT_ASSIGN:['/workspace/ops/support-assignment','OPS','OPEN','ASSIGNED','स्वतंत्र टेस्ट सहायता कर्मी आवंटित करें','टेस्ट सहायता कर्मी आवंटित हुआ।'],
 SUPPORT_START:['/workspace/support/tickets','SUPPORT','ASSIGNED','IN_PROGRESS','टेस्ट शिकायत की जाँच शुरू करें','टेस्ट शिकायत की जाँच शुरू हुई।'],
 SUPPORT_RESOLVE:['/workspace/support/tickets','SUPPORT','IN_PROGRESS','RESOLVED','जाँचा टेस्ट समाधान दर्ज करें','टेस्ट समाधान दर्ज हुआ।'],
 SUPPORT_CLOSE:['/workspace/customer/support','BUYER','RESOLVED','CLOSED','टेस्ट शिकायत बंद करें','टेस्ट शिकायत बंद हुई।'],
 SUPPORT_STATUS:['/workspace/customer/support','BUYER','CLOSED',null,null,null]
};
const revisions={SUPPORT_ASSIGN:0,SUPPORT_START:1,SUPPORT_RESOLVE:2,SUPPORT_CLOSE:3,SUPPORT_STATUS:4},msgOpen='QA wrong item returned; review original remedy and quarantine.',msgResolve='QA original-method simulated INR25 refund verified; INR5 retained; wrong item on HOLD.';
const rich='/gramsetu/marketplace/',mime=n=>n.endsWith('.html')?'text/html; charset=utf-8':n.endsWith('.js')||n.endsWith('.mjs')?'text/javascript; charset=utf-8':n.endsWith('.css')?'text/css':n.endsWith('.json')?'application/json':n.endsWith('.svg')?'image/svg+xml':'application/octet-stream';
const browser=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE,args:['--no-sandbox']});let passed=0;
async function run(op,{width=390,closedFlag=false,settled=false,capChange=null,recordChange=null,bindingChange=null,lost=false,badMutation=false,expectDeny=false,wrongInput=false,coactive=false}={}){
 const [path,role,status,next,label,ok]=stage[op],actor=rs[role],sp=op.startsWith('SUPPORT_'),currentTicket=sp&&op!=='SUPPORT_OPEN'?ticket:null,assignee=op==='SUPPORT_ASSIGN'?rs.SUPPORT:null;
 const done=settled||['SUPPORT_RESOLVE','SUPPORT_CLOSE','SUPPORT_STATUS'].includes(op);const p={version:'GS_PICKUP_BATCH_AFTERCARE_CAP_V2',mode:'test',sourceSha,routeManifestSha256:cfg.routeManifestSha256,origin,profile:randomUUID(),actor,session:hash(randomUUID()),role,path,operation:op,batchRequest,scopeA,slotA,scopeB,slotB,order,declinedOrder,returnId,ticketId:currentTicket,supportRequest:sp?supportRequest:null,assignee,receiptId,refundId:done?refundId:op==='RETURN_STATUS'?refundId:null,expiresAtMs:Date.now()+110000,...capChange};
 const payload=JSON.stringify(p),cap={payload,signature:sign(null,Buffer.from(payload),kp.privateKey).toString('base64')},binding=Object.fromEntries(Object.entries(p).filter(([k])=>!['version','mode','expiresAtMs'].includes(k)));
 const quarantine=!['RETURN_REQUEST','RETURN_REVIEW','RETURN_RECEIVE'].includes(op);
 const record={order,declinedOrder,returnId,ticketId:currentTicket,status:op==='RETURN_STATUS'&&done?'CLOSED':status,quantity:1,currency:'INR',captureMinor:3000,pickupFeeMinor:500,declinedMinor:3000,declinedPaymentMinor:0,declinedStatus:'SELLER_REJECTED',refundMinor:done?2500:0,retainedMinor:done?500:3000,refundState:done?'REFUNDED_VERIFIED':op==='RETURN_STATUS'?'FINANCE_CONFIRMATION_PENDING':'SEPARATE_FINANCE_REVIEW_REQUIRED',quarantine:quarantine?'QUARANTINE':null,qualityDisposition:quarantine?'HOLD':null,revision:revisions[op]??null,assignee,receiptId,refundId:p.refundId,captureMethod:'ONLINE',refundMethod:done?'ORIGINAL_ONLINE_TEST':null,refundJournalCount:done?1:0,approvedQuoteMinor:op==='REFUND_FINANCE'?2500:null,approvedQuotePickupFeeMinor:op==='REFUND_FINANCE'?0:null,...recordChange};
 const page=await browser.newPage({viewport:{width,height:920},serviceWorkers:'block'}),calls=[],errors=[];page.on('pageerror',e=>errors.push(e.name));
 try{
  await page.route('**/*',async route=>{const q=route.request(),u=new URL(q.url());if(u.origin!==origin)return route.abort();const respond=v=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(v)});
   if(u.pathname.startsWith(rich)&&q.method()==='GET'){const n=u.pathname.slice(rich.length)||'index.html';let b=overlay.get(n)||files.get(n);if(!b)return route.fulfill({status:404});if(n==='rich-city-build.js'){let x=b.toString();x=x.replace('export const RICH_CITY_BUILD=null;','export const RICH_CITY_BUILD='+JSON.stringify(cfg)+';');if(!closedFlag)x=x.replace('export const RICH_CITY_BATCH_TEST_UI_BUILD=null;','export const RICH_CITY_BATCH_TEST_UI_BUILD='+JSON.stringify(approval)+';');if(coactive)x=x.replace('export const RICH_CITY_AFTERCARE_UI_BUILD=null;','export const RICH_CITY_AFTERCARE_UI_BUILD='+JSON.stringify({enabled:true})+';');b=Buffer.from(x);}return route.fulfill({contentType:mime(n),body:b});}
   if(u.pathname==='/api/gramsetu/auth/session'&&q.method()==='POST')return respond({userId:actor,expiresAtMs:Date.now()+120000});
   if(u.pathname.startsWith('/api/gramsetu/local-test/batch-aftercare/')&&q.method()==='POST'){const method=u.pathname.split('/').at(-1),x=q.postDataJSON();assert.equal(q.headers()['x-gramsetu-expected-actor'],actor);calls.push(method);
    if(method==='AUTHORIZE'){assert.deepEqual(x,{path});return respond(cap);}
    assert.deepEqual(x.cap,cap);
    if(method==='READ'){assert.deepEqual(x.args,{});return respond({binding:{...binding,...bindingChange},record});}
    assert.equal(method,op);assert.equal(x.args.confirmed,true);assert(/^[0-9a-f-]{36}$/.test(x.args.request));if(op.startsWith('RETURN_')||op==='REFUND_FINANCE')assert.equal(x.args.returnId,returnId);if(op==='REFUND_FINANCE')assert.equal(x.args.amountMinor,2500);if(op==='SUPPORT_OPEN')assert.equal(x.args.request,supportRequest);if(op==='SUPPORT_ASSIGN')assert.equal(x.args.assignee,rs.SUPPORT);if(op.startsWith('SUPPORT_')&&op!=='SUPPORT_OPEN'){assert.equal(x.args.ticketId,ticket);assert.equal(x.args.revision,revisions[op]);}
    if(lost)return route.abort('failed');
    return respond({binding,record:{order:badMutation?declinedOrder:order,declinedOrder,returnId,ticketId:op==='SUPPORT_OPEN'?ticket:currentTicket,request:x.args.request,status:next,revision:sp?(op==='SUPPORT_OPEN'?0:revisions[op]+1):null,amountMinor:op==='REFUND_FINANCE'?2500:null}});
   }
   return route.fulfill({status:403});
  });
  await page.goto(origin+rich+'#'+path);await page.waitForFunction(()=>!!window.__gsRichCityShell);await page.getByRole('heading').first().waitFor();
  const panel=page.locator('[data-rich-batch-aftercare-test=true]');
  if(closedFlag||coactive){await page.waitForLoadState('networkidle');assert.deepEqual(calls,[]);assert.equal(await panel.count(),0);}
  else if(expectDeny){await page.waitForLoadState('networkidle');await panel.waitFor({state:'detached'});assert.equal(calls.filter(x=>x===op).length,0);assert.equal(await page.getByRole('button',{name:label??'UNAVAILABLE',exact:true}).count(),0);}
  else {await panel.waitFor({timeout:20000});
   if(!label){await panel.getByText(op==='RETURN_STATUS'?'टेस्ट वापसी जाँची गई':'टेस्ट शिकायत बंद',{exact:true}).waitFor();assert.match(await panel.textContent(),/क्वारंटीन/);assert.match(await panel.textContent(),done?/₹25.00/:/स्वतंत्र वित्तीय/);}
   else {const btn=panel.getByRole('button',{name:label,exact:true});await btn.waitFor();if(['RETURN_REVIEW','RETURN_RECEIVE','REFUND_FINANCE'].includes(op))await panel.getByLabel('स्वतंत्र टेस्ट समीक्षा प्रमाण SHA-256').fill(hash('LOCAL_ONLY_'+op));if(op==='RETURN_RECEIVE')await panel.getByLabel('गिने गए पैक').fill('1');if(['SUPPORT_OPEN','SUPPORT_RESOLVE'].includes(op))await panel.getByLabel('निजी टेस्ट शिकायत / समाधान').fill(wrongInput?'wrong fixture message':op==='SUPPORT_OPEN'?msgOpen:msgResolve);await btn.click();assert.equal(calls.filter(x=>x===op).length,0);await panel.getByRole('checkbox').check();await btn.click();if(wrongInput){assert.equal(calls.filter(x=>x===op).length,0);assert.deepEqual(errors,[]);passed++;console.log('PASS current rich reviewed TEST contract',op,'WRONG_INPUT_DENIED');return;}await panel.getByText(lost||badMutation?'स्थिति अनिश्चित। दोबारा कार्रवाई बंद; स्वतंत्र अधिकृत जाँच आवश्यक।':ok,{exact:true}).waitFor();assert.equal(calls.filter(x=>x===op).length,1);assert.equal(await btn.count(),0);}
  }
  assert.deepEqual(errors,[]);passed++;console.log('PASS current rich reviewed TEST contract',op,closedFlag?'DEFAULT_CLOSED':coactive?'COACTIVE_DENIED':expectDeny?'DENIED':lost?'LOST_ACK':badMutation?'CONFLICT_ACK':'VALID');
 }finally{await page.close();}
}
try{
 for(const op of Object.keys(stage))await run(op,{width:op==='RETURN_REQUEST'||op==='REFUND_FINANCE'?1440:390});
 await run('RETURN_STATUS',{settled:true,width:1440});
 for(const width of [390,1440])await run('RETURN_REQUEST',{closedFlag:true,width});
 await run('RETURN_REQUEST',{coactive:true});
 await run('RETURN_REQUEST',{capChange:{actor:randomUUID()},expectDeny:true});
 await run('RETURN_REQUEST',{capChange:{role:'COUNTER'},expectDeny:true});
 await run('RETURN_REQUEST',{capChange:{expiresAtMs:Date.now()-1000},expectDeny:true});
 await run('RETURN_REQUEST',{recordChange:{order:declinedOrder},expectDeny:true});
 await run('RETURN_RECEIVE',{bindingChange:{slotA:slotB},expectDeny:true});
 await run('REFUND_FINANCE',{recordChange:{approvedQuoteMinor:3000},expectDeny:true});
 await run('REFUND_FINANCE',{recordChange:{captureMinor:6000},expectDeny:true});
 await run('RETURN_STATUS',{settled:true,recordChange:{refundMinor:3000,retainedMinor:0},expectDeny:true});
 await run('RETURN_STATUS',{settled:true,recordChange:{receiptId:randomUUID()},expectDeny:true});
 await run('RETURN_STATUS',{settled:true,recordChange:{refundId:randomUUID()},expectDeny:true});
 await run('RETURN_STATUS',{settled:true,recordChange:{refundMethod:'OTHER'},expectDeny:true});
 await run('RETURN_STATUS',{settled:true,recordChange:{refundJournalCount:2},expectDeny:true});
 await run('SUPPORT_RESOLVE',{recordChange:{qualityDisposition:null},expectDeny:true});
 await run('SUPPORT_RESOLVE',{recordChange:{refundMinor:0,retainedMinor:3000,refundState:'FINANCE_CONFIRMATION_PENDING'},expectDeny:true});
 await run('SUPPORT_CLOSE',{recordChange:{revision:2},expectDeny:true});
 await run('SUPPORT_CLOSE',{recordChange:{ticketId:randomUUID()},expectDeny:true});
 await run('RETURN_REQUEST',{lost:true});
 await run('REFUND_FINANCE',{badMutation:true});
 await run('SUPPORT_OPEN',{wrongInput:true});
 console.log('PASS CURRENT source controlled rich aftercare exact opaque signed scope and default closed; count',passed,'runtime',runtime,'manifest',cfg.routeManifestSha256);
}finally{await browser.close();}
