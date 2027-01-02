import hashlib,json,pathlib
from playwright.sync_api import sync_playwright
base="https://gramsetu-test.invalid"
root=pathlib.Path(__file__).parent
source=(root/'rich-offer-preview.mjs').read_text()
acl=source.split("const ACL='")[1].split("'")[0]
actor='12345678-1234-4234-8234-123456789abc'
routes={"list":"/api/gramsetu/test/customer/offer-preview/list","review":"/api/gramsetu/test/customer/offer-preview/review"}
approval=dict(sourceSha='ebf31cd8e1eb22d272d25de3efe7d2916f8fab08',origin=base,routeManifestSha256='a'*64,hostReviewSha256='b'*64,allowlistSha256=acl,routes=routes)
pin=hashlib.sha256(json.dumps(approval,sort_keys=True,separators=(',',':')).encode()).hexdigest()
component=dict(productName='उज्जैन का परीक्षण उत्पाद',quantity=1,unitMinor=5000,taxMinor=500,pickupMinor=100,totalMinor=5600,currency='INR')
offer=dict(handle='1'*64,quoteHash='2'*64,kind='OFFER',category='FESTIVAL',title='त्योहार जाँच',components=[component],baseMinor=5600,discountMinor=500,gramsetuMinor=300,sellerMinor=200,previewMinor=5100,currency='INR',checkoutAllowed=False,state='PREVIEW_ONLY')
box=dict(offer,handle='3'*64,quoteHash='4'*64,kind='BOX',category='BUDGET',title='कम बजट बॉक्स',components=[component,dict(component,productName='दूसरा परीक्षण उत्पाद')],baseMinor=11200,discountMinor=0,gramsetuMinor=0,sellerMinor=0,previewMinor=11200)
payload=dict(testOnly=True,base=component,offers=[offer,box],selected=None,checkoutAllowed=False)
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=__import__('os').environ.get('GS_TEST_CHROMIUM') or None,args=['--no-sandbox'])
 for width in (390,1440):
  page=browser.new_page(viewport={'width':width,'height':900}); calls=[]; mode={'x':'good'} 
  def route(r):
   path=r.request.url.removeprefix(base)
   if path=='/':r.fulfill(status=200,content_type='text/html',body='<meta charset=utf-8><meta name=viewport content="width=device-width"><main id="root"></main>')
   elif path=='/rich-offer-preview.mjs':r.fulfill(status=200,content_type='application/javascript',body=source)
   elif path in routes.values():
    req=r.request; body=req.post_data_json; calls.append((path,body)); assert req.method=='POST'; assert req.headers.get('x-gramsetu-expected-actor')==actor; assert not req.headers.get('authorization')
    out=dict(payload)
    if path==routes['review']:out['selected']=next(x for x in payload['offers'] if x['handle']==body['handle'])
    if mode['x']=='bad':out['checkoutAllowed']=True
    if mode['x']=='leak':out['privateInfo']='LEAK'
    r.fulfill(status=200,headers={'content-type':'application/json','cache-control':'no-store'},body=json.dumps(out,ensure_ascii=False))
   else:r.abort()
  page.route(base+'/**',route);page.goto(base)
  cfg=dict(testOnly=True,actor=actor,generation='synthetic-session',approval=approval,approvalSha256=pin)
  def mount(conf):
   page.evaluate('''async conf=>{window.m?.dispose();const m=await import('/rich-offer-preview.mjs');window.current=true;window.session={userId:conf.actor,generation:conf.generation,role:'BUYER'};window.m=m.mountOfferPreview(document.querySelector('#root'),{...conf,getSession:()=>window.session,isCurrent:()=>window.current});}''',conf)
  mount(dict(cfg,approvalSha256='0'*64));page.wait_for_timeout(100);assert not page.get_by_role('button').count()
  mount(cfg);page.get_by_role('button',name='पात्र ऑफ़र जाँचें').wait_for();assert not calls
  page.get_by_role('button',name='पात्र ऑफ़र जाँचें').click();page.get_by_text('त्योहार जाँच — त्योहार').wait_for();assert calls==[(routes['list'],{})];assert not page.get_by_text(offer['handle'],exact=False).count()
  page.locator('select').select_option('LOCAL');assert not page.get_by_text('कम बजट बॉक्स — कम बजट').count()
  page.locator('select').select_option('BUDGET');assert page.get_by_text('कम बजट बॉक्स — कम बजट').count()
  card=page.locator('article').filter(has_text='त्योहार जाँच')
  assert card.get_by_role('button').is_disabled();card.get_by_role('checkbox').check();card.get_by_role('button').click();page.get_by_text('पात्रता फिर जाँची गई (केवल परीक्षण)').wait_for();assert calls[-1]==(routes['review'],dict(handle=offer['handle'],quoteHash=offer['quoteHash'],confirmed=True))
  mode['x']='bad';page.get_by_role('button',name='पात्र ऑफ़र जाँचें').click();page.get_by_text('ऑफ़र जाँच अभी उपलब्ध नहीं है।',exact=False).wait_for();assert not page.locator('article').count()
  mode['x']='leak';mount(cfg);page.get_by_role('button',name='पात्र ऑफ़र जाँचें').click();page.get_by_text('ऑफ़र जाँच अभी उपलब्ध नहीं है।',exact=False).wait_for();assert 'LEAK' not in page.locator('body').inner_text()
  mode['x']='good';mount(cfg);page.get_by_role('button',name='पात्र ऑफ़र जाँचें').wait_for();before=len(calls);page.evaluate("window.session.generation='changed'");page.get_by_role('button',name='पात्र ऑफ़र जाँचें').click();page.get_by_text('ऑफ़र जाँच अभी उपलब्ध नहीं है।',exact=False).wait_for();assert len(calls)==before
  mount(cfg);page.get_by_role('button',name='पात्र ऑफ़र जाँचें').click();page.get_by_text('त्योहार जाँच — त्योहार').wait_for();page.evaluate("location.hash='#other'");page.get_by_text('ऑफ़र जाँच अभी उपलब्ध नहीं है।',exact=False).wait_for();assert not page.locator('article').count()
  print(f'{width}px: PASS closed/pin, explicit list, local filter, explicit review, malformed and extra data denial, stale session, nav disposal; controlled mock only')
  page.close()
 browser.close()
