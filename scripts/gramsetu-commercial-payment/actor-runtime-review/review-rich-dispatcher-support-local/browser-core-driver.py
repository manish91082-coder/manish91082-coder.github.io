"""Actual Chromium via local exact-host CONNECT tunnel, no route interception.
The parent native fixture owns the server and native role bridge. No external
network, real accounts or provider. Returns one order for native invariant checks."""
import os
from playwright.sync_api import sync_playwright

def run_browser(origin,proxy,metadata,ready):
 assert origin=='https://gs-current-review.invalid' and proxy.startswith('http://127.0.0.1:')
 actor,seller,other=str(metadata['buyer']),str(metadata['seller']),str(metadata['other'])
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
  ids=bpage.evaluate("""async()=>{const proof=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(proof))),x=>x.toString(16).padStart(2,'0')).join('');return{request:crypto.randomUUID(),digest}}""")
  args={'p_request_id':ids['request'],'p_scope':scope,'p_slot':slot,'p_quantity':1,'p_reviewed_quote':quote,'p_proof_sha256':ids['digest'],'p_confirmed':True}
  order=rpc(bpage,actor,'submit_my_city_commercial_pickup',args)
  assert rpc(bpage,actor,'submit_my_city_commercial_pickup',args)==order
  rows=rpc(bpage,actor,'list_my_city_commercial_orders',{'p_limit':20});assert any(x['order_id']==order for x in rows)
  signin(spage,'seller@example.invalid',seller);work=rpc(spage,seller,'list_my_city_commercial_operations_work',{'p_operation':'ACCEPT','p_limit':20});assert any(x['order_id']==order for x in work['rows'])
  bad=spage.evaluate("""async actor=>{const r=await fetch('/api/gramsetu/aftercare/private/list_my_city_commercial_operations_work',{method:'POST',headers:{'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},body:JSON.stringify({p_operation:'PACK',p_limit:20}),credentials:'same-origin'});return r.status}""",seller);assert bad==400
  req=spage.evaluate('()=>crypto.randomUUID()');assert rpc(spage,seller,'accept_city_commercial_pickup_order',{'p_order_id':order,'p_request_id':req,'p_confirmed':True})==order
  assert rpc(spage,seller,'list_my_city_commercial_operations_work',{'p_operation':'ACCEPT','p_limit':20})['rows']==[]
  octx,opage,oe,of=open_page(browser,390);signin(opage,'other@example.invalid',other);assert rpc(opage,other,'list_my_city_commercial_orders',{'p_limit':20})==[]
  # Same authenticated buyer reloads from exact host and sees the accepted order.
  bpage.reload();rows=rpc(bpage,actor,'list_my_city_commercial_orders',{'p_limit':20});assert any(x['order_id']==order for x in rows)
  for errors,foreign in [(be,bf),(se,sf),(oe,of)]:assert not errors,errors;assert not foreign,foreign
  octx.close();sctx.close();bctx.close();browser.close()
  print('PASS actual current Chromium 390/1440 HTTPS guest, verified slots/₹30 quote, exact Hindi terms, submitted one order, independent seller ACCEPT queue/action, fresh buyer reload, outsider empty',flush=True)
  return {'order':order}
