// 0228 + 0229 independently reviewed, intercepted TEST-only source.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..'),origin='https://gs-rich-dashboard.invalid',base=origin+'/gramsetu/marketplace/',uid=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111',A=uid(1),S=uid(2),F=uid(3),D=uid(4),C=uid(5),X=uid(6),FIN=uid(7),draft=uid(8),sha=x=>createHash('sha256').update(x).digest('hex'),sourceSha=process.env.GS_EXPECTED_SOURCE_SHA;
assert.match(sourceSha,/^[a-f0-9]{40}$/);assert.equal(require('node:child_process').execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),sourceSha);
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html;charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
const kinds={seller:'SELLER_PAYABLE',franchise:'FRANCHISE_SELLER_PAYABLE',counter:'COUNTER_PAYABLE',producer:'PRODUCER_NO_DIRECT_ALLOCATION',finance:'FINANCE_ASSIGNED_ORDER'},actors={seller:S,franchise:F,counter:C,producer:A,finance:FIN};
const ops=['read_my_city_commercial_actor_activations','read_my_city_commercial_enrollments','list_my_city_commercial_catalogue_work','read_my_city_commercial_catalogue_permissions','list_my_city_commercial_stock_dashboard','read_my_city_commercial_delivery_status','list_my_reviewed_packet_actions'];
async function run(browser,width){
 const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});let actor=A,gate=false,badDigest=false,revoked=false,staleAfter=false,activationReads=0,badRow=false,statementDenied=false,packetGate=false,applied=false,wrongStock=false;let packetExpiry=new Date(Date.now()+600000).toISOString();const calls=[];let heldPacketRead=null;
 await ctx.route('**/*',async r=>{const q=r.request(),u=new URL(q.url());if(u.origin!==origin)return r.abort();const json=(v,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(v)});if(u.pathname.startsWith('/api/')){const h=await q.allHeaders();assert.equal(h.authorization,undefined);if(u.pathname==='/api/gramsetu/auth/session')return json({userId:actor,expiresAtMs:Date.now()+60000});if(h['x-gramsetu-expected-actor']!==actor)return json({code:'AUTH_REQUIRED'},401);assert.equal(q.method(),'POST');const args=q.postDataJSON();calls.push([u.pathname,actor,args]);
 const sm=/^\/api\/gramsetu\/beneficiary-statements\/(seller|franchise|counter|producer|finance)\/list$/.exec(u.pathname);
 if(sm){const role=sm[1];assert.deepEqual(Object.keys(args),['offset']);if(actors[role]!==actor||statementDenied)return json({error:'statement_unavailable'},403);const row={label:'GS-ST-ABCDEF012345',kind:kinds[role],state:role==='producer'?'NO_DIRECT_PRODUCER_ALLOCATION':'REVIEWED_STATEMENT_MATCH',amountMinor:role==='producer'?null:12000,currency:'INR',reviewCurrent:role!=='producer',paidBySystem:false};if(role==='finance')Object.assign(row,{capturedMinor:13000,refundedMinor:0,providerFeeMinor:1000,providerFeeTaxMinor:0,sellerPayableMinor:10000,counterPayableMinor:500,commissionPayableMinor:500,merchantServicePayableMinor:500,taxLiabilityMinor:500});if(badRow)row.providerId='secret-provider';return json({testOnly:true,scope:'PICKUP_AND_EXACT_WHOLESALE',rows:args.offset===0?[row]:[],nextOffset:args.offset===0?20:null,wholesale:args.offset===0&&['seller','franchise'].includes(role)?[{label:'GS-WH-ABCDEF012345',kind:role==='seller'?'SUPPLIER_PAID_EVIDENCE':'FRANCHISE_PURCHASE_EVIDENCE',state:'RECORDED_PAID_TITLE',amountMinor:33000,currency:'INR',paidBySystem:false}]:[],wholesaleTruncated:false,payoutsEnabled:false});}
 const m=u.pathname.split('/').at(-1),role=actor===A?'PRODUCER':actor===S?'SELLER':actor===F?'FRANCHISE':actor===D?'DISTRIBUTOR':'OTHER';
 if(m===ops[0]){activationReads++;return json({value:role==='OTHER'?[]:[{role,activation_id:uid(9),capability_current:!revoked&&!(staleAfter&&activationReads>1)}]});}
 if(m===ops[1])return json({value:role==='OTHER'?[]:[{role,policy_current:true,review_attested:true,private_evidence_current:true,intake_status:'APPROVED',membership_status:'ACTIVE',private_secret:'never display'}]});
 if(m===ops[2]){assert.equal(actor,A);return json({value:[{draft_id:draft,product_name:'QA supply only',variant_name:'कपड़ा',producer_confirmed:false,private_secret:'never display'}]});}
 if(m===ops[3]){assert.equal(actor,A);assert.deepEqual(args,{p_draft:draft});return json({value:{draft_id:draft,can_producer_confirm:true}});}
 if(m===ops[4])return json({value:{actor_id:wrongStock?X:actor,mode:'test',lots:[{product_name:'QA lot',location_name:'QA site',view_scope:'CUSTODY',reviewable_available_quantity:2,active_held_quantity:1,sale_scope_status:'TEST',private_secret:'never display'}],dispatch:[],receive:[]}});
 if(m===ops[6]){assert.deepEqual(args,{p_limit:20});
  if(heldPacketRead){
   const held=heldPacketRead;heldPacketRead=null;held.started();
   await held.release;
   return json({error:'temporarily_unavailable'},503);
  }
  return json({value:actor===D&&!revoked?[{action_handle:uid(42),operation:'receive_city_inventory_custody',label_hi:'QA Ujjain custody',planned_quantity:1,accepted_quantity:null,site_label_hi:'QA site',expires_at:packetExpiry,status:applied?'ALREADY_APPLIED':'PENDING'}]:[]});}
 if(u.pathname==='/api/gramsetu/ops/packet-action'){assert.equal(actor,D);assert.deepEqual(args,{p_handle:uid(42),p_confirmed:true});assert.equal(applied,false);applied=true;return json({value:{status:'APPLIED'}});}
 if(m===ops[5])return json({value:actor===D?[{admission_current:!revoked,coverage:[{district:'उज्जैन',pincode:'456001',daily_capacity:3,status:'REVIEWED_PENDING_ROUTE'}],home_delivery_active:false}]:[]});
 if(m==='list_my_city_commercial_operations_work'){assert.equal(actor,F);assert.equal(args.p_operation,'HANDOVER');return json({value:{actor_id:actor,mode:'test',operation:'HANDOVER',rows:[]}});}
 throw Error('unexpected '+m);}
 const rel=decodeURIComponent(u.pathname.replace(/^\/gramsetu\/marketplace\//,''))||'index.html';
 if(rel==='rich-city-build.js'){const m={version:'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode:'test',origin,sourceSha,audience:'full_synthetic',reviewSha256:'b'.repeat(64),routes:{guest:[],private:[],operations:ops,auth:['session'],payment:[],packet:['action'],aftercare:['list_my_city_commercial_operations_work'],refundStatus:[]},offerArtifacts:{}},raw=JSON.stringify(m),digest=sha(raw),config={enabled:true,rpcMode:'same_origin_village_city_v8',mode:'test',origin,sourceSha,authUrl:origin+'/api/gramsetu/auth',routeManifestJson:raw,routeManifestSha256:digest},artifact=JSON.stringify({version:'GS_OPS_APPROVED_TEXTS_V1',sourceSha,origin,mode:'test',reviewSha256:'c'.repeat(64),enrollmentArtifacts:{},documentArtifacts:{}}),approval=gate?{version:'GS_RICH_OPS_UI_BINDING_V1',mode:'test',sourceSha,routeManifestSha256:digest,opsUiReviewSha256:'d'.repeat(64),groups:['dashboardRead'],artifactConfig:{manifestJson:artifact,manifestSha256:sha(artifact)}}:null,stmt=JSON.stringify({version:'GS_BENEFICIARY_STATEMENT_ROUTE_V1',mode:'test',origin,sourceSha,routeManifestSha256:digest,hostReviewSha256:'e'.repeat(64),aclSha256:'e745865e707ccc305ba9b946c7073a9338b6ae7000943753e771426b81998cf3',roles:Object.keys(kinds)}),statement=gate?{version:'GS_RICH_BENEFICIARY_UI_V1',manifestJson:stmt,manifestSha256:badDigest?'f'.repeat(64):sha(stmt)}:null;return r.fulfill({contentType:'text/javascript',body:'export const RICH_CITY_BUILD='+JSON.stringify(config)+';export const RICH_CITY_OPS_UI_BUILD='+JSON.stringify(approval)+';export const RICH_CITY_CATALOGUE_STOCK_BUILD=null;export const RICH_CITY_PACKET_UI_BUILD='+JSON.stringify(packetGate?{version:'GS_RICH_PACKET_UI_V1',mode:'test',sourceSha,routeManifestSha256:digest,uiReviewSha256:'e'.repeat(64)}:null)+';export const RICH_CITY_AFTERCARE_UI_BUILD=null;export const RICH_CITY_REFUND_UI_BUILD=null;export const RICH_CITY_COLLECTION_UI_BUILD=null;export const RICH_CITY_STATEMENT_UI_BUILD='+JSON.stringify(statement)+';'});}
 const f=path.join(root,rel==='index.html'?'rich-city-index.html':rel);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});return r.fulfill({contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});});
 const p=await ctx.newPage(),panel=p.locator('[data-rich-city-panel]'),errors=[];p.on('pageerror',e=>errors.push(e.message));
 async function route(hash){await p.goto(base+'#'+hash);}async function switchActor(a,hash){actor=a;await p.evaluate(()=>window.dispatchEvent(new Event('gramsetu:staging-session-changed')));assert.equal(await panel.getByText('GS-ST-ABCDEF012345').count(),0);await route(hash);await p.reload();}
 const overview='/workspace/distributor/overview',receive='/workspace/distributor/custody-receive',nav=panel.getByRole('navigation',{name:'वितरक के अगले अधिकृत काम'}),action=()=>calls.filter(x=>x[0].endsWith('/packet-action')).length;
 await route(overview);await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(calls.length,0);
 gate=true;actor=D;await p.reload();await p.getByText('QA lot').waitFor();assert.equal(await nav.count(),0);
 await route('/workspaces');await p.getByRole('link',{name:'वितरक की झलक · पात्रता जाँचें'}).waitFor();assert.equal(await p.getByRole('link',{name:'वितरक की झलक · अभी बंद'}).count(),0);
 packetGate=true;await p.reload();await p.getByRole('link',{name:'वितरक की झलक · पात्रता जाँचें'}).click();await nav.waitFor();assert.equal(await nav.getByRole('link').count(),2);
 wrongStock=true;await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await nav.waitFor({state:'detached'});assert.equal(action(),0);wrongStock=false;
 await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await nav.waitFor();revoked=true;await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await p.getByText('इस भूमिका की वर्तमान मंज़ूरी प्रमाणित नहीं।').waitFor();assert.equal(await nav.count(),0);revoked=false;
 await p.getByRole('button',{name:'स्थिति फिर जाँचें'}).click();await nav.waitFor();const now=Date.now(),expiresAt=now+10000;
 packetExpiry=new Date(expiresAt).toISOString();
 await p.clock.setFixedTime(new Date(now));
 await nav.getByRole('link',{name:'माल प्राप्त करने का आवंटन जाँचें'}).click();
 await p.getByRole('heading',{name:'QA Ujjain custody'}).waitFor();
 const refreshAssigned=panel.getByRole('button',{name:'स्थिति फिर जाँचें'});
 const packetReads=()=>calls.filter(([route])=>route.endsWith('/'+ops[6])).length;
 const beforeRefresh=packetReads();
 let started,release;
 const startedRead=new Promise(resolve=>{started=resolve;});
 heldPacketRead={started,release:new Promise(resolve=>{release=resolve;})};
 try{
  await refreshAssigned.press('Enter');
  await startedRead;
  assert.equal(await refreshAssigned.getAttribute('aria-disabled'),'true');
  assert(await refreshAssigned.evaluate(el=>el===document.activeElement));
  assert.equal(await panel.locator('form').count(),0);
  await refreshAssigned.press('Enter');
  assert.equal(packetReads(),beforeRefresh+1);
 }finally{release();}
 await panel.getByText(/स्वतंत्र आवंटित रिकॉर्ड की पुष्टि नहीं मिली/).waitFor();
 assert(await refreshAssigned.evaluate(el=>el===document.activeElement));
 assert.equal(await refreshAssigned.getAttribute('aria-disabled'),null);
 assert.equal(action(),0);
 await refreshAssigned.press('Enter');
 await p.getByRole('heading',{name:'QA Ujjain custody'}).waitFor();
 assert.equal(packetReads(),beforeRefresh+2);
 console.log('PASS assigned stock keyboard refresh sends one scoped read and recovers from a failed response',width);
 const check=panel.locator('input[type=checkbox]');
 const submit=panel.getByRole('button',{name:'जाँचा काम दर्ज करें'});
 const checkReplacement=async expiry=>{
  await check.check();
  packetExpiry=new Date(expiry).toISOString();
  await submit.press("Enter");
  await panel.locator('time[datetime="'+packetExpiry+'"]').waitFor();
  assert.equal(await panel.getByText(/आवंटन बदल गया है/).evaluate(node=>node===document.activeElement),true);
  await panel.getByText(/आवंटन बदल गया है/).waitFor();
  assert.equal(action(),0);
  assert.equal(await check.isChecked(),false);
  assert.equal(await panel.locator('time').getAttribute('datetime'),packetExpiry);
 };
 // An extension while the card is live changes what the distributor reviews.
 await checkReplacement(now+20000);
 // An expired on-screen confirmation must also be discarded if the server renews it.
 await p.clock.setFixedTime(new Date(now+21000));
 await checkReplacement(now+600000);
 await check.check();await submit.click();
 await panel.getByText('सर्वर ने यह काम दर्ज होने की पुष्टि की।').waitFor();assert.equal(action(),1);
 await switchActor(X,overview);await p.getByText('इस भूमिका की वर्तमान मंज़ूरी प्रमाणित नहीं।').waitFor();assert.equal(await nav.count(),0);assert.equal(await panel.getByText('QA lot').count(),0);await route(receive);await p.getByText('अभी कोई चालू स्वतंत्र आवंटन नहीं।').waitFor();assert.equal(await panel.locator('form').count(),0);assert.equal(action(),1);
 await route(receive+'/extra');await p.getByRole('heading',{name:'यह सुविधा अभी उपलब्ध नहीं है'}).waitFor();assert.equal(action(),1);
 assert.deepEqual(errors,[]);await ctx.close();console.log('PASS exact distributor directory and overview -> assigned receipt, expiry renewal and keyboard reconfirmation, role/stock denial, gate closed, foreign/deep-route denial',width);
}
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.GRAMSETU_TEST_CHROMIUM_EXECUTABLE});try{for(const w of [1440,390])await run(b,w);}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1);});
