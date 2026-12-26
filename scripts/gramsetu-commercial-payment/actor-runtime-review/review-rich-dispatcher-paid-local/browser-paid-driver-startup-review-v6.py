"""Actual Chromium via local exact-host CONNECT tunnel, no route interception.
The parent native fixture owns the server and native role bridge. No external
network, real accounts or provider. Returns one order for native invariant checks."""
import os,faulthandler,sys
from contextlib import contextmanager
from playwright.sync_api import sync_playwright

def wait_anonymous_startup(page,origin,url,*,response_timeout=15000,completion_timeout=30000,navigation_timeout=30000,observation_ms=1500,quiet_ms=500):
 # Register all four event listeners before navigation. One matching URL can
 # have concurrent calls; every exact Request must own one 401 response and
 # successful completion. A finite startup observation window plus quiet
 # interval catches delayed/reordered startup requests; it is not a claim
 # about arbitrary future requests after this barrier.
 import time
 assert 0<quiet_ms<=observation_ms<completion_timeout
 requests={};responses=[];problems=[];last_event=[time.monotonic()]
 match=lambda q:q.url==origin+'/api/gramsetu/auth/session' and q.method=='POST'
 def touch():last_event[0]=time.monotonic()
 def started(q):
  if not match(q):return
  touch()
  if q in requests:problems.append('duplicate startup request event')
  else:requests[q]={'response':None,'finished':False,'failed':False}
 def answered(r):
  q=r.request
  if not match(q):return
  touch()
  if q not in requests or requests[q]['response'] is not None:
   problems.append('unmatched or duplicate startup response event');return
  requests[q]['response']=r;responses.append(r)
  if r.status!=401:problems.append('unexpected matching anonymous startup response status '+str(r.status))
 def finished(q):
  if not match(q):return
  touch()
  if q not in requests or requests[q]['finished'] or requests[q]['failed'] or requests[q]['response'] is None:
   problems.append('unmatched or duplicate startup completion event');return
  requests[q]['finished']=True
 def failed(q):
  if not match(q):return
  touch()
  if q in requests:requests[q]['failed']=True
  problems.append('matching anonymous startup request failed')
 listeners=(('request',started),('response',answered),('requestfinished',finished),('requestfailed',failed))
 for event,handler in listeners:page.on(event,handler)
 try:
  with page.expect_response(lambda r:match(r.request),timeout=response_timeout) as startup:
   page.goto(url,timeout=navigation_timeout)
  response=startup.value
  assert responses and responses[0].request==response.request,'startup response selection differs from observed first response'
  assert response.status==401,'fresh context anonymous session status '+str(response.status)
  start=time.monotonic();deadline=start+completion_timeout/1000
  while True:
   assert not problems,problems[0] if problems else ''
   now=time.monotonic()
   complete=bool(requests) and all(x['response'] is not None and x['response'].status==401 and x['finished'] and not x['failed'] for x in requests.values())
   if now>=deadline:raise AssertionError('anonymous startup observation deadline: matching request incomplete or not quiescent')
   if complete and now-start>=observation_ms/1000 and now-last_event[0]>=quiet_ms/1000:
    assert requests[response.request]['finished'],'startup session completion differs from response request'
    return response
   # Pump Playwright's event queue; never sleep outside the driver and
   # never rely on independently selected URL-level completion events.
   page.wait_for_timeout(min(25,max(1,int((deadline-now)*1000))))
 finally:
  for event,handler in listeners:page.remove_listener(event,handler)

# TEST-only recovery of one explicitly classified browser transport cancellation.
# The original V4 barrier still rejects every failed request; this only permits
# a permanently discarded fresh anonymous context to be replaced once.
import json,re,time,uuid
from pathlib import Path
class StartupTransportAbort(AssertionError):pass

def independently_completed_abort(events,attempt,trace,extra_post=False,foreign=False,main_navigations=1):
 if extra_post or foreign or main_navigations!=1:return False
 if not re.fullmatch('[a-f0-9]{32}',attempt):return False
 reqs={}
 for e in events:
  n=e.get('request');kind=e.get('event')
  if not isinstance(n,int) or n<1:return False
  if kind=='request':
   if n in reqs:return False
   reqs[n]=[]
  elif n not in reqs:return False
  reqs[n].append(e)
 if len(reqs)<2 or set(reqs)!=set(range(1,len(reqs)+1)):return False
 aborts=0
 for rs in reqs.values():
  kinds=[e['event'] for e in rs]
  if kinds not in (['request','response','requestfinished'],['request','response','requestfailed']):return False
  if rs[1].get('status')!=401:return False
  if kinds[-1]=='requestfailed':
   if rs[-1].get('failure')!='net::ERR_ABORTED':return False
   aborts+=1
 # At least one independently completed anonymous request, exactly one
 # cancellation AFTER 401 response headers. Never recover unknown status,
 # 200, reset, failed-before-header, unfinished, duplicated or multiple aborts.
 if aborts!=1:return False
 rows={}
 for e in trace:
  if e.get('attempt')!=attempt:continue
  if e.get('event') not in ('start','finish','close'):return False
  n=e.get('request')
  if not isinstance(n,int):return False
  rows.setdefault(n,[]).append(e)
 if len(rows)!=len(reqs):return False
 for rs in rows.values():
  if [e['event'] for e in rs]!=['start','finish','close'] or rs[1].get('status')!=401 or rs[2].get('completed') is not True:return False
 return True

def read_startup_trace(path):
 try:
  b=Path(path).read_bytes()
  if len(b)>1024*1024:return []
  return [json.loads(l) for l in b.splitlines()]
 except (OSError,UnicodeError,ValueError):return []

def observed_anonymous_startup(page,origin,url,attempt,trace_path,**kwargs):
 t=time.monotonic();events=[];ids={};main_nav=[0];extra_post=[False];foreign=[False]
 match=lambda q:q.url==origin+'/api/gramsetu/auth/session' and q.method=='POST'
 def num(q):
  if q not in ids:ids[q]=len(ids)+1
  return ids[q]
 def log(kind,q,extra=None):
  if match(q):
   e={'event':kind,'request':num(q),'ms':round((time.monotonic()-t)*1000)}
   if extra is not None:e.update(extra)
   events.append(e)
 def started(q):
  if not q.url.startswith(origin+'/') and not q.url.startswith('data:'):foreign[0]=True
  if q.method!='GET' and not match(q):extra_post[0]=True
  log('request',q)
 def failed_trace(q):
  f=q.failure or '';code=f if re.fullmatch(r'net::ERR_[A-Z0-9_]{1,80}',f) else 'UNKNOWN_FAILURE'
  log('requestfailed',q,{'failure':code})
 def nav(f):
  if f==page.main_frame:
   main_nav[0]+=1
   if f.url!=url:foreign[0]=True
 listeners=(('request',started),('response',lambda r:log('response',r.request,{'status':r.status})),('requestfinished',lambda q:log('requestfinished',q)),('requestfailed',failed_trace),('framenavigated',nav))
 for event,handler in listeners:page.on(event,handler)
 result='FAIL';classified=False
 try:
  response=wait_anonymous_startup(page,origin,url,**kwargs)
  result='PASS';return response
 except AssertionError as e:
  # Do not replace any assertion other than the exact original V4 failed
  # request assertion and independently confirmed completed-401 cancellation.
  classified=str(e)=='matching anonymous startup request failed' and independently_completed_abort(events,attempt,read_startup_trace(trace_path),extra_post[0],foreign[0],main_nav[0])
  if classified:raise StartupTransportAbort('classified completed anonymous 401 transport abort; old context must be discarded') from e
  raise
 finally:
  print('CURRENT_BROWSER_STARTUP_CAUSAL '+json.dumps({'result':result,'classified_discard_only':classified,'main_navigations':main_nav[0],'extra_post':extra_post[0],'foreign':foreign[0],'events':events},separators=(',',':')),flush=True)
  for event,handler in listeners:page.remove_listener(event,handler)

def open_reviewed_anonymous_context(browser,width,origin,url,trace_path,diagnostic,*,startup_options=None,on_context=None):
 # No authenticated or existing context accepted. Every attempt constructs a
 # new isolated storage context, no carry-over; first failed context closed
 # before second one is constructed; second failure always terminates.
 for index in range(2):
  with diagnostic('OPEN_CONTEXT_'+str(width)):
   ctx=browser.new_context(viewport={'width':width,'height':900},service_workers='block',ignore_https_errors=True)
  try:
   attempt=uuid.uuid4().hex
   ctx.set_extra_http_headers({'X-GS-Startup-Attempt':attempt})
   with diagnostic('NEW_PAGE_'+str(width)):
    page=ctx.new_page()
   errors=[];foreign=[]
   page.on('pageerror',lambda e:errors.append(str(e)))
   page.on('request',lambda q:foreign.append(q.url) if not q.url.startswith(origin+'/') else None)
   if on_context:on_context(page,attempt,index)
   with diagnostic('STARTUP_ANONYMOUS_'+str(width)):
    observed_anonymous_startup(page,origin,url,attempt,trace_path,**(startup_options or {}))
   ctx.set_extra_http_headers({})
   if index:print('CURRENT_BROWSER_STARTUP_RECOVERY_PASS fresh_context_only',flush=True)
   return ctx,page,errors,foreign
  except StartupTransportAbort:
   ctx.close()
   if index:raise
   print('CURRENT_BROWSER_STARTUP_DISCARDED classified_completed_401_abort; fresh_context_once',flush=True)
  except BaseException:
   ctx.close();raise
 raise AssertionError('unreachable startup recovery')

def run_browser(origin,proxy,metadata,ready,stage_review=None):
 assert origin=='https://gs-current-review.invalid' and proxy.startswith('http://127.0.0.1:')
 actor,seller,other,counter=str(metadata['buyer']),str(metadata['seller']),str(metadata['other']),str(metadata['counter']);assert callable(stage_review)
 scope,slot=str(metadata['offer']),str(metadata['slot'])
 base=origin+'/gramsetu/marketplace/'
 @contextmanager
 def diagnostic(label):
  # Stack only, no argument values/cookies/payloads. Existing whole fixture
  # outer timeout remains unchanged; this identifies a hung sync Playwright
  # operation even when the browser/driver stops responding.
  print('CURRENT_BROWSER_PHASE_START '+label,flush=True)
  faulthandler.dump_traceback_later(45,repeat=False,file=sys.stderr,exit=False)
  try:
   yield
   print('CURRENT_BROWSER_PHASE_PASS '+label,flush=True)
  finally:faulthandler.cancel_dump_traceback_later()
 def open_page(browser,width):
  ctx,page,errors,foreign=open_reviewed_anonymous_context(browser,width,origin,base+'#/',os.environ['GS_STARTUP_TRACE_PATH'],diagnostic)
  with diagnostic('STARTUP_HOME_RENDER_'+str(width)):
   page.locator('[data-rich-city-availability]').wait_for(timeout=15000)
  return ctx,page,errors,foreign
 def guest(page):
  box=page.locator('[data-rich-city-availability]');box.wait_for(timeout=15000);inp=box.locator('[name=pin]');go=lambda:box.get_by_role('button',name='उपलब्धता जाँचें').click()
  inp.fill('४५६००१');go();box.get_by_role('heading',name='QA connected Ujjain woven item').wait_for(timeout=15000);assert '25.00' in box.inner_text() and '5.00' in box.inner_text()
  inp.fill('456003');go();box.get_by_text('इस पिन और चयन के लिए कोई जाँचा उपलब्ध ऑफ़र नहीं मिला।').wait_for(timeout=15000)
 def signin(page,email,expected):
  with diagnostic('SYNTHETIC_SIGNIN_AND_SESSION'):
   session=page.evaluate("""async email=>{const r=await fetch('/api/gramsetu/auth/signin',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',signal:AbortSignal.timeout(12000),body:JSON.stringify({email,password:'SyntheticOnly'})});if(r.status!==200)throw Error('signin '+r.status);await r.arrayBuffer();const s=await fetch('/api/gramsetu/auth/session',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',signal:AbortSignal.timeout(12000),body:'{}'});return await s.json()}""",email)
   if not (isinstance(session,dict) and set(session)=={'userId','expiresAtMs'} and session['userId']==expected):
    print('CURRENT_BROWSER_SIGNIN_DENIED shape='+str(isinstance(session,dict) and set(session)=={'userId','expiresAtMs'})+' expected_actor_match='+str(isinstance(session,dict) and session.get('userId')==expected),flush=True)
    raise AssertionError('fixture fresh session actor mismatch')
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
  assert reviewed(cpage,counter,'handover_city_commercial_pickup',hand)=={'order_id':order,'handover_recorded':True,'handover_id':hand['p_handover_id']}
  # Explicit reviewed buyer owner receipt. No tax invoice claim.
  receiptList=reviewed(bpage,actor,'list_my_city_commercial_customer_receipt_orders',{'p_limit':20});assert any(x['orderId']==order for x in receiptList)
  receipt=reviewed(bpage,actor,'read_my_city_commercial_customer_receipt',{'p_order':order});assert receipt['orderId']==order and receipt['captureMinor']==3000 and receipt['testOnly'] is True and receipt['taxInvoice'] is False
  octx,opage,oe,of=open_page(browser,390);signin(opage,'other@example.invalid',other);assert rpc(opage,other,'list_my_city_commercial_orders',{'p_limit':20})==[]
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

  # Same authenticated buyer reloads from exact host and sees the accepted order.
  bpage.reload();rows=rpc(bpage,actor,'list_my_city_commercial_orders',{'p_limit':20});assert any(x['order_id']==order for x in rows);assert reviewed(bpage,actor,'read_my_city_commercial_customer_receipt',{'p_order':order})==receipt
  for errors,foreign in [(be,bf),(se,sf),(oe,of),(ce,cf)]:assert not errors,errors;assert not foreign,foreign
  octx.close();cctx.close();sctx.close();bctx.close();browser.close()
  print('PASS actual current Chromium 390/1440 HTTPS guest, verified slots/₹30 quote, exact Hindi terms, idempotent order, independent seller ACCEPT, simulated TEST capture, scoped pack/handover, owner receipt, native-issued return + browser seller review/counter receipt/owner read, fresh receipt reload, outsider denied',flush=True)
  return {'order':order,'return':rid}
