import os,sys,json,hashlib,hmac,pathlib,time,mimetypes
from uuid import UUID,uuid4
from playwright.sync_api import sync_playwright
root=pathlib.Path(os.environ['GS_REVIEW_REPO']).resolve()
review_dir=root/'scripts/gramsetu-commercial-payment/actor-runtime-review'
web=root/'gramsetu/marketplace'
origin='https://gs-native-review.invalid';base=origin+'/gramsetu/marketplace/'
dig=lambda s:hashlib.sha256(s.encode()).hexdigest()
sha=lambda b:hashlib.sha256(b).hexdigest()
slot_lane='gs_test_commercial_slot_reader';slot_key=bytes.fromhex('77'*32)
terms='pickup offer and returns';terms_sha=dig(terms)
def hook(g,db,profile,profile_id,profile_sha,auth_keys,buyer,seller,other,counter,scope,slot,lot):
 admin=g['admin'];val=g['val'];actor_rpc=g['actor_rpc'];DBError=g['DBError'];typed_aftercare=g['typed_aftercare'];payment_stage=g['payment_stage'];worker=g['worker']
 # Exact synthetic profile lane and dual-authority session admission only.
 sid=dig('fixture buyer browser session');expires=int(time.time())+180
 db.execute("INSERT INTO gramsetu_slot_reader_private.keys VALUES(%s,decode(%s,'hex'))",profile_id,slot_key.hex())
 msg='|'.join(['GS-TEST-SLOT-ADMISSION-v1',profile_sha,str(buyer),sid,str(scope),'456001',str(slot),str(expires)])
 db.execute('INSERT INTO gramsetu_slot_reader_private.admissions VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s)',profile_id,buyer,sid,scope,'456001',slot,expires,*[hmac.new(k,msg.encode(),'sha256').hexdigest() for k in auth_keys])
 pack_evidence=dig('approved fixture pack');mock_pay=g['mock_pay']
 def snapshot():
  return (val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot),val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',slot),*[val('SELECT count(*) FROM marketplace.'+t) for t in ['orders','payments','stock_reservations','commercial_capture_journal','commercial_refund_journal','city_commercial_seller_acceptances','city_commercial_pickup_pack_evidence','assisted_pickup_handovers','city_commercial_customer_receipts']])
 before=snapshot()
 def slot_read(actor,sess,scope_req):
  assert actor==buyer and sess==sid and scope_req==str(scope)
  admin();db.execute('SAVEPOINT browser_slots')
  try:
   db.execute('SET SESSION AUTHORIZATION '+slot_lane)
   c=val('SELECT gramsetu_slot_reader_runtime.challenge()');assert c['test_profile_sha256']==profile_sha
   exp=int(time.time())+15
   msg='|'.join(['GS-TEST-SLOT-READER-v1',profile_sha,slot_lane,c['key_id'],c['transport_review_sha256'],c['role_review_sha256'],c['allowlist_sha256'],c['xid'],str(c['pid']),sess,str(actor),str(scope),'456001',str(slot),str(exp)])
   out=val('SELECT gramsetu_slot_reader_runtime.list_slots(%s,%s,%s,%s,%s,%s,%s)',actor,sess,scope,'456001',slot,exp,hmac.new(slot_key,msg.encode(),'sha256').hexdigest())
   admin();db.execute('RELEASE SAVEPOINT browser_slots');return out
  except BaseException:db.execute('ROLLBACK TO SAVEPOINT browser_slots');db.execute('RELEASE SAVEPOINT browser_slots');admin();raise
 def guest(args):
  assert set(args)=={'p_pin','p_limit'} and args['p_limit']==12 and isinstance(args['p_pin'],str)
  admin();db.execute('SAVEPOINT browser_guest')
  try:
   db.execute('SET LOCAL ROLE anonymous');out=val('SELECT marketplace.list_city_commercial_pickup_offers(%s,%s)',args['p_pin'],args['p_limit'])
   admin();db.execute('RELEASE SAVEPOINT browser_guest')
   assert all(x['id']==str(scope) and x['mode']=='test' for x in out),out
   return out
  except BaseException:db.execute('ROLLBACK TO SAVEPOINT browser_guest');db.execute('RELEASE SAVEPOINT browser_guest');admin();raise
 # Seller queue read-only fixture bridge. Existing signed aftercare queue
 # admits PACK/HANDOVER, not ACCEPT; exact current fixture seller and profile
 # scope checked server-side then existing canonical projection under
 # synthetic authenticated claim, restored immediately. No host grant.
 def seller_queue(actor,args,selected):
  assert actor==seller and args=={'p_operation':'ACCEPT','p_limit':20} and selected is not None
  admin();db.execute('SAVEPOINT browser_queue');prior=val("SELECT current_setting('request.jwt.claim.sub',true)")
  try:
   prof=val("SELECT gramsetu_test_private.profile_current('gs_live_seller_rpc')");assert prof['profile_sha256']==profile_sha and str(actor) in prof['lanes']['gs_live_seller_rpc']['actors']
   assert val('SELECT count(*) FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s AND offer_scope_id=%s',selected,scope)==1
   db.select_actor(actor)
   out=val('SELECT marketplace.list_my_city_commercial_operations_work(%s,%s)','ACCEPT',20)
   admin();db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(prior or '',));db.execute('RELEASE SAVEPOINT browser_queue')
   assert out['actor_id']==str(actor) and out['mode']=='test' and out['operation']=='ACCEPT' and all(x['order_id']==str(selected) for x in out['rows'])
   return out
  except BaseException:db.execute('ROLLBACK TO SAVEPOINT browser_queue');db.execute('RELEASE SAVEPOINT browser_queue');admin();raise
 source_sha='cb23e980a573659502d0cf682c0fcf4a2587d3f2'
 private=['list_my_city_commercial_orders','list_my_city_commercial_pickup_slots','read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup','list_my_city_commercial_operations_work','accept_city_commercial_pickup_order']
 manifest=dict(version='GS_VILLAGE_CITY_ROUTE_MANIFEST_V3',mode='test',origin=origin,sourceSha=source_sha,audience='controlled_review',reviewSha256=dig('fixture only review'),routes=dict(guest=['list_city_commercial_pickup_offers'],private=private,operations=[],auth=['session'],payment=[]),offerArtifacts={str(scope):dict(revision=1,sha256=terms_sha)})
 raw=json.dumps(manifest,separators=(',',':'))
 cfg=dict(enabled=True,rpcMode='same_origin_village_city_v3',mode='test',origin=origin,sourceSha=source_sha,authUrl=origin+'/api/gramsetu/auth',routeManifestJson=raw,routeManifestSha256=dig(raw))
 build='export const RICH_CITY_BUILD='+json.dumps(cfg)+';export const RICH_CITY_OPS_UI_BUILD=null;export const RICH_CITY_CATALOGUE_STOCK_BUILD=null;export const RICH_CITY_PACKET_UI_BUILD=null;export const RICH_CITY_AFTERCARE_UI_BUILD=null;export const RICH_CITY_REFUND_UI_BUILD=null;export const RICH_CITY_COLLECTION_UI_BUILD=null;'
 aftercare=['list_my_city_commercial_operations_work','pack_city_commercial_pickup','handover_city_commercial_pickup','list_my_city_commercial_customer_receipt_orders','read_my_city_commercial_customer_receipt']
 m8=dict(version='GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode='test',origin=origin,sourceSha=source_sha,audience='full_synthetic',reviewSha256=dig('fixture typed aftercare review'),routes=dict(guest=[],private=[],operations=[],auth=['session'],payment=[],packet=[],aftercare=aftercare,refundStatus=[]),offerArtifacts={})
 r8=json.dumps(m8,separators=(',',':'));c8=dict(enabled=True,rpcMode='same_origin_village_city_v8',mode='test',origin=origin,sourceSha=source_sha,authUrl=origin+'/api/gramsetu/auth',routeManifestJson=r8,routeManifestSha256=dig(r8))
 approval8=dict(version='GS_RICH_AFTERCARE_UI_V1',mode='test',sourceSha=source_sha,routeManifestSha256=dig(r8),uiReviewSha256=dig('fixture typed UI review'),groups=['receipt','counterRead','counterProof'])
 build8='export const RICH_CITY_BUILD='+json.dumps(c8)+';export const RICH_CITY_OPS_UI_BUILD=null;export const RICH_CITY_CATALOGUE_STOCK_BUILD=null;export const RICH_CITY_PACKET_UI_BUILD=null;export const RICH_CITY_AFTERCARE_UI_BUILD='+json.dumps(approval8)+';export const RICH_CITY_REFUND_UI_BUILD=null;export const RICH_CITY_COLLECTION_UI_BUILD=null;'
 # Canonical PACK component lacks an approved rich-shell route in V8. A
 # review-only mounting document uses the actual component and both exact
 # signed-view bridges. It does not modify production mounting or API args.
 pack_document='''<!doctype html><meta charset=utf-8><main id="pack"></main><script type="module">
 import {createRichShellBinding as v3} from "./rich-shell-binding-v3.mjs";
 import {createRichShellBinding as v8} from "./rich-shell-binding-v8.mjs";
 import {mountCityCommercialOperations} from "./city-commercial-operations.js";
 const root=document.querySelector("#pack"), clear=()=>root.replaceChildren(), a=await v3({config:CFG3,origin:location.origin,onClearPrivate:clear}), b=await v8({config:CFG8,origin:location.origin,onClearPrivate:clear});
 const x=await a.bind(),y=await b.bind(); if(x.actor!==SELLER||y.actor!==SELLER)throw Error("wrong fixture seller");
 const rpc=(n,args)=>{if(n==="list_my_city_commercial_operations_work"&&args.p_operation==="ACCEPT")return x.config.callRpc(n,args);if(n==="pack_city_commercial_pickup"){if(args.p_evidence_sha256!==REVIEWED)throw Error("wrong independently reviewed fixture evidence");const {p_evidence_sha256,...typed}=args;return y.config.callRpc(n,typed)}return y.config.callRpc(n,args)};
 mountCityCommercialOperations(root,"seller","orders",{...y.config,serverCheckoutOnly:false,callRpc:rpc});
 </script>'''.replace('CFG3',json.dumps(cfg)).replace('CFG8',json.dumps(c8)).replace('SELLER',json.dumps(str(seller))).replace('REVIEWED',json.dumps(pack_evidence))
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.environ.get('GS_TEST_CHROMIUM') or None,args=['--no-sandbox'])
  for width in (390,1440):
   admin();db.execute('SAVEPOINT browser_full_flow')
   request_log=[];state={'order':None};errors=[]
   def context(identity=None,session=None,aftercare_ui=False):
    ctx=browser.new_context(viewport={'width':width,'height':900},service_workers='block')
    if identity:ctx.add_cookies([{'name':'qa-synthetic','value':session,'url':origin}])
    page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
    def serve(r):
     req=r.request
     if not req.url.startswith(origin+'/'):return r.abort()
     pathname=req.url.removeprefix(origin).split('?',1)[0]
     def reply(v,status=200):return r.fulfill(status=status,headers={'content-type':'application/json','cache-control':'no-store'},body=json.dumps(v,default=str))
     if pathname.startswith('/api/'):
      h=req.all_headers();assert 'authorization' not in h
      if pathname=='/api/gramsetu/auth/session':
       if identity is None:return reply({'code':'CONTROLLED_TEST_ACCOUNT_REQUIRED'},401)
       assert h.get('cookie')=='qa-synthetic='+session
       return reply({'userId':str(identity),'expiresAtMs':int(time.time()*1000)+60000})
      name=pathname.split('/')[-1];args=req.post_data_json;request_log.append((str(identity),name))
      if name=='list_city_commercial_pickup_offers':
       assert pathname.startswith('/api/gramsetu/rpc/guest/') and 'cookie' not in h and 'x-gramsetu-expected-actor' not in h
       return reply({'value':guest(args)})
      if pathname.startswith('/api/gramsetu/aftercare/private/'):
       assert identity is not None and h.get('cookie')=='qa-synthetic='+session and h.get('x-gramsetu-expected-actor')==str(identity) and name in aftercare
       if name=='list_my_city_commercial_operations_work':
        op=args['p_operation'];assert (identity,op) in [(seller,'PACK'),(counter,'HANDOVER')]
        lane=g['AS'] if op=='PACK' else g['AC']
       elif name=='pack_city_commercial_pickup':
        assert identity==seller and set(args)=={'p_order_id','p_request_id','p_confirmed'} and args['p_order_id']==str(state['order']) and args['p_confirmed'] is True;lane=g['AS']
       elif name=='handover_city_commercial_pickup':
        assert identity==counter and args['p_order_id']==str(state['order']) and args['p_confirmed'] is True;lane=g['AC']
       else:
        assert identity in (buyer,other);lane=g['AB']
       stage=dict(name=name,dbLane=lane,args=args,reviewEvidence=pack_evidence if name=='pack_city_commercial_pickup' else None)
       return reply({'value':typed_aftercare(identity,stage,session)})
      assert identity is not None and pathname.startswith('/api/gramsetu/rpc/private/') and h.get('cookie')=='qa-synthetic='+session and h.get('x-gramsetu-expected-actor')==str(identity) and name in private
      if name=='list_my_city_commercial_pickup_slots':
       assert set(args)=={'p_scope'}
       return reply({'value':slot_read(identity,session,args['p_scope'])})
      if name=='list_my_city_commercial_operations_work':return reply({'value':seller_queue(identity,args,state['order'])})
      if name in ['read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup']:
       assert identity==buyer and args['p_scope']==str(scope) and args['p_slot']==str(slot) and args['p_quantity']==1
      if name=='accept_city_commercial_pickup_order':assert identity==seller and args['p_order_id']==str(state['order']) and args['p_confirmed'] is True
      if name=='list_my_city_commercial_orders':assert identity in [buyer,other] and args=={'p_limit':20}
      lane='gs_live_seller_rpc' if name=='accept_city_commercial_pickup_order' else 'gs_live_customer_rpc'
      result=actor_rpc(identity,lane,name,args,session_sha=session)
      if name=='submit_my_city_commercial_pickup':state['order']=UUID(str(result))
      return reply({'value':result})
     if pathname=='/gramsetu/marketplace/commercial-artifacts/'+terms_sha+'.txt':
      assert identity==buyer and req.method=='GET'
      return r.fulfill(content_type='text/plain;charset=utf-8',body=terms)
     rel=pathname.removeprefix('/gramsetu/marketplace/')
     if pathname=='/gramsetu/marketplace/':rel='rich-city-index.html'
     if rel=='review-pack-fixture.html':
      assert identity==seller;return r.fulfill(content_type='text/html;charset=utf-8',body=pack_document)
     if rel=='rich-city-build.js':return r.fulfill(content_type='text/javascript',body=build8 if aftercare_ui else build)
     file=(web/rel).resolve()
     if not file.is_relative_to(web) or not file.is_file():return r.fulfill(status=404,body='')
     mime={'js':'text/javascript','mjs':'text/javascript','css':'text/css','json':'application/json','html':'text/html; charset=utf-8'}.get(file.suffix.removeprefix('.'),mimetypes.guess_type(file)[0] or 'application/octet-stream')
     return r.fulfill(content_type=mime,body=file.read_bytes())
    page.route('**/*',serve);return ctx,page
   def browse(page):
    page.goto(base+'#/commercial-city');panel=page.locator('[data-city-commercial-buyer]');panel.wait_for();panel.get_by_label('अपना पिन कोड').fill('४५६००१');panel.get_by_role('button',name='सामान खोजें').click();panel.locator('[data-offer]').first.wait_for();return panel
   try:
    ctx,page=context();panel=browse(page);assert panel.get_by_role('button',name='थैले में जोड़ें').count()==0;ctx.close()
    ctx,page=context(buyer,sid);panel=browse(page);panel.get_by_role('button',name='थैले में जोड़ें').click();panel.get_by_label('केंद्र पर लेने का समय').locator('option').wait_for(state='attached');panel.get_by_label('केंद्र पर लेने का समय').select_option(str(slot));panel.get_by_role('button',name='कुल दाम और शर्तें देखें').click();panel.get_by_text('आपका पूरा हिसाब',exact=True).wait_for();assert '30.00' in panel.inner_text() and terms in panel.inner_text();assert state['order'] is None
    panel.get_by_role('checkbox').check();panel.get_by_role('button',name='ऑर्डर भेजें').click();panel.get_by_text('विक्रेता की मंज़ूरी बाकी',exact=False).wait_for();assert state['order'] is not None
    buyer_ctx,buyer_page=ctx,page
    assert val('SELECT order_status FROM marketplace.orders WHERE id=%s',state['order'])=='ORDER_CREATED'
    ctx,page=context(seller,dig('fresh seller browser session'));page.goto(base+'#/workspace/seller/orders');queue=page.locator('[data-commercial-order]').first;queue.wait_for();queue.get_by_role('checkbox').check();queue.get_by_role('button',name='ऑर्डर स्वीकार करें').click();page.get_by_text('काम सर्वर पर दर्ज हुआ।',exact=False).wait_for();ctx.close()
    assert val('SELECT order_status FROM marketplace.orders WHERE id=%s',state['order'])=='SELLER_ACCEPTED'
    ctx,page=context(buyer,dig('fresh buyer browser readback session'));page.goto(base+'#/workspace/customer/orders');page.get_by_text('विक्रेता ने स्वीकार किया',exact=False).wait_for();assert page.locator('[data-commercial-order="'+str(state['order'])+'"]').count()==1;ctx.close()
    # Actual native TEST worker, explicit simulated private provider evidence.
    # Canonical rich shell currently paymentEnabled=false: do not pretend UI
    # payment or external provider approval. This is a faithful local callback.
    order=state['order'];mock_pay.clear();mock_pay.update(order=order,buyer=buyer,providerOrder='order_QA'+uuid4().hex[:12],providerPayment='pay_QA'+uuid4().hex[:12],signature=dig('simulated TEST receipt only'))
    result=payment_stage(buyer,'session',{'orderId':order},sid);assert result['state']=='OPEN' and result['testOnly'] is True
    result=payment_stage(buyer,'checkout',{'orderId':order,'providerOrderId':mock_pay['providerOrder'],'providerPaymentId':mock_pay['providerPayment'],'signature':mock_pay['signature']},sid);assert result['state']=='CAPTURED' and result['testOnly'] is True
    status=payment_stage(buyer,'status',{'orderId':order},sid);assert status['testOnly'] is True and status['status']['status']=='CAPTURED'
    pid=mock_pay['pid'];assert val('SELECT amount_minor FROM marketplace.commercial_capture_journal WHERE payment_id=%s',pid)==3000
    # Staff evidence from independent reviewed fixture, not caller grant.
    for member,operation in [(g['seller_member'],'PACK'),(g['counter_member'],'HANDOVER')]:
     db.execute("INSERT INTO marketplace.city_commercial_pickup_staff_authorizations(pickup_approval_id,organisation_member_id,operation,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",g['approval'],member,operation,dig(operation))
    ctx,page=context(seller,dig('fresh seller pack session'));page.goto(base+'review-pack-fixture.html');card=page.locator('[data-commercial-operation=PACK] [data-commercial-order="'+str(order)+'"]');card.wait_for();card.locator('[name=evidence]').fill(pack_evidence);card.get_by_role('checkbox').check();card.get_by_role('button',name='पैकिंग दर्ज करें').click();page.get_by_text('काम सर्वर पर दर्ज हुआ।',exact=False).wait_for();ctx.close()
    assert val('SELECT order_status FROM marketplace.orders WHERE id=%s',order)=='PACKED'
    # Show proof in original buyer's still-current UI, no guessed/reissued code.
    buyer_page.get_by_role('button',name='स्थिति फिर जाँचें').click();buyer_page.get_by_role('button',name='केंद्र पर देने का एकबारगी प्रमाण दिखाएँ').click();raw_proof=buyer_page.locator('[data-commercial-proof]').inner_text();assert len(raw_proof)==64
    ctx,page=context(counter,dig('fresh counter handover session'),aftercare_ui=True);page.goto(base+'#/workspace/franchise/pickup-proof');card=page.locator('[data-commercial-operation=HANDOVER] [data-commercial-order="'+str(order)+'"]');card.wait_for();card.locator('[name=proof]').fill(raw_proof);raw_proof=None;card.get_by_role('checkbox').check();card.get_by_role('button',name='सामान सौंपना दर्ज करें').click();page.get_by_text('काम सर्वर पर दर्ज हुआ।',exact=False).wait_for();ctx.close();buyer_ctx.close()
    assert val('SELECT order_status FROM marketplace.orders WHERE id=%s',order)=='DELIVERED'
    ctx,page=context(buyer,dig('fresh receipt owner session'),aftercare_ui=True);page.goto(base+'#/workspace/customer/receipts');page.get_by_role('button',name='पावती खोलें').click();receipt=page.locator('[data-rich-city-panel] pre');receipt.wait_for();r1=receipt.inner_text();assert 'कृत्रिम टेस्ट भुगतान पावती' in r1 and '30.00' in r1 and 'टैक्स इनवॉइस नहीं' in r1;page.reload();page.get_by_role('button',name='पावती खोलें').click();receipt.wait_for();assert r1==receipt.inner_text();ctx.close()
    ctx,page=context(other,dig('fresh outsider receipt session'),aftercare_ui=True);page.goto(base+'#/workspace/customer/receipts');page.get_by_text('अभी कोई सत्यापित प्राप्त भुगतान नहीं है।').wait_for();assert not page.get_by_role('button',name='पावती खोलें').count();ctx.close()
    ctx,page=context(other,dig('other buyer browser session'));page.goto(base+'#/workspace/customer/orders');page.get_by_text('अभी कोई ऑर्डर नहीं मिला।').wait_for();assert not page.locator('[data-commercial-order]').count();ctx.close()
    after=snapshot();assert after[:2]==(before[0]-1,before[1]-1) and after[2:6]==tuple(x+1 for x in before[2:6]) and after[6]==before[6] and after[7:]==tuple(x+1 for x in before[7:]),(before,after)
    assert set(name for _,name in request_log)>=set(private+aftercare) and not errors,errors
    print(f'PASS actual canonical rich checkout/delivery {width}: signed slot/quote/order, seller acceptance, simulated TEST callback capture ₹30, canonical packing same order, independent counter UI handover using buyer-visible proof, fresh receipt reload and outsider denial; exact one order/payment/capture/reservation/pack/handover/receipt, rollback pending',file=sys.stderr,flush=True)
   finally:
    mock_pay.clear();admin();db.execute('ROLLBACK TO SAVEPOINT browser_full_flow');db.execute('RELEASE SAVEPOINT browser_full_flow');admin();assert snapshot()==before
  browser.close()
# Execute original exact fully signed fixture; add only new lane + callback in memory.
source=review_dir/'increment-0231/native_service.py';orig=source.read_bytes();assert sha(orig)=='dcb4200a9196ce1684522415f9ab508e4b0973d326ae70584d915f43e4cc24d4'
s=orig.decode()
old="'source_sha':'7b8e179e8fdbce47b08e1633dc6b1db4e3424154'";assert s.count(old)==1;s=s.replace(old,"'source_sha':'cb23e980a573659502d0cf682c0fcf4a2587d3f2'")
marker=" time.sleep(1.1);now=int(time.time());until=now+1800\n"
assert s.count(marker)==1;s=s.replace(marker," lane_actor['gs_test_commercial_slot_reader']=[buyer]\n all_keys['gs_test_commercial_slot_reader']=bytes.fromhex('77'*32)\n"+marker)
marker2="  quote=yield corestage(customer,c,'read_my_city_commercial_pickup_quote',{'p_scope':scope,'p_slot':slot,'p_quantity':1})\n"
assert s.count(marker2)==1;s=s.replace(marker2,"  hook(globals(),db,profile,profile_id,profile_sha,auth_keys,customer,seller,other,ids['franchise_user'],scope,slot,lot)\n"+marker2)
namespace={'__file__':str(source),'__name__':'__main__','hook':hook}
exec(compile(s,str(source),'exec'),namespace)
