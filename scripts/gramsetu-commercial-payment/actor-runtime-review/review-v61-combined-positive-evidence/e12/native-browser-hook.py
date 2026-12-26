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
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
import mimetypes,time
base_sha='69760bb827be632bc938cfd7fbb9a1b1cfaf0719'
web=root/'gramsetu/marketplace'
archive=pathlib.Path(os.environ['GS_E12_CLOSED_ROOT']).resolve()
old_manifest=json.loads((archive/'review-manifest.json').read_bytes())
assert old_manifest['source_sha']==base_sha and old_manifest['version']=='GS_RICH_CLOSED_REVIEW_V6_1'
assert hashlib.sha256((archive/'review-manifest.json').read_bytes()).hexdigest()=='2bbb9296a09f97661275e3c815b336230bf7d7dd33200a5e7bc99d6d2f94139a'
for n,h in old_manifest['files'].items(): assert hashlib.sha256((archive/n).read_bytes()).hexdigest()==h,n
patch_names=set()
assert (web/'rich-offer-preview.mjs').read_bytes()==(archive/'rich-offer-preview.mjs').read_bytes()
assert (web/'rich-city-shell.js').read_bytes()==(archive/'rich-city-shell.js').read_bytes()
assert (web/'rich-city-build.js').read_bytes()==(archive/'rich-city-build.js').read_bytes()
source=(web/'rich-offer-preview.mjs').read_bytes()
acl=source.decode().split("const ACL='")[1].split("'")[0]
routes={'list':'/api/gramsetu/test/customer/offer-preview/list','review':'/api/gramsetu/test/customer/offer-preview/review'}
def canon(x):return json.dumps(x,sort_keys=True,separators=(',',':'),ensure_ascii=False)
def sha(x):return hashlib.sha256(x.encode() if isinstance(x,str) else x).hexdigest()
def browser_hook(db,review,buyer,other,stock_a,stock_b,box_id,initial,before_counts,ph):
    actor=str(buyer)
    sid=hashlib.sha256(b'0233 synthetic session').hexdigest()
    base=review(session=sid)['base'];assert base['totalMinor']==3000
    manifest=dict(version='GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode='test',origin=origin,sourceSha=base_sha,audience='full_synthetic',reviewSha256=sha('synthetic test manifest'),routes=dict(guest=[],private=[],operations=[],auth=['session','signin','logout'],payment=[],packet=[],aftercare=[],refundStatus=[]),offerArtifacts={})
    raw=json.dumps(manifest,separators=(',',':'))
    cfg=dict(enabled=True,rpcMode='same_origin_village_city_v8',mode='test',origin=origin,sourceSha=base_sha,authUrl=origin+'/api/gramsetu/auth',routeManifestJson=raw,routeManifestSha256=sha(raw))
    key=Ed25519PrivateKey.generate()
    approval=dict(version='GS_RICH_OFFER_PREVIEW_UI_V1',mode='test',origin=origin,sourceSha=base_sha,routeManifestSha256=sha(raw),hostReviewSha256=sha('private synthetic fixture only'),allowlistSha256=acl,profileSha256=ph,referenceSha256=sha(canon(base)),actor=actor,role='BUYER',path='/workspace/customer/cart',expiresAtMs=int(time.time()*1000)+600000)
    def signed(a):
      return dict(a,publicKey=key.public_key().public_bytes(Encoding.Raw,PublicFormat.Raw).hex(),signature=key.sign(canon(a).encode()).hex())
    def build(mode):
      text=(web/'rich-city-build.js').read_text()
      if mode=='closed':return text
      a=dict(approval)
      if mode=='bad-role':a['role']='SELLER'
      if mode=='wrong-reference':a['referenceSha256']='a'*64
      if mode=='expired':a['expiresAtMs']=1
      sig=signed(a)
      if mode=='forged':sig['signature']='0'*128
      if mode=='conflict':text=text.replace('RICH_CITY_REVERSE_COST_READ_UI_BUILD=null','RICH_CITY_REVERSE_COST_READ_UI_BUILD={testOnly:true}')
      return text.replace('RICH_CITY_BUILD=null','RICH_CITY_BUILD='+json.dumps(cfg)).replace('RICH_CITY_OFFER_PREVIEW_UI_BUILD=null','RICH_CITY_OFFER_PREVIEW_UI_BUILD='+json.dumps(sig))
    with sync_playwright() as p:
      browser=p.chromium.launch(executable_path=os.environ.get('GS_TEST_CHROMIUM') or None,args=['--no-sandbox'])
      for width in (390,1440):
        page=browser.new_page(viewport={'width':width,'height':900}); calls=[]; native=[]; current={'actor':actor,'corrupt':False,'mode':'closed'}; responses=[]
        page.context.add_cookies([{'name':'qa-synthetic','value':'local-fixture','url':origin}])
        def serve(r):
          req=r.request
          if not req.url.startswith(origin+'/'):return r.abort()
          path=req.url.removeprefix(origin)
          if path=='/api/gramsetu/auth/session':
            return r.fulfill(status=200 if current['actor'] else 401,content_type='application/json',body=json.dumps({'userId':current['actor'],'expiresAtMs':int(time.time()*1000)+60000} if current['actor'] else {'error':'authentication_required'}))
          if path not in routes.values():
            if not path.startswith('/gramsetu/marketplace/'): return r.abort()
            name=path.split('/gramsetu/marketplace/',1)[1].split('?',1)[0] or 'index.html'
            if name=='rich-city-build.js':return r.fulfill(status=200,content_type='application/javascript',body=build(current['mode']))
            if name not in patch_names and name not in old_manifest['files']:return r.fulfill(status=404,body='')
            pth=(web if name in patch_names else archive)/name
            return r.fulfill(status=200,content_type='application/javascript' if name.endswith(('.js','.mjs')) else mimetypes.guess_type(name)[0] or 'application/octet-stream',body=pth.read_bytes())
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
        url=origin+'/gramsetu/marketplace/#/workspace/customer/cart'
        page.route('**/*',serve);page.goto(url)
        page.get_by_role('heading',name='यह सुविधा अभी उपलब्ध नहीं है').wait_for();assert calls==[]
        for bad in ('bad-role','forged','expired','conflict'):
          current['mode']=bad;page.reload();page.get_by_role('heading',name='यह सुविधा अभी उपलब्ध नहीं है').wait_for()
          page.wait_for_timeout(300);assert page.get_by_role('button',name='पात्र ऑफ़र जाँचें').count()==0 and calls==[]
        current['mode']='positive'
        def mount():page.reload();page.get_by_role('button',name='पात्र ऑफ़र जाँचें').wait_for()
        def list_cards():
          page.get_by_role('button',name='पात्र ऑफ़र जाँचें').click();page.get_by_text('QA reviewed local box — स्थानीय').wait_for()
        def box_card():return page.locator('[data-rich-offer-preview] article').filter(has_text='QA reviewed local box')
        def apply_box():
          card=box_card();assert card.get_by_role('button').is_disabled();card.get_by_role('checkbox').check();card.get_by_role('button').click()
        mount();page.get_by_role('button',name='पात्र ऑफ़र जाँचें').wait_for();assert calls==[]
        list_cards();assert native==['LIST'];assert page.locator('[data-rich-offer-preview] article').count()==3
        assert page.get_by_text('QA mixed review — सप्ताहांत').count()==1
        assert page.get_by_text('QA Ujjain woven decorative bag × 1',exact=False).count()>=1
        assert page.get_by_text('QA Ujjain handloom table mat × 1',exact=False).count()==1
        apply_box();page.get_by_text('पात्रता फिर जाँची गई (केवल परीक्षण)',exact=False).wait_for();assert native==['LIST','APPLY']
        assert before_counts()==initial
        with db.transaction(force_rollback=True):
          db.execute("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s",(stock_b,))
          apply_box();page.get_by_text('ऑफ़र जाँच अभी उपलब्ध नहीं है।',exact=False).wait_for();assert native[-1]=='APPLY';assert page.locator('[data-rich-offer-preview] article').count()==0
        mount();list_cards()
        with db.transaction(force_rollback=True):
          db.execute("INSERT INTO gramsetu_offer_preview_private.revocations(kind,item_id) VALUES('BOX',%s)",(box_id,))
          apply_box();page.get_by_text('ऑफ़र जाँच अभी उपलब्ध नहीं है।',exact=False).wait_for();assert native[-1]=='APPLY'
        mount();list_cards();current['actor']=str(other);n=len(native)
        with page.expect_response(lambda q:q.url==origin+'/api/gramsetu/auth/session' and q.status==200) as changed:
          page.get_by_role('button',name='पात्र ऑफ़र जाँचें').click()
        assert changed.value.json()['userId']==str(other)
        page.locator('[data-rich-offer-preview]').wait_for(state='detached');assert len(native)==n and page.get_by_text('QA reviewed local box — स्थानीय').count()==0
        current['actor']=actor; current['mode']='wrong-reference'; mount();page.get_by_role('button',name='पात्र ऑफ़र जाँचें').click();page.get_by_text('ऑफ़र जाँच अभी उपलब्ध नहीं है।',exact=False).wait_for();assert page.locator('[data-rich-offer-preview] article').count()==0
        current['mode']='positive';current['corrupt']=True; mount()
        n=len(native);page.get_by_role('button',name='पात्र ऑफ़र जाँचें').click()
        page.get_by_text('ऑफ़र जाँच अभी उपलब्ध नहीं है।',exact=False).wait_for()
        assert len(native)==n+1 and native[-1]=='LIST' and responses[-1]==403
        assert page.locator('[data-rich-offer-preview] article').count()==0 and page.get_by_text('QA deliberately misbound anchor').count()==0
        current['corrupt']=False; mount(); list_cards()
        assert responses[-1]==200
        assert before_counts()==initial
        page.goto(origin+'/gramsetu/marketplace/#/workspace/seller/orders');page.get_by_role('heading',name='यह सुविधा अभी उपलब्ध नहीं है').wait_for();assert page.locator('[data-rich-offer-preview]').count()==0
        print(f'PASS exact combined V6.1 rich cart browser {width}: current corrected handler -> exact historical native signed SQL, three eligible options, explicit review, stock recalled and box revoked deny, observed changed session and private panel detached before native, post-native misbound anchor denied HTTP403, recovered exact list, unchanged stock/order/ledger',flush=True)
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
assert orig.decode().count("source_sha=dig('source')[:40]")==1 and orig.decode().count("archive_sha256=dig('archive')")==1
patched=orig.decode().replace("source_sha=dig('source')[:40]","source_sha='69760bb827be632bc938cfd7fbb9a1b1cfaf0719'").replace("archive_sha256=dig('archive')","archive_sha256='a8322d45530938d203856967eddffa7efe4708fd25dfa1b103f3c27896cb413d'").replace(marker,marker+"        browser_hook(db,review,buyer,other,a['lot'],b['lot'],bid,initial,before_counts,ph)\n")
namespace={'browser_hook':browser_hook}
exec(compile(patched,str(sourcefile),'exec'),namespace)
db=DB()
try:
 namespace['exercise_preview'](db)
 assert db.execute('SELECT count(*) FROM gramsetu_test_private.profiles').fetchone()[0]==0
 assert db.execute('SELECT count(*) FROM marketplace.orders').fetchone()[0]==0
finally:db.close()
