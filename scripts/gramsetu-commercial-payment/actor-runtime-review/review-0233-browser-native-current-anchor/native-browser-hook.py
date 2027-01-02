"""Local-only actual browser -> exact server handler -> exact native SQL challenge/review.
Loads exact source fixture with a single hook inserted in memory, never writes it.
"""
import os,sys,json,hashlib,pathlib,subprocess
from uuid import UUID
from playwright.sync_api import sync_playwright
root=pathlib.Path(os.environ['GS_REVIEW_REPO']).resolve()
review_dir=root/'scripts/gramsetu-commercial-payment/actor-runtime-review'
sys.path[:0]=[str(review_dir),str(review_dir/'increment-0213-0214')]
from review_bridge import DB
from review_local_errors import DBError
here=pathlib.Path(__file__).parent
origin='https://protected.example.invalid'
component=review_dir/'review-0233-consumer/rich-offer-preview.mjs'
source=component.read_bytes()
assert hashlib.sha256(source).hexdigest()=='394760a306a80d6f2d18d2e9e4c5bf2755dba3d3634b293cdc89483657bde22f'
acl=source.decode().split("const ACL='")[1].split("'")[0]
routes={'list':'/api/gramsetu/test/customer/offer-preview/list','review':'/api/gramsetu/test/customer/offer-preview/review'}
def browser_hook(db,review,buyer,other,stock_a,stock_b,box_id,initial,before_counts):
    # Session is server-owned synthetic fixture identity, NOT real hosted identity.
    actor=str(buyer)
    sid=hashlib.sha256(b'0233 synthetic session').hexdigest()
    approval=dict(sourceSha='ebf31cd8e1eb22d272d25de3efe7d2916f8fab08',origin=origin,routeManifestSha256=hashlib.sha256(b'local-fixture-routes').hexdigest(),hostReviewSha256=hashlib.sha256(b'local-fixture-review').hexdigest(),allowlistSha256=acl,routes=routes)
    pin=hashlib.sha256(json.dumps(approval,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    cfg=dict(testOnly=True,actor=actor,generation='native-fixture-session',approval=approval,approvalSha256=pin)
    with sync_playwright() as p:
      browser=p.chromium.launch(executable_path=os.environ.get('GS_TEST_CHROMIUM') or None,args=['--no-sandbox'])
      for width in (390,1440):
        page=browser.new_page(viewport={'width':width,'height':900}); calls=[]; native=[]; current={'actor':actor,'corrupt':False}; responses=[]
        page.context.add_cookies([{'name':'qa-synthetic','value':'local-fixture','url':origin}])
        def serve(r):
          req=r.request
          if not req.url.startswith(origin+'/'):return r.abort()
          path=req.url.removeprefix(origin)
          if path=='/': return r.fulfill(status=200,content_type='text/html',body='<meta charset=utf-8><meta name=viewport content="width=device-width"><main id="root"></main>')
          if path=='/rich-offer-preview.mjs': return r.fulfill(status=200,content_type='application/javascript',body=source)
          if path not in routes.values():return r.abort()
          calls.append((path,req.post_data_json))
          proc=subprocess.Popen(['node',str(here/'handler-stdio.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,env={k:v for k,v in os.environ.items() if k in {'PATH','GS_REVIEW_REPO'}})
          try:
            def send(x): proc.stdin.write(json.dumps(x)+'\n');proc.stdin.flush()
            def take(): return json.loads(proc.stdout.readline())
            h=req.all_headers()
            send(dict(url=req.url,method=req.method,headers=h,body=req.post_data,fixtureActor=current['actor']))
            response=take()
            if 'read' in response:
              scope=response['read'];native.append(scope['action'])
              assert scope['userId']==actor and scope['sessionSha256']==sid
              try:
                result=review(user=UUID(scope['userId']),session=scope['sessionSha256'],action=scope['action'],handle=scope.get('handle'),quote_hash=scope.get('quoteHash'))
                # Inject only a deliberately misbound projection AFTER the actual signed
                # native result. Never alter SQL, stored fixture, or the underlying row.
                if current['corrupt']:
                  assert scope['action']=='LIST'
                  offer=next(x for x in result['offers'] if x['kind']=='OFFER')
                  assert offer['components'][0]==result['base']
                  offer['components'][0]={**offer['components'][0], 'productName':'QA deliberately misbound anchor'}
                send({'result':{'authorized':True,'userId':scope['userId'],'sessionSha256':scope['sessionSha256'],'action':scope['action'],'result':result}})
              except DBError as e:
                assert e.sqlstate in ('42501','P0002'), e
                send({'denied':True})
              response=take()
            proc.stdin.close(); assert proc.wait(timeout=10)==0; responses.append(response['status'])
            return r.fulfill(status=response['status'],headers=response['headers'],body=response['body'])
          finally:
            if proc.poll() is None:proc.kill();proc.wait()
        page.route('**/*',serve);page.goto(origin)
        def mount():
          page.evaluate('''async conf=>{window.m?.dispose();const mod=await import('/rich-offer-preview.mjs');window.m=mod.mountOfferPreview(document.querySelector('#root'),{...conf,getSession:()=>({userId:conf.actor,generation:conf.generation,role:'BUYER'}),isCurrent:()=>true});}''',cfg)
        def list_cards():
          page.get_by_role('button',name='पात्र ऑफ़र जाँचें').click();page.get_by_text('QA reviewed local box — स्थानीय').wait_for()
        def box_card():return page.locator('article').filter(has_text='QA reviewed local box')
        def apply_box():
          card=box_card();assert card.get_by_role('button').is_disabled();card.get_by_role('checkbox').check();card.get_by_role('button').click()
        mount();page.get_by_role('button',name='पात्र ऑफ़र जाँचें').wait_for();assert calls==[]
        list_cards();assert native==['LIST'];assert page.locator('article').count()==3
        assert page.get_by_text('QA mixed review — सप्ताहांत').count()==1
        assert page.get_by_text('QA Ujjain woven decorative bag × 1',exact=False).count()>=1
        assert page.get_by_text('QA Ujjain handloom table mat × 1',exact=False).count()==1
        apply_box();page.get_by_text('पात्रता फिर जाँची गई (केवल परीक्षण)',exact=False).wait_for();assert native==['LIST','APPLY']
        assert before_counts()==initial
        with db.transaction(force_rollback=True):
          db.execute("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s",(stock_b,))
          apply_box();page.get_by_text('ऑफ़र जाँच अभी उपलब्ध नहीं है।',exact=False).wait_for();assert native[-1]=='APPLY';assert page.locator('article').count()==0
        mount();list_cards()
        with db.transaction(force_rollback=True):
          db.execute("INSERT INTO gramsetu_offer_preview_private.revocations(kind,item_id) VALUES('BOX',%s)",(box_id,))
          apply_box();page.get_by_text('ऑफ़र जाँच अभी उपलब्ध नहीं है।',exact=False).wait_for();assert native[-1]=='APPLY'
        mount();current['actor']=str(other);n=len(native);page.get_by_role('button',name='पात्र ऑफ़र जाँचें').click();page.get_by_text('ऑफ़र जाँच अभी उपलब्ध नहीं है।',exact=False).wait_for();assert len(native)==n
        current['actor']=actor; current['corrupt']=True; mount()
        n=len(native);page.get_by_role('button',name='पात्र ऑफ़र जाँचें').click()
        page.get_by_text('ऑफ़र जाँच अभी उपलब्ध नहीं है।',exact=False).wait_for()
        assert len(native)==n+1 and native[-1]=='LIST' and responses[-1]==403
        assert page.locator('article').count()==0 and page.get_by_text('QA deliberately misbound anchor').count()==0
        current['corrupt']=False; mount(); list_cards()
        assert responses[-1]==200
        assert before_counts()==initial
        print(f'PASS actual browser {width}: current corrected handler -> exact historical native signed SQL, three eligible options, explicit review, stock recalled and box revoked deny, wrong actor denied before native, post-native misbound anchor denied HTTP403, recovered exact list, unchanged stock/order/ledger',flush=True)
        page.close()
      browser.close()
sourcefile=review_dir/'increment-0233/native_preview.py'
orig=sourcefile.read_bytes()
# The historical origin pin is retained, not rewritten. Current portable source is pinned separately.
legacy=(review_dir/'increment-0233/FIXTURE_SOURCE_SHA256.json').read_bytes()
assert hashlib.sha256(legacy).hexdigest()=='5f56016b6fe3527c164cd34e1e79a76f23b0ebbf98f8647467783d76c4df5c2c'
assert json.loads(legacy)['native_preview.py']=='dc3cbfe8b89bcbacb7882413a40c2546e4ebbfee7b8b9041b1b72a4d0eb0429b'
print('NOTE historical origin pin differs from exact committed portable fixture; separately pinned below, no original manifest changed',flush=True)
assert hashlib.sha256(orig).hexdigest()=='5b9813c8c47d83191f8e38072fc18c013ba127ff09381a6748ff5aea954b83c5'
marker="        assert review(action='APPLY',handle=bx['handle'],quote_hash=bx['quoteHash'])['selected']==bx\n"
assert orig.decode().count(marker)==1
patched=orig.decode().replace(marker,marker+"        browser_hook(db,review,buyer,other,a['lot'],b['lot'],bid,initial,before_counts)\n")
namespace={'browser_hook':browser_hook}
exec(compile(patched,str(sourcefile),'exec'),namespace)
db=DB()
try:
 namespace['exercise_preview'](db)
 assert db.execute('SELECT count(*) FROM gramsetu_test_private.profiles').fetchone()[0]==0
 assert db.execute('SELECT count(*) FROM marketplace.orders').fetchone()[0]==0
finally:db.close()
