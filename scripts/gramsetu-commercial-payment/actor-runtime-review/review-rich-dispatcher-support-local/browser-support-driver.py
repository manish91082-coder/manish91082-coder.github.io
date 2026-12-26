"""Actual Chromium via local exact-host CONNECT tunnel, no route interception.
The parent native fixture owns the server and native role bridge. No external
network, real accounts or provider. Returns one order for native invariant checks."""
import os
from playwright.sync_api import sync_playwright

def run_browser(origin,proxy,metadata,ready,stage_review=None):
 assert origin=='https://gs-current-review.invalid' and proxy.startswith('http://127.0.0.1:')
 actor,seller,other,counter,finance=str(metadata['buyer']),str(metadata['seller']),str(metadata['other']),str(metadata['counter']),str(metadata['finance']);ops,staff1,staff2=str(metadata['ops']),str(metadata['staff1']),str(metadata['staff2']);assert callable(stage_review)
 scope,slot=str(metadata['offer']),str(metadata['slot'])
 base=origin+'/gramsetu/marketplace/'
 def open_page(browser,width):
  ctx=browser.new_context(viewport={'width':width,'height':900},service_workers='block',ignore_https_errors=True)
  page=ctx.new_page();errors=[];foreign=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('request',lambda q:foreign.append(q.url) if not q.url.startswith(origin+'/') else None)
  page.goto(base+'#/');return ctx,page,errors,foreign
 def guest(page):
  box=page.locator('[data-rich-city-availability]');box.wait_for(timeout=15000);inp=box.locator('[name=pin]');go=lambda:box.get_by_role('button',name='उपलब्धता जाँचें').click()
  inp.fill('४५६००१');go();box.get_by_role('heading',name='QA connected Ujjain woven item').wait_for(timeout=15000);assert '25.00' in box.inner_text() and '5.00' in box.inner_text()
  inp.fill('456003');go();box.get_by_text('इस पिन और चयन के लिए कोई जाँचा उपलब्ध ऑफ़र नहीं मिला।').wait_for(timeout=15000)
 def signin(page,email,expected):
  session=page.evaluate("""async email=>{const r=await fetch('/api/gramsetu/auth/signin',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify({email,password:'SyntheticOnly'})});if(r.status!==200)throw Error('signin '+r.status);const s=await fetch('/api/gramsetu/auth/session',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:'{}'});return await s.json()}""",email)
  assert set(session)=={'userId','expiresAtMs'} and session['userId']==expected
 def rpc(page,actor,name,args):
  print('CURRENT_BROWSER_RPC_START '+name,flush=True)
  result=page.evaluate("""async({actor,name,args})=>{const {RICH_CITY_BUILD}=await import('./rich-city-build.js');const {createVillageCityBrowserBridge}=await import('./village-city-browser-bridge-v8.mjs');let diag=null;const f=async(url,opts)=>{const r=await fetch(url,opts);if(!r.ok){let code='UNKNOWN';try{const j=await r.clone().json();code=j.code||j.error||'UNKNOWN'}catch{}diag={status:r.status,code:/^[A-Za-z0-9_]{1,100}$/.test(code)?code:'REDACTED'}}return r};try{const b=await createVillageCityBrowserBridge({config:RICH_CITY_BUILD,fetchImpl:f});const v=b.bindView(await b.captureAction(actor));return {ok:true,value:await v.callRpc(name,args)}}catch(e){return {ok:false,diag,error:/^[A-Z0-9_]{1,100}$/.test(e.message)?e.message:'REDACTED'}}}""",{'actor':actor,'name':name,'args':args})
  if not result['ok']: print('CURRENT_BROWSER_RPC_DENIED '+name+' '+str(result.get('diag'))+' '+result.get('error',''),flush=True);raise AssertionError('current browser RPC denied '+name)
  print('CURRENT_BROWSER_RPC_PASS '+name,flush=True)
  return result['value']
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.environ['GS_TEST_CHROMIUM'],args=['--no-sandbox'],proxy={'server':proxy})
  bctx,bpage,be,bf=open_page(browser,390);sctx,spage,se,sf=open_page(browser,1440)
  guest(bpage);guest(spage);signin(bpage,'synthetic@example.invalid',actor)
  slots=rpc(bpage,actor,'list_my_city_commercial_pickup_slots',{'p_scope':scope});assert len(slots)==1 and slots[0]['slot_id']==slot
  quote=rpc(bpage,actor,'read_my_city_commercial_pickup_quote',{'p_scope':scope,'p_slot':slot,'p_quantity':1});assert quote['total_minor']==3000 and quote['terms_sha256']==ready['grants'][3]['sha256']
  terms=bpage.evaluate("""async({actor,grants})=>{const {RICH_CITY_BUILD,RICH_CITY_OPS_UI_BUILD}=await import('./rich-city-build.js');const {createVillageCityBrowserBridge}=await import('./village-city-browser-bridge-v8.mjs');const {createOperationalArtifactLoader}=await import('./operational-artifact-loader.mjs');const b=await createVillageCityBrowserBridge({config:RICH_CITY_BUILD});const offer=await b.loadApprovedOfferTerms({scopeId:grants[3].id,revision:1,sha256:grants[3].sha256});const a=await createOperationalArtifactLoader({...RICH_CITY_OPS_UI_BUILD.artifactConfig,sourceSha:RICH_CITY_BUILD.sourceSha,origin:location.origin,mode:'test',expectedActor:actor,getSession:b.getSession});return {offer,text:await a.loadApprovedAgreementTerms({policyId:grants[0].id,termsVersion:grants[0].version,sha256:grants[0].sha256})}}""",{'actor':actor,'grants':ready['grants']})
  assert terms['offer']==ready['inputs'][3][3] and terms['text']==ready['inputs'][0][3]
  ids=bpage.evaluate("""async()=>{const proof=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(proof))),x=>x.toString(16).padStart(2,'0')).join('');return{request:crypto.randomUUID(),digest,rawProof:proof}}""")
  args={'p_request_id':ids['request'],'p_scope':scope,'p_slot':slot,'p_quantity':1,'p_reviewed_quote':quote,'p_proof_sha256':ids['digest'],'p_confirmed':True}
  order=rpc(bpage,actor,'submit_my_city_commercial_pickup',args)
  assert rpc(bpage,actor,'submit_my_city_commercial_pickup',args)==order
  rows=rpc(bpage,actor,'list_my_city_commercial_orders',{'p_limit':20});assert any(x['order_id']==order for x in rows)
  signin(spage,'seller@example.invalid',seller);work=rpc(spage,seller,'list_my_city_commercial_operations_work',{'p_operation':'ACCEPT','p_limit':20});assert any(x['order_id']==order for x in work['rows'])
  bad=spage.evaluate("""async actor=>{const r=await fetch('/api/gramsetu/aftercare/private/list_my_city_commercial_operations_work',{method:'POST',headers:{'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},body:JSON.stringify({p_operation:'PACK',p_limit:20}),credentials:'same-origin'});return r.status}""",seller);assert bad in (403,503)
  req=spage.evaluate('()=>crypto.randomUUID()');assert rpc(spage,seller,'accept_city_commercial_pickup_order',{'p_order_id':order,'p_request_id':req,'p_confirmed':True})==order
  assert rpc(spage,seller,'list_my_city_commercial_operations_work',{'p_operation':'ACCEPT','p_limit':20})['rows']==[]
  def payrpc(page,who,path,args):
   print('CURRENT_BROWSER_SIMULATED_PAYMENT_START '+path,flush=True)
   r=page.evaluate("""async({who,path,args})=>{const {RICH_CITY_BUILD}=await import('./rich-city-build.js');const {createVillageCityBrowserBridge}=await import('./village-city-browser-bridge-v8.mjs');let diag=null;const f=async(url,opts)=>{const r=await fetch(url,opts);if(!r.ok){let code='UNKNOWN';try{const j=await r.clone().json();code=j.code||j.error||'UNKNOWN'}catch{}diag={status:r.status,code:/^[A-Za-z0-9_]{1,100}$/.test(code)?code:'REDACTED'}}return r};try{const b=await createVillageCityBrowserBridge({config:RICH_CITY_BUILD,fetchImpl:f});const v=b.bindView(await b.captureAction(who));return {ok:true,value:await v.paymentRpc(path,args)}}catch(e){return {ok:false,diag,error:/^[A-Z0-9_]{1,100}$/.test(e.message)?e.message:'REDACTED'}}}""",{'who':who,'path':path,'args':args})
   if not r['ok']:print('CURRENT_BROWSER_SIMULATED_PAYMENT_DENIED '+path+' '+str(r.get('diag')),flush=True);raise AssertionError('simulated payment typed route denied '+path)
   print('CURRENT_BROWSER_SIMULATED_PAYMENT_PASS '+path,flush=True);return r['value']
  ps=payrpc(bpage,actor,'session',{'orderId':order});assert ps['orderId']==order and ps['checkout']['amountMinor']==3000 and ps['checkout']['mode']=='test';assert ps['checkout']['providerOrderId']==ready['paymentCallback']['providerOrderId']
  assert payrpc(bpage,actor,'session',{'orderId':order})==ps
  # Browser receives only an explicitly simulated provider callback generated
  # by the isolated in-memory sandbox; no provider SDK, real key or network.
  cb=ready['paymentCallback'];assert payrpc(bpage,actor,'checkout',{'orderId':order,**cb})['status']=='CAPTURED'
  assert payrpc(bpage,actor,'status',{'orderId':order})['status']=='CAPTURED'
  def reviewed(page,who,name,args):
   stage_review(who,name,args)
   return rpc(page,who,name,args)
  packwork={'p_operation':'PACK','p_limit':20};w=reviewed(spage,seller,'list_my_city_commercial_operations_work',packwork);assert any(x['order_id']==order for x in w['rows'])
  pack={'p_order_id':order,'p_request_id':spage.evaluate('()=>crypto.randomUUID()'),'p_confirmed':True};assert reviewed(spage,seller,'pack_city_commercial_pickup',pack)=={'order_id':order,'pack_recorded':True,'request_id':pack['p_request_id']}
  cctx,cpage,ce,cf=open_page(browser,390);signin(cpage,'counter@example.invalid',counter)
  handwork={'p_operation':'HANDOVER','p_limit':20};w=reviewed(cpage,counter,'list_my_city_commercial_operations_work',handwork);assert any(x['order_id']==order for x in w['rows'])
  hand={'p_order_id':order,'p_handover_id':cpage.evaluate('()=>crypto.randomUUID()'),'p_raw_proof':ids['rawProof'],'p_confirmed':True}
  try:assert reviewed(cpage,counter,'handover_city_commercial_pickup',hand)=={'order_id':order,'handover_recorded':True,'handover_id':hand['p_handover_id']}
  finally:ids.pop('rawProof',None);hand.pop('p_raw_proof',None)
  # Explicit reviewed buyer owner receipt. No tax invoice claim.
  receiptList=reviewed(bpage,actor,'list_my_city_commercial_customer_receipt_orders',{'p_limit':20});assert any(x['orderId']==order for x in receiptList)
  receipt=reviewed(bpage,actor,'read_my_city_commercial_customer_receipt',{'p_order':order});assert receipt['orderId']==order and receipt['captureMinor']==3000 and receipt['testOnly'] is True and receipt['taxInvoice'] is False
  octx,opage,oe,of=open_page(browser,390);signin(opage,'other@example.invalid',other);assert rpc(opage,other,'list_my_city_commercial_orders',{'p_limit':20})==[]
  # Same-order support complaint, distinct Ops assignment and two independent
  # support rechecks. No external outreach; all messages synthetic QA text.
  ticket=reviewed(bpage,actor,'open_my_city_commercial_support',{'p_request_id':bpage.evaluate('()=>crypto.randomUUID()'),'p_order_id':order,'p_category':'PRODUCT','p_message':'QA wrong item','p_confirmed':True})
  rows=reviewed(bpage,actor,'list_my_city_commercial_support',{'p_limit':20});assert any(x['ticket_id']==ticket and x['is_owner'] for x in rows)
  opsctx,opspage,opse,opsf=open_page(browser,1440);signin(opspage,'ops@example.invalid',ops)
  def supportAct(page,who,rev,action,message=None,assignee=None):
   args={'p_ticket_id':ticket,'p_request_id':page.evaluate('()=>crypto.randomUUID()'),'p_expected_revision':rev,'p_action':action,'p_message':message,'p_assignee_id':assignee,'p_confirmed':True}
   r=reviewed(page,who,'act_my_city_commercial_support',args);assert r['ticket_id']==ticket and r['revision']==rev+1;return r['status']
  rows=reviewed(opspage,ops,'list_my_city_commercial_support',{'p_limit':20});assert any(x['ticket_id']==ticket and x['can_assign'] for x in rows)
  available=reviewed(opspage,ops,'list_city_commercial_support_assignees',{'p_ticket_id':ticket});assert any(x['assignee_id']==staff1 for x in available)
  assert supportAct(opspage,ops,0,'ASSIGN',assignee=staff1)=='ASSIGNED'
  s1ctx,s1page,s1e,s1f=open_page(browser,390);s1page.locator('[data-rich-city-availability]').wait_for(timeout=15000);signin(s1page,'staff1@example.invalid',staff1)
  rows=reviewed(s1page,staff1,'list_my_city_commercial_support',{'p_limit':20});assert any(x['ticket_id']==ticket and x['is_assigned_support'] for x in rows)
  assert reviewed(s1page,staff1,'read_my_city_commercial_support_case',{'p_ticket_id':ticket})['ticket_id']==ticket
  assert supportAct(s1page,staff1,1,'START')=='IN_PROGRESS'
  assert supportAct(s1page,staff1,2,'RESOLVE','QA first review')=='RESOLVED'
  assert supportAct(bpage,actor,3,'ESCALATE','QA independent recheck')=='OPEN'
  available=reviewed(opspage,ops,'list_city_commercial_support_assignees',{'p_ticket_id':ticket});assert not any(x['assignee_id']==staff1 for x in available) and any(x['assignee_id']==staff2 for x in available)
  assert supportAct(opspage,ops,4,'ASSIGN',assignee=staff2)=='ASSIGNED'
  assert reviewed(s1page,staff1,'read_my_city_commercial_support_case',{'p_ticket_id':ticket}) is None
  s2ctx,s2page,s2e,s2f=open_page(browser,390);s2page.locator('[data-rich-city-availability]').wait_for(timeout=15000);signin(s2page,'staff2@example.invalid',staff2)
  rows=reviewed(s2page,staff2,'list_my_city_commercial_support',{'p_limit':20});assert any(x['ticket_id']==ticket and x['is_assigned_support'] for x in rows)
  assert reviewed(s2page,staff2,'read_my_city_commercial_support_case',{'p_ticket_id':ticket})['ticket_id']==ticket
  assert supportAct(s2page,staff2,5,'START')=='IN_PROGRESS'
  assert supportAct(s2page,staff2,6,'RESOLVE','QA second independent review')=='RESOLVED'
  assert supportAct(bpage,actor,7,'CLOSE')=='CLOSED'
  support_case=reviewed(bpage,actor,'read_my_city_commercial_support_case',{'p_ticket_id':ticket});assert support_case['ticket_status']=='CLOSED' and support_case['revision']==8 and len(support_case['history'])==9
  print('PASS same-order support complaint, independent Ops assignments, two distinct reviews, old reviewer denied, owner close',flush=True)
  # Independently reviewed owner access should still return null for unrelated
  # buyer when native historical receipt ownership is checked.
  assert reviewed(opage,other,'read_my_city_commercial_customer_receipt',{'p_order':order}) is None
  buyerReturns=reviewed(bpage,actor,'list_my_city_commercial_return_work',{'p_operation':'BUYER','p_limit':20});assert any(x['order_id']==order for x in buyerReturns['rows'])
  # Existing independent native issuer creates the exact pre-approved
  # return request (not browser HTTP issuance). Browser consumes only
  # approved read/seller review/counter receipt grants on this same order.
  rid=bpage.evaluate('()=>crypto.randomUUID()')
  rrargs={'p_order_id':order,'p_return_id':rid,'p_quantity':1,'p_reason_code':'WRONG_ITEM','p_note':None,'p_confirmed':True}
  rr=stage_review(actor,'request_my_city_commercial_return',rrargs);assert rr=={'returnId':rid}
  case=reviewed(bpage,actor,'read_my_city_commercial_return',{'p_return_id':rid});assert case['return_id']==rid and case['order_id']==order
  sellerReturns=reviewed(spage,seller,'list_my_city_commercial_return_work',{'p_operation':'REVIEW','p_limit':20});assert any(x['return_id']==rid and x['order_id']==order for x in sellerReturns['rows'])
  ra={'p_order_id':order,'p_return_id':rid,'p_request_id':spage.evaluate('()=>crypto.randomUUID()'),'p_quantity':1,'p_confirmed':True};assert reviewed(spage,seller,'approve_city_commercial_return',ra)==rid
  counterReturns=reviewed(cpage,counter,'list_my_city_commercial_return_work',{'p_operation':'RECEIVE','p_limit':20});assert any(x['return_id']==rid and x['order_id']==order for x in counterReturns['rows'])
  rc={'p_order_id':order,'p_return_id':rid,'p_request_id':cpage.evaluate('()=>crypto.randomUUID()'),'p_quantity':1,'p_condition':'WRONG_ITEM','p_confirmed':True};assert reviewed(cpage,counter,'receive_city_commercial_return',rc)==rid
  case=reviewed(bpage,actor,'read_my_city_commercial_return',{'p_return_id':rid});assert case['return_id']==rid and case['received_quantity']==1
  # Exact independent native Finance approval; browser gets only opaque
  # refund handles and status, never canonical refund/payment/provider IDs.
  fctx,fpage,fe,ff=open_page(browser,1440);signin(fpage,'finance@example.invalid',finance)
  assert stage_review(finance,'finance_refund_approve',{'p_order':order,'p_return_id':rid,'p_amount_minor':2500})=={'approved':True}
  def refundrpc(page,who,role,action,args,expect=True):
   print('CURRENT_BROWSER_REFUND_DISCOVERY '+role+' '+action,flush=True)
   r=page.evaluate("""async({who,role,action,args})=>{const {RICH_CITY_BUILD}=await import('./rich-city-build.js');const {createVillageCityBrowserBridge}=await import('./village-city-browser-bridge-v8.mjs');let diag=null;const f=async(url,opts)=>{const r=await fetch(url,opts);if(!r.ok){let code='UNKNOWN';try{const j=await r.clone().json();code=j.code||j.error||'UNKNOWN'}catch{}diag={status:r.status,code:/^[A-Za-z0-9_]{1,100}$/.test(code)?code:'REDACTED'}}return r};try{const b=await createVillageCityBrowserBridge({config:RICH_CITY_BUILD,fetchImpl:f});const v=b.bindView(await b.captureAction(who));const method=role==='owner'?(action==='LIST'?'listMyRefundStatuses':'readMyRefundStatus'):(action==='LIST'?'listFinanceRefundStatuses':'readFinanceRefundStatus');return {ok:true,value:await v[method](args)}}catch(e){return {ok:false,diag,error:/^[A-Z0-9_]{1,100}$/.test(e.message)?e.message:'REDACTED'}}}""",{'who':who,'role':role,'action':action,'args':args})
   if expect:
    if not r['ok']:print('CURRENT_BROWSER_REFUND_DENIED '+role+' '+action+' '+str(r.get('diag')),flush=True);raise AssertionError('refund discovery denied')
    return r['value']
   assert not r['ok'];print('PASS revoked Finance opaque refund scope denied',flush=True)
  owner_list=refundrpc(bpage,actor,'owner','LIST',{'offset':0});assert len(owner_list['rows'])==1 and owner_list['rows'][0]['state']=='APPROVED' and owner_list['rows'][0]['amountMinor']==2500 and not owner_list['rows'][0]['canonicalRecorded']
  owner_handle=owner_list['rows'][0]['handle'];assert refundrpc(bpage,actor,'owner','READ',{'offset':0,'handle':owner_handle})==owner_list['rows'][0]
  fin_list=refundrpc(fpage,finance,'finance','LIST',{'offset':0});assert len(fin_list['rows'])==1 and fin_list['rows'][0]['state']=='APPROVED';fin_handle=fin_list['rows'][0]['handle'];assert refundrpc(fpage,finance,'finance','READ',{'offset':0,'handle':fin_handle})==fin_list['rows'][0]
  # Internal fixture-only server job triggers actual canonical worker.
  # No HTTP worker route, no browser-exposed refund ID, no external provider.
  assert stage_review(finance,'finance_refund_run',{'p_order':order,'p_return_id':rid})=={'approved':True}
  owner_after=refundrpc(bpage,actor,'owner','READ',{'offset':0,'handle':owner_handle});assert owner_after['state']=='REFUNDED' and owner_after['amountMinor']==2500 and owner_after['recordedRefundMinor']==2500 and owner_after['canonicalRecorded'] is True
  fin_after=refundrpc(fpage,finance,'finance','READ',{'offset':0,'handle':fin_handle});assert fin_after['state']=='REFUNDED' and fin_after['recordedRefundMinor']==2500 and fin_after['canonicalRecorded'] is True
  outsider=refundrpc(opage,other,'owner','LIST',{'offset':0});assert outsider['rows']==[]
  assert stage_review(finance,'finance_refund_revoke',{})=={'approved':True}
  refundrpc(fpage,finance,'finance','READ',{'offset':0,'handle':fin_handle},expect=False)
  assert refundrpc(bpage,actor,'owner','READ',{'offset':0,'handle':owner_handle})==owner_after
  
  # Same authenticated buyer reloads from exact host and sees the accepted order.
  bpage.reload();rows=rpc(bpage,actor,'list_my_city_commercial_orders',{'p_limit':20});assert any(x['order_id']==order for x in rows);assert reviewed(bpage,actor,'read_my_city_commercial_customer_receipt',{'p_order':order})==receipt
  for errors,foreign in [(be,bf),(se,sf),(oe,of),(ce,cf),(fe,ff),(opse,opsf),(s1e,s1f),(s2e,s2f)]:assert not errors,errors;assert not foreign,foreign
  s2ctx.close();s1ctx.close();opsctx.close();fctx.close();octx.close();cctx.close();sctx.close();bctx.close();browser.close()
  print('PASS actual current Chromium 390/1440 HTTPS guest, verified slots/₹30 quote, exact Hindi terms, idempotent order, independent seller ACCEPT, simulated TEST capture, scoped pack/handover, owner receipt, native-issued return + browser seller review/counter receipt/owner read, independently approved simulated refund ₹25, owner/Finance opaque read/revoke, fresh receipt reload, outsider denied',flush=True)
  return {'order':order,'return':rid,'ticket':ticket}
