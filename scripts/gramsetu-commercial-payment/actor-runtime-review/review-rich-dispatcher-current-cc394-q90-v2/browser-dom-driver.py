"""Actual Chromium via local exact-host CONNECT tunnel, no route interception.
The parent native fixture owns the server and native role bridge. No external
network, real accounts or provider. Returns one order for native invariant checks."""
import os
from pathlib import Path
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
  guest(bpage);guest(spage)
  def ui_login(page,email):
   page.goto(base+'#/account');page.locator('input[name=email]').wait_for(timeout=15000);page.locator('input[name=email]').fill(email);page.locator('input[name=password]').fill('SyntheticOnly');page.get_by_role('button',name='साइन इन',exact=True).click();page.get_by_text('आप अपने खाते में हैं।').wait_for(timeout=15000)
  def openui(page,path):
   url=base+'#'+path
   if page.url==url:page.reload()
   else:page.goto(url)
  def stage_routes(ctx,who):
   # Independent fixture reviewer pauses and verifies each exact outgoing private
   # aftercare action, then continues the same HTTP request unchanged. No route
   # fulfillment, no response mutation and no raw proof/credentials in output.
   def approve(route):
    name=route.request.url.rsplit('/',1)[-1];args=route.request.post_data_json
    if name=='list_my_city_commercial_operations_work' and args.get('p_operation')=='ACCEPT':route.continue_();return
    stage_review(who,name,args);route.continue_()
   ctx.route(origin+'/api/gramsetu/aftercare/private/*',approve)
  ui_login(bpage,'synthetic@example.invalid');ui_login(spage,'seller@example.invalid')
  stage_routes(bctx,actor);stage_routes(sctx,seller)
  openui(bpage,'/commercial-city');buyer=bpage.locator('[data-city-commercial-buyer=true]');buyer.wait_for(timeout=15000)
  buyer.locator('[name=pin]').fill('४५६००१');buyer.get_by_role('button',name='सामान खोजें').click();buyer.locator('[data-offer]').wait_for(timeout=15000)
  buyer.get_by_role('button',name='थैले में जोड़ें').click();buyer.get_by_text('अपनी मात्रा और समय चुनें।').wait_for(timeout=15000)
  buyer.locator('select').select_option(slot);buyer.get_by_role('button',name='कुल दाम और शर्तें देखें').click();buyer.get_by_role('heading',name='आपका पूरा हिसाब').wait_for(timeout=15000);assert '₹30.00' in buyer.inner_text() and ready['inputs'][3][3] in buyer.inner_text()
  buyer.locator('input[type=checkbox]').check();buyer.get_by_role('button',name='ऑर्डर भेजें').click();order_card=buyer.locator('[data-commercial-order]');order_card.wait_for(timeout=15000);order=order_card.get_attribute('data-commercial-order');assert order
  openui(spage,'/workspace/seller/orders');accept=spage.locator('[data-commercial-operation=ACCEPT] [data-commercial-order]');accept.wait_for(timeout=15000);assert accept.get_attribute('data-commercial-order')==order;accept.locator('input[name=confirmed]').check();accept.get_by_role('button',name='ऑर्डर स्वीकार करें').click();accept.wait_for(state='detached',timeout=15000);spage.get_by_text('काम सर्वर पर दर्ज हुआ। नया रिकॉर्ड ऊपर है।').wait_for(timeout=15000)
  if metadata.get('slotReplacementEnabled') is True:
   stage=stage_review(metadata['enrollmentVerifier'],'q90_setup',{'orderId':order});assert stage['approved'] is True
   buyer.get_by_role('button',name='स्थिति फिर जाँचें').click();choose=buyer.get_by_role('button',name='दूसरा समय देखें');choose.wait_for(timeout=20000);choose.click()
   buyer.get_by_text('मंज़ूर शर्तें',exact=True).wait_for(timeout=10000);assert buyer.get_by_role('button',name='सुरक्षित भुगतान खोलें').count()==0
   buyer.get_by_label('मैंने नया समय, वही केंद्र, कुल दाम और शर्तें पढ़कर पुष्टि की।').check();buyer.get_by_role('button',name='नए समय की पुष्टि करें').click();buyer.get_by_text('नया समय सर्वर पर दर्ज है।',exact=False).wait_for(timeout=20000)
   assert buyer.get_by_role('button',name='सुरक्षित भुगतान खोलें').count()==0
   # Exact old signed payment endpoint MUST deny. Never use a provider callback.
   code=bpage.evaluate('''async a=>{const r=await fetch('/api/gramsetu/payment/session',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json','x-gramsetu-expected-actor':a.actor},body:JSON.stringify({orderId:a.order})});let reason=null;try{const x=await r.json();reason=['not_found','payment_unavailable'].includes(x.error)?x.error:null}catch{}return {status:r.status,reason}}''',{'actor':actor,'order':order});print('Q90 old signed payment closed HTTP '+str(code['status'])+' '+str(code['reason']),flush=True);assert code=={'status':404,'reason':'not_found'} or code=={'status':503,'reason':'payment_unavailable'},'Q90 old signed payment must be denied'
   assert stage_review(metadata['enrollmentOps'],'q90_rollback',{'orderId':order})=={'approved':True}
   buyer.get_by_role('button',name='स्थिति फिर जाँचें').click();buyer.get_by_text('नया समय उपलब्ध नहीं। पुराना समय सुरक्षित है।').wait_for(timeout=20000)
   print('PASS actual combined Q90 independent reviewed slot branch then native rollback and same original payment restored',flush=True)
  buyer.get_by_role('button',name='स्थिति फिर जाँचें').click();buyer.get_by_role('button',name='सुरक्षित भुगतान खोलें').wait_for(timeout=15000);buyer.get_by_role('button',name='सुरक्षित भुगतान खोलें').click();bpage.get_by_role('button',name='काल्पनिक भुगतान पुष्टि करें').wait_for(timeout=15000);bpage.get_by_role('button',name='काल्पनिक भुगतान पुष्टि करें').click();buyer.get_by_text('भुगतान: प्राप्त').wait_for(timeout=15000)
  spage.get_by_role('button',name='काम फिर देखें').click();pack=spage.locator('[data-commercial-operation=PACK] [data-commercial-order]');pack.wait_for(timeout=15000);assert pack.get_attribute('data-commercial-order')==order;assert pack.locator('input[name=evidence]').count()==0;pack.locator('input[name=confirmed]').check();pack.get_by_role('button',name='पैकिंग दर्ज करें').click();pack.wait_for(state='detached',timeout=15000);spage.get_by_text('काम सर्वर पर दर्ज हुआ। नया रिकॉर्ड ऊपर है।').wait_for(timeout=15000)
  buyer.get_by_role('button',name='स्थिति फिर जाँचें').click();buyer.get_by_role('button',name='केंद्र पर देने का एकबारगी प्रमाण दिखाएँ').wait_for(timeout=15000);buyer.get_by_role('button',name='केंद्र पर देने का एकबारगी प्रमाण दिखाएँ').click();proof=buyer.locator('[data-commercial-proof]').inner_text();assert len(proof)==64
  cctx,cpage,ce,cf=open_page(browser,390);ui_login(cpage,'counter@example.invalid');stage_routes(cctx,counter);openui(cpage,'/workspace/franchise/pickup-proof');hand=cpage.locator('[data-commercial-operation=HANDOVER] [data-commercial-order]');hand.wait_for(timeout=15000);assert hand.get_attribute('data-commercial-order')==order
  try:hand.locator('input[name=proof]').fill(proof);hand.locator('input[name=confirmed]').check();hand.get_by_role('button',name='सामान सौंपना दर्ज करें').click();hand.wait_for(state='detached',timeout=15000);cpage.get_by_text('काम सर्वर पर दर्ज हुआ। नया रिकॉर्ड ऊपर है।').wait_for(timeout=15000)
  except Exception:raise AssertionError('local handover DOM failed') from None
  finally:proof=None
  # Continue actual receipt/support/return/refund via existing typed bridge if
  # a newly commissioned UI group isn't admitted; separately record DOM scope.
  # Remove browser-test pause routes for the existing explicitly staged calls.
  for ctx in [bctx,sctx,cctx]:ctx.unroute(origin+'/api/gramsetu/aftercare/private/*')
  def reviewed(page,who,name,args):stage_review(who,name,args);return rpc(page,who,name,args)
  receiptList=reviewed(bpage,actor,'list_my_city_commercial_customer_receipt_orders',{'p_limit':20});assert any(x['orderId']==order for x in receiptList)
  receipt=reviewed(bpage,actor,'read_my_city_commercial_customer_receipt',{'p_order':order});assert receipt['orderId']==order and receipt['captureMinor']==3000 and receipt['testOnly'] is True and receipt['taxInvoice'] is False
  octx,opage,oe,of=open_page(browser,390);opage.locator('[data-rich-city-availability]').wait_for(timeout=15000);ui_login(opage,'other@example.invalid')
  assert opage.evaluate("async()=>{const r=await fetch('/api/gramsetu/auth/session',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:'{}'});if(!r.ok)return null;return (await r.json()).userId}")==other
  assert rpc(opage,other,'list_my_city_commercial_orders',{'p_limit':20})==[]
  print('PASS actual DOM account/catalogue/bag/quote/terms/order/seller acceptance/local simulated payment/pack/counter handover',flush=True)
  # Actual owner receipt and support/return staff DOM. Independent fixture
  # review pauses only exact request, native result comes from real HTTP.
  stage_routes(bctx,actor);openui(bpage,'/workspace/customer/receipts');bpage.get_by_role('button',name='पावती खोलें').wait_for(timeout=15000);bpage.get_by_role('button',name='पावती खोलें').click();bpage.get_by_role('button',name='पावती डाउनलोड करें (TXT)').wait_for(timeout=15000)
  openui(bpage,'/workspace/customer/support');intake=bpage.locator('[data-support-intake]');intake.wait_for(timeout=15000);intake.locator('select[name=order]').select_option(order);intake.locator('select[name=category]').select_option('PRODUCT');intake.locator('textarea[name=message]').fill('QA wrong item');intake.locator('input[name=confirm]').check();intake.get_by_role('button',name='शिकायत भेजें').click();ticket_card=bpage.locator('[data-commercial-support-ticket]');ticket_card.wait_for(timeout=15000);ticket=ticket_card.get_attribute('data-commercial-support-ticket');assert ticket
  opsctx,opspage,opse,opsf=open_page(browser,1440);ui_login(opspage,'ops@example.invalid');stage_routes(opsctx,ops);openui(opspage,'/workspace/ops/support-assignment')
  def assign(who):
   card=opspage.locator('[data-commercial-support-ticket="'+ticket+'"]');card.get_by_role('button',name='अधिकारी तय करें').wait_for(timeout=15000);card.locator('select').select_option(who);card.locator('input[type=checkbox]').check();card.get_by_role('button',name='अधिकारी तय करें').click();card.get_by_text('अधिकारी को सौंपा',exact=False).first.wait_for(timeout=15000)
  def action(page,label,message=None):
   card=page.locator('[data-commercial-support-ticket="'+ticket+'"]');button=card.get_by_role('button',name=label,exact=True);button.wait_for(timeout=15000);form=button.locator('xpath=ancestor::form');
   if message is not None:form.locator('textarea').fill(message)
   form.locator('input[type=checkbox]').check();button.click();expected={'जाँच शुरू':'जाँच जारी','समाधान दर्ज':'समाधान दर्ज','स्वतंत्र दोबारा जाँच':'खुला','ग्राहक ने बंद किया':'बंद'}[label];card.get_by_role('heading').filter(has_text=expected).wait_for(timeout=15000);page.get_by_text('सर्वर पर स्थिति दर्ज और दोबारा जाँची गई।').wait_for(timeout=15000)
  assign(staff1)
  s1ctx,s1page,s1e,s1f=open_page(browser,390);ui_login(s1page,'staff1@example.invalid');stage_routes(s1ctx,staff1);openui(s1page,'/workspace/support/tickets');action(s1page,'जाँच शुरू');action(s1page,'समाधान दर्ज','QA first review')
  openui(bpage,'/workspace/customer/support');action(bpage,'स्वतंत्र दोबारा जाँच','QA independent recheck');openui(opspage,'/workspace/ops/support-assignment');eligible=opspage.locator('[data-commercial-support-ticket="'+ticket+'"] select');eligible.wait_for(timeout=15000);assert eligible.locator('option[value="'+staff1+'"]').count()==0;assign(staff2)
  openui(s1page,'/workspace/support/tickets');s1page.get_by_text('सर्वर से वर्तमान शिकायतें जाँची गईं।').wait_for(timeout=15000);assert s1page.locator('[data-commercial-support-ticket]').count()==0
  s2ctx,s2page,s2e,s2f=open_page(browser,390);ui_login(s2page,'staff2@example.invalid');stage_routes(s2ctx,staff2);openui(s2page,'/workspace/support/tickets');action(s2page,'जाँच शुरू');action(s2page,'समाधान दर्ज','QA second independent review')
  openui(bpage,'/workspace/customer/support');action(bpage,'ग्राहक ने बंद किया');ticket_card=bpage.locator('[data-commercial-support-ticket="'+ticket+'"]');assert ticket_card.locator('ol li').count()==9
  # Prior staff exact native negative read remains independent proof.
  for ctx in [bctx,opsctx,s1ctx,s2ctx]:ctx.unroute(origin+'/api/gramsetu/aftercare/private/*')
  assert reviewed(s1page,staff1,'read_my_city_commercial_support_case',{'p_ticket_id':ticket}) is None
  assert reviewed(opage,other,'read_my_city_commercial_customer_receipt',{'p_order':order}) is None
  # Native independent return issuance remains outside browser HTTP.
  rid=bpage.evaluate('()=>crypto.randomUUID()');rrargs={'p_order_id':order,'p_return_id':rid,'p_quantity':1,'p_reason_code':'WRONG_ITEM','p_note':None,'p_confirmed':True};assert stage_review(actor,'request_my_city_commercial_return',rrargs)=={'returnId':rid}
  stage_routes(sctx,seller);openui(spage,'/workspace/seller/returns');r=spage.locator('[data-aftercare-return="'+rid+'"]');r.wait_for(timeout=15000);assert r.locator('input[name=evidence]').count()==0;r.locator('input[name=confirmed]').check();r.get_by_role('button',name='वापसी मंज़ूर करें').click();r.wait_for(state='detached',timeout=15000)
  stage_routes(cctx,counter);openui(cpage,'/workspace/franchise/returns');r=cpage.locator('[data-aftercare-return="'+rid+'"]');r.wait_for(timeout=15000);assert r.locator('input[name=evidence]').count()==0;r.locator('input[name=quantity]').fill('1');r.locator('select[name=condition]').select_option('WRONG_ITEM');r.locator('input[name=confirmed]').check();r.get_by_role('button',name='वापस मिला सामान अलग दर्ज करें').click();r.wait_for(state='detached',timeout=15000)
  for ctx in [sctx,cctx]:ctx.unroute(origin+'/api/gramsetu/aftercare/private/*')
  stage_routes(bctx,actor);openui(bpage,'/workspace/customer/returns');bpage.locator('[data-aftercare-case="'+rid+'"]').get_by_text('सामान अलग रखा गया; बिक्री के लिए नहीं').wait_for(timeout=15000);bctx.unroute(origin+'/api/gramsetu/aftercare/private/*')
  print('PASS actual DOM receipt/support complaint/Ops assignment/independent reviewers/owner close and staff return review/receive with native independent return issuance',flush=True)
  # Exact independent native Finance approval; browser gets only opaque
  # refund handles and status, never canonical refund/payment/provider IDs.
  fctx,fpage,fe,ff=open_page(browser,1440);ui_login(fpage,'finance@example.invalid');assert fpage.evaluate("async()=>{const r=await fetch('/api/gramsetu/auth/session',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:'{}'});if(!r.ok)return null;return (await r.json()).userId}")==finance
  assert stage_review(finance,'finance_refund_approve',{'p_order':order,'p_return_id':rid,'p_amount_minor':2500})=={'approved':True}
  for page,path,role in [(bpage,'/workspace/customer/refund-status','owner'),(fpage,'/workspace/finance/refund-status','finance')]:
   print('CURRENT_REFUND_DOM_OPEN '+role,flush=True);openui(page,path);page.get_by_role('button',name='अभी की स्थिति खोलें').wait_for(timeout=15000);page.get_by_role('button',name='अभी की स्थिति खोलें').click();page.get_by_role('heading',name='ताज़ा सर्वर पुष्टि').wait_for(timeout=15000);assert page.get_by_text('अधिकृत धनवापसी की मंज़ूरी दर्ज; भुगतान बाकी').count()>=1;print('PASS CURRENT_REFUND_DOM_APPROVED '+role,flush=True)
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
  for page in [bpage,fpage]:
   page.get_by_role('button',name='स्थिति फिर जाँचें').click();page.get_by_text('सर्वर के लेखे में धनवापसी सत्यापित').first.wait_for(timeout=15000);page.get_by_role('button',name='अभी की स्थिति खोलें').click();page.get_by_role('heading',name='ताज़ा सर्वर पुष्टि').wait_for(timeout=15000)
  print('PASS actual owner and Finance refund status DOM before/after independent simulated worker',flush=True)
  owner_after=refundrpc(bpage,actor,'owner','READ',{'offset':0,'handle':owner_handle});assert owner_after['state']=='REFUNDED' and owner_after['amountMinor']==2500 and owner_after['recordedRefundMinor']==2500 and owner_after['canonicalRecorded'] is True
  fin_after=refundrpc(fpage,finance,'finance','READ',{'offset':0,'handle':fin_handle});assert fin_after['state']=='REFUNDED' and fin_after['recordedRefundMinor']==2500 and fin_after['canonicalRecorded'] is True
  outsider=refundrpc(opage,other,'owner','LIST',{'offset':0});assert outsider['rows']==[]
  assert stage_review(finance,'finance_refund_revoke',{})=={'approved':True}
  refundrpc(fpage,finance,'finance','READ',{'offset':0,'handle':fin_handle},expect=False)
  assert refundrpc(bpage,actor,'owner','READ',{'offset':0,'handle':owner_handle})==owner_after
  
  # Same authenticated buyer reloads from exact host and sees the accepted order.
  bpage.reload();rows=rpc(bpage,actor,'list_my_city_commercial_orders',{'p_limit':20});assert any(x['order_id']==order for x in rows);assert reviewed(bpage,actor,'read_my_city_commercial_customer_receipt',{'p_order':order})==receipt;stage_routes(bctx,actor);openui(bpage,'/workspace/customer/receipts');bpage.get_by_role('button',name='पावती खोलें').wait_for(timeout=15000);bpage.get_by_role('button',name='पावती खोलें').click();bpage.get_by_role('button',name='पावती डाउनलोड करें (TXT)').wait_for(timeout=15000);bctx.unroute(origin+'/api/gramsetu/aftercare/private/*')
  # Same exact local host/database, after commerce chain closes: six fresh
  # managed-identity applicants. Native reviewer prepares synthetic policies
  # inside current savepoint; independently preissued grants only.
  E=metadata['enrollmentActors'];assert stage_review(E['VERIFIER'],'enrollment_setup',{})=={'approved':True}
  def enrollment_routes(ctx,who):
   def approve(route):
    name=route.request.url.rsplit('/',1)[-1];args=route.request.post_data_json
    stage_review(who,name,args);route.continue_()
   ctx.route(origin+'/api/gramsetu/ops/private/*',approve)
  def enrollment_login(role,width):
   ctx,page,errs,foreign=open_page(browser,width);ui_login(page,'enrollment-'+role.lower()+'@example.invalid');assert page.evaluate("async()=>{const r=await fetch('/api/gramsetu/auth/session',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:'{}'});if(!r.ok)return null;return (await r.json()).userId}")==E[role];enrollment_routes(ctx,E[role]);return ctx,page,errs,foreign
  def docpath(role):return '/workspace/'+('customer' if role=='BUYER' else role.lower())+'/documents'
  def docs_ready(page,role):
   openui(page,docpath(role));docs=page.locator('[data-city-commercial-membership-documents]');docs.get_by_text('अपने खाते की स्थिति सर्वर से जाँची गई।',exact=True).wait_for(timeout=20000);return docs
  def document(page,docs,kind):
   item=docs.locator('[data-membership-kind='+kind+']');form=item.locator('form');form.locator('input[type=checkbox]').check();form.locator('button').click();button=item.get_by_role('button',name='प्रिंट योग्य HTML डाउनलोड करें');button.wait_for(timeout=20000)
   with page.expect_download(timeout=20000) as d:button.click()
   download=d.value;html=Path(download.path()).read_text(encoding='utf8');assert 'यह सरकारी प्रमाणपत्र, लाइसेंस या डिजिटल हस्ताक्षर नहीं है' in html and 'केवल काल्पनिक परीक्षण' in html;download.delete()
  vctx,vpage,ve,vf=enrollment_login('VERIFIER',1440);xctx,xpage,xe,xf=enrollment_login('OPS',1440)
  def staff_action(page,path,role,label,after):
   openui(page,path);card=page.locator('[data-city-enrollment-review] article').filter(has_text='QA synthetic '+role);b=card.get_by_role('button',name=label,exact=True);b.wait_for(timeout=20000);b.locator('xpath=ancestor::form').locator('input[type=checkbox]').check();b.click();card.get_by_text(after,exact=False).first.wait_for(timeout=20000);page.get_by_text('केवल आवंटित अधिकृत रिकॉर्ड।').wait_for(timeout=20000)
  enrollment_contexts=[];enrollment_evidence=[]
  for i,role in enumerate(['BUYER','PRODUCER','SELLER','FRANCHISE','DISTRIBUTOR','DELIVERY']):
   ctx,page,errs,foreign=enrollment_login(role,390 if i%2==0 else 1440);enrollment_contexts.append(ctx);enrollment_evidence.append((errs,foreign));openui(page,'/apply/'+role.lower());panel=page.locator('[data-rich-city-panel]');panel.get_by_text('जाँची शर्तें उपलब्ध हैं। पढ़कर अलग-अलग पुष्टि करें।').wait_for(timeout=20000);form=panel.locator('[data-city-commercial-enrollment] form')
   if role!='BUYER':
    for k,v in {'public_name':'QA synthetic '+role,'representative_name':'QA synthetic','site_name':'QA synthetic site '+role,'village':'QA synthetic village','district':'Ujjain','pincode':'456001'}.items():form.locator('[name='+k+']').fill(v)
    if role=='PRODUCER':form.locator('[name=kind]').select_option('SHG');form.locator('[name=activities][value=MADE]').check();form.locator('[name=activities][value=PACKED]').check()
    if role=='SELLER':form.locator('[name=kind]').select_option('SELLER')
   for name in ['terms','processing','accuracy','boundary']:form.locator('[name='+name+']').check()
   form.get_by_role('button',name='पुष्टि करके आवेदन भेजें').click();panel.get_by_text('सर्वर से अपना आवेदन मिल गया।').wait_for(timeout=20000)
   docs=docs_ready(page,role);assert docs.locator('[data-membership-kind=ROLE_CARD] form').count()==0;document(page,docs,'AGREEMENT_RECEIPT')
   stage=stage_review(E['VERIFIER'],'enrollment_prepare',{'role':role});assert stage['approved'] is True
   if role=='BUYER':
    openui(page,'/apply/buyer');a=panel.get_by_role('button',name='खरीदार प्रोफ़ाइल बनाएँ');a.wait_for(timeout=20000);a.locator('xpath=..').locator('input[type=checkbox]').check();a.click();panel.get_by_text('क्षमता की वर्तमान जाँच पास',exact=False).wait_for(timeout=20000)
   else:
    assert stage['assignment'];staff_action(vpage,'/workspace/verifier/enrollment',role,'स्वतंत्र पुष्टि दर्ज करें','स्वतंत्र पुष्टि दर्ज, अलग संचालन मंज़ूरी बाकी।');staff_action(xpage,'/workspace/operations/enrollment',role,'लंबित संस्था दर्ज करें','परिवहन या अन्य स्वतंत्र जाँच की पुष्टि बाकी।' if role=='DELIVERY' else 'प्रारंभिक संस्था लंबित; स्थल/पहचान की अलग जाँच।');assert stage_review(E['VERIFIER'],'enrollment_site',{'role':role})['approved'] is True
    if role=='DELIVERY':staff_action(xpage,'/workspace/operations/enrollment',role,'डिलीवरी भूमिका की अलग पुष्टि','डिलीवरी की स्वतंत्र भूमिका वर्तमान में जाँची गई। होम सेवा बंद।')
    else:staff_action(xpage,'/workspace/operations/enrollment',role,'भूमिका क्षमता सत्यापित करें','वर्तमान क्षमता सत्यापित — बिक्री नहीं।')
   docs=docs_ready(page,role);document(page,docs,'ROLE_CARD');document(page,docs,'MEMBERSHIP_CERTIFICATE');docs=docs_ready(page,role);assert docs.get_by_role('button',name='दस्तावेज़ खोलें').count()==3;print('PASS current same-host actual enrollment and three docs '+role,flush=True)
  # Delivery revocation leaves acceptance receipt but removes capability.
  for attempt in range(2):
   card=docs.locator('[data-membership-kind=ROLE_CARD]');card.get_by_role('button',name='दस्तावेज़ खोलें').click();down=card.get_by_role('button',name='प्रिंट योग्य HTML डाउनलोड करें')
   not_verified=page.get_by_text('स्वीकृत सामग्री या दस्तावेज़ का परिणाम सत्यापित नहीं हुआ। पहले स्थिति फिर जाँचें।',exact=True)
   down.or_(not_verified).first.wait_for(timeout=20000)
   if down.is_visible():break
   assert attempt==0 and not_verified.is_visible(),'Q90 combined Delivery read-only reopen failed'
   print('Observed Delivery document read not verified; one explicit read-only fresh status reopen',flush=True);docs=docs_ready(page,'DELIVERY')
  assert down.is_visible()
  assert stage_review(E['OPS'],'enrollment_revoke',{'role':'DELIVERY'})['approved'] is True;down.click();docs.get_by_text('दस्तावेज़ की वर्तमान मंज़ूरी नहीं मिली। डाउनलोड नहीं हुआ।').wait_for(timeout=20000)
  ectx,epage,ee,ef=enrollment_login('OUTSIDER',390);d=epage.evaluate("async actor=>{const r=await fetch('/api/gramsetu/ops/private/read_my_city_commercial_enrollments',{method:'POST',headers:{'content-type':'application/json','x-gramsetu-expected-actor':actor},credentials:'same-origin',body:'{}'});return {status:r.status,value:await r.json()}}",E['OUTSIDER']);assert d=={'status':200,'value':{'value':[]}};openui(epage,docpath('SELLER'));epage.get_by_text('इस भूमिका का स्वीकृत पंजीकरण अभी नहीं मिला।').wait_for(timeout=20000)
  for c in enrollment_contexts+[vctx,xctx,ectx]:c.close()
  for errors,foreign in enrollment_evidence+[(ve,vf),(xe,xf),(ee,ef)]:assert not errors,errors;assert not foreign,foreign
  print('PASS same exact host six applicant DOM, independent verifier and operations actions, 18 documents and delivery revoke/outsider denial',flush=True)
  for errors,foreign in [(be,bf),(se,sf),(oe,of),(ce,cf),(fe,ff),(opse,opsf),(s1e,s1f),(s2e,s2f)]:assert not errors,errors;assert not foreign,foreign
  s2ctx.close();s1ctx.close();opsctx.close();fctx.close();octx.close();cctx.close();sctx.close();bctx.close();browser.close()
  print('PASS actual current Chromium 390/1440 HTTPS guest, verified slots/₹30 quote, exact Hindi terms, one DOM order, independent seller ACCEPT, simulated TEST capture, scoped pack/handover, owner receipt, native-issued return + browser seller review/counter receipt/owner read, independently approved simulated refund ₹25, owner/Finance opaque read/revoke, fresh receipt reload, outsider denied',flush=True)
  return {'order':order,'return':rid,'ticket':ticket}
