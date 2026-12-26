"""Actual rich shell guest availability → existing 0224 guest route → reviewed native SQL.
No buyer signed slot capability; do not mount checkout or fabricate it.
"""
import os,sys,json,hashlib,pathlib,subprocess,time,mimetypes
from uuid import UUID,uuid4
from playwright.sync_api import sync_playwright
root=pathlib.Path(os.environ['GS_REVIEW_REPO']).resolve()
review_dir=root/'scripts/gramsetu-commercial-payment/actor-runtime-review'
sys.path[:0]=[str(review_dir),str(review_dir/'increment-0213-0214')]
from review_bridge import DB
from review_local_errors import DBError
here=pathlib.Path(__file__).parent
web=root/'gramsetu/marketplace'
source_pins={'rich-city-shell.js':'9b11ac35ba60c5a15b78a312163cc33d057eedae5add6e6cc531b1b432bb153d','rich-city-index.html':'c36e9fe77a6d418f962da2f87e1bdaef96c4eb03ca632c98ab537553b93ce9ba','city-commercial-buyer.js':'ca76e03df8c4f76da47098cc20b34d5f4915faff0255ed2fd0f0dd222a2dbdec','city-commercial-collection-discovery.mjs':'46326af463fa45f8eee5f085d0a758eac5a877015f63d20aacbe6b7f3e387fb9','collection-page-client.mjs':'a810d78577764acebce307702cf678a4736050fb162675ca255f2427ab605e06','collection-page-contract.mjs':'e807641ab8f90210f4ed27ca399ece7caa0f741f600af40df8af83eaa8a512c8','route-inventory.mjs':'6222d3c66611364d1bb4894946538b35693f0b17abd6be1b06f008968c2a6bee'}
for f,h in source_pins.items():assert hashlib.sha256((web/f).read_bytes()).hexdigest()==h,(f,'source drift')
origin='https://protected.example.invalid'
base=origin+'/gramsetu/marketplace/'
api='/api/gramsetu/rpc/guest/list_city_commercial_pickup_collection_page'
def digest(v):return hashlib.sha256(v.encode()).hexdigest()
def browser_hook(db,buyer,stock_a,stock_b,scope_a,scope_b,initial,before_counts):
  val=lambda q,*a:db.execute(q,a).fetchone()[0]
  tech,ops=uuid4(),uuid4()
  db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s),(%s)',(tech,ops))
  db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'SUPER_ADMIN'),(%s,'OPERATIONS_ADMIN')",(tech,ops))
  scopes=[{'pin':'456001','collection':x} for x in ['MP_ART_HANDLOOM','VILLAGE_ORIGIN','MP_LOCAL_FOOD','VILLAGE_COW_BASED','ALL']]
  scope_sha=digest('|'.join(sorted(x['pin']+':'+x['collection'] for x in scopes)))
  pin=dict(origin=origin,mode='test',sourceSha='7b7e3e41eccaad82bcceac87d3cb53ce4856fb60',database=val('SELECT current_database()'),branch='br-local-synthetic',project='local-synthetic-project',reviewSha=digest('synthetic reviewed collection scope'),role='gs_public_collection_rpc',bindingId=str(uuid4()),scopeSha=scope_sha,scopes=scopes,expiresAtMs=int(time.time()*1000)+600000)
  pin_sha=digest(json.dumps(dict(sorted(pin.items())),separators=(',',':')))
  db.execute("INSERT INTO gramsetu_public_collection_runtime.review_bindings(id,mode,database_name,project_id,branch_id,source_sha,binding_sha,scope_sha,review_sha,tech_reviewer_id,ops_approver_id,valid_until) VALUES(%s,'test',current_database(),%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp()+interval '15 minutes')",(UUID(pin['bindingId']),pin['project'],pin['branch'],pin['sourceSha'],pin_sha,scope_sha,pin['reviewSha'],tech,ops))
  for x in scopes:db.execute("INSERT INTO gramsetu_public_collection_runtime.review_scopes(binding_id,pincode,collection) VALUES(%s,%s,%s)",(UUID(pin['bindingId']),x['pin'],x['collection']))
  approval=dict(version='GS_RICH_COLLECTION_UI_V1',mode='test',sourceSha=pin['sourceSha'],origin=origin,routeReviewSha256=pin['reviewSha'],uiReviewSha256=digest('local fixture UI approval'),route='list_city_commercial_pickup_collection_page')
  build='export const RICH_CITY_BUILD=null; export const RICH_CITY_OPS_UI_BUILD=null;export const RICH_CITY_CATALOGUE_STOCK_BUILD=null;export const RICH_CITY_PACKET_UI_BUILD=null;export const RICH_CITY_AFTERCARE_UI_BUILD=null;export const RICH_CITY_REFUND_UI_BUILD=null;export const RICH_CITY_COLLECTION_UI_BUILD='+json.dumps(approval)+';'
  wrapper='SELECT gramsetu_public_collection_runtime.collection_page(%s,%s,%s,%s,%s,%s,%s,%s,%s)'
  with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('GS_TEST_CHROMIUM') or None,args=['--no-sandbox'])
    for width in (390,1440):
      ctx=browser.new_context(viewport={'width':width,'height':900},service_workers='block')
      ctx.add_cookies([{'name':'qa-synthetic','value':'private-fixture','url':origin}])
      page=ctx.new_page();calls=[];native=[];errors=[]
      page.on('pageerror',lambda e:errors.append(str(e)))
      def serve(r):
        req=r.request
        if not req.url.startswith(origin+'/'):return r.abort()
        pathname=req.url.removeprefix(origin).split('?',1)[0]
        if pathname.startswith('/api/'):
          assert pathname==api,pathname
          h=req.all_headers();assert 'cookie' not in h and 'authorization' not in h and 'x-gramsetu-expected-actor' not in h
          calls.append(req.post_data_json)
          proc=subprocess.Popen(['node',str(here/'guest-stdio.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,env={k:v for k,v in os.environ.items() if k in {'PATH','GS_REVIEW_REPO'}})
          try:
            def send(x):proc.stdin.write(json.dumps(x)+'\n');proc.stdin.flush()
            def take():return json.loads(proc.stdout.readline())
            send(dict(pin=pin,pinSha=pin_sha,url=req.url,method=req.method,headers=h,body=req.post_data))
            response=take()
            if 'sql' in response:
              assert response['sql']=='SELECT gramsetu_public_collection_runtime.collection_page($1::uuid,$2::text,$3::text,$4::text,$5::text,$6::text,$7::text,$8::text,$9::integer) AS value'
              native.append(response['args'])
              try:
                with db.transaction(force_rollback=True):
                  db.execute('SET SESSION AUTHORIZATION gs_public_collection_rpc')
                  result=val(wrapper,*response['args'])
                send({'rows':[{'value':result}]})
              except DBError as e:send({'code':e.sqlstate})
              finally:db.execute('RESET SESSION AUTHORIZATION');db.execute('SET SESSION AUTHORIZATION postgres');db.execute('RESET ROLE')
              response=take()
            proc.stdin.close();assert proc.wait(timeout=10)==0
            return r.fulfill(status=response['status'],headers=response['headers'],body=response['body'])
          finally:
            if proc.poll() is None:proc.kill();proc.wait()
        rel=pathname.removeprefix('/gramsetu/marketplace/')
        if pathname== '/gramsetu/marketplace/':rel='rich-city-index.html'
        if rel=='rich-city-build.js':return r.fulfill(content_type='text/javascript',body=build)
        file=(web/rel).resolve()
        if not file.is_relative_to(web) or not file.is_file():return r.fulfill(status=404,body='')
        mime={'js':'text/javascript','mjs':'text/javascript','css':'text/css','json':'application/json','html':'text/html; charset=utf-8'}.get(file.suffix.removeprefix('.'),mimetypes.guess_type(file)[0] or 'application/octet-stream')
        return r.fulfill(content_type=mime,body=file.read_bytes())
      page.route('**/*',serve);page.goto(base+'#/')
      box=page.locator('[data-rich-city-availability]');box.wait_for();inp=box.locator('[name=pin]');go=lambda:box.get_by_role('button',name='उपलब्धता जाँचें').click()
      assert calls==[];inp.fill('४५६००१');go();box.get_by_role('heading',name='QA Ujjain woven decorative bag').wait_for();box.get_by_role('heading',name='QA Ujjain handloom table mat').wait_for()
      assert native[-1][2]=='456001'
      assert box.get_by_role('button',name='थैले में जोड़ें').count()==0
      assert box.get_by_role('link',name='सुरक्षित खरीद कार्यक्षेत्र',exact=False).count()==0
      assert '25.00' in box.inner_text() and '15.00' in box.inner_text() and '5.00' in box.inner_text()
      n=len(native);inp.fill('456003');go();box.get_by_text('इस पिन और चयन के लिए कोई जाँचा उपलब्ध ऑफ़र नहीं मिला।').wait_for();assert len(native)==n
      with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s",(stock_b,))
        inp.fill('456001');go();box.get_by_role('heading',name='QA Ujjain woven decorative bag').wait_for();assert box.get_by_role('heading',name='QA Ujjain handloom table mat').count()==0
      with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.city_commercial_offer_scopes SET sales_enabled=false WHERE id=%s",(scope_a,))
        go();box.get_by_role('heading',name='QA Ujjain handloom table mat').wait_for();assert box.get_by_role('heading',name='QA Ujjain woven decorative bag').count()==0
      with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.origin_claims SET claim_status='REJECTED' WHERE id=(SELECT l.origin_claim_id FROM marketplace.city_commercial_offer_scopes s JOIN marketplace.seller_listings l ON l.id=s.listing_id WHERE s.id=%s)",(scope_b,))
        go();box.get_by_role('heading',name='QA Ujjain woven decorative bag').wait_for();assert box.get_by_role('heading',name='QA Ujjain handloom table mat').count()==0
      page.goto(base+'#/workspace/customer/cart');page.get_by_role('heading',name='यह सुविधा अभी उपलब्ध नहीं है').wait_for();assert not page.locator('[data-city-commercial-buyer]').count()
      assert before_counts()==initial;assert not errors,errors
      print(f'PASS rich canonical home actual 0224 route/native at {width}: two pack prices + pickup fee, outside PIN empty before native, recall, disabled offer and rejected origin denied, checkout stayed closed, no stock/order/payment writes',flush=True)
      ctx.close()
    browser.close()
sourcefile=review_dir/'increment-0233/native_preview.py'
orig=sourcefile.read_bytes();assert hashlib.sha256(orig).hexdigest()=='5b9813c8c47d83191f8e38072fc18c013ba127ff09381a6748ff5aea954b83c5'
marker="        assert review(action='APPLY',handle=bx['handle'],quote_hash=bx['quoteHash'])['selected']==bx\n"
assert orig.decode().count(marker)==1
patched=orig.decode().replace(marker,marker+"        browser_hook(db,buyer,a['lot'],b['lot'],a['scope'],b['scope'],initial,before_counts)\n")
namespace={'browser_hook':browser_hook};exec(compile(patched,str(sourcefile),'exec'),namespace)
db=DB()
try:
 namespace['exercise_preview'](db)
 assert db.execute('SELECT count(*) FROM gramsetu_test_private.profiles').fetchone()[0]==0
 assert db.execute('SELECT count(*) FROM marketplace.orders').fetchone()[0]==0
 assert db.execute('SELECT count(*) FROM gramsetu_public_collection_runtime.review_bindings').fetchone()[0]==0
finally:db.close()
