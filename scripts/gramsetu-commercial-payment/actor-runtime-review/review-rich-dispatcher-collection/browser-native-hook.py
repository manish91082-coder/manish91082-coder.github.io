"""Local-loopback HTTPS browser -> actual combined signed dispatcher -> canonical native guest.
All synthetic; no external host account or provider. Existing outer fixture rollback retained."""
import os,sys,json,hashlib,pathlib,subprocess,time,threading,tempfile
from uuid import UUID,uuid4
from playwright.sync_api import sync_playwright
root=pathlib.Path(os.environ['GS_REVIEW_REPO']).resolve();review_dir=root/'scripts/gramsetu-commercial-payment/actor-runtime-review'
sys.path[:0]=[str(review_dir),str(review_dir/'increment-0213-0214')]
from review_bridge import DB
from review_local_errors import DBError
here=pathlib.Path(__file__).parent
def digest(v):return hashlib.sha256(v.encode()).hexdigest()
def browser_hook(db,buyer,stock_a,stock_b,scope_a,scope_b,initial,before_counts):
  val=lambda q,*a:db.execute(q,a).fetchone()[0]
  with tempfile.TemporaryDirectory(prefix='gs-loopback-tls-') as tls:
    key=pathlib.Path(tls)/'key.pem';cert=pathlib.Path(tls)/'cert.pem'
    subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout',str(key),'-out',str(cert)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    env={**os.environ,'GS_SOURCE_ROOT':str(root),'GS_TEXT_REVIEW_ROOT':str(here/'host-binder'),'GS_LOCAL_TLS_KEY':str(key),'GS_LOCAL_TLS_CERT':str(cert)}
    proc=subprocess.Popen(['node',str(here/'browser-host.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=sys.stderr,text=True,env=env)
    send=lambda x:(proc.stdin.write(json.dumps(x,default=str)+'\n'),proc.stdin.flush())
    try:
      origin=json.loads(proc.stdout.readline())['origin'];assert origin.startswith('https://127.0.0.1:')
      tech,ops=uuid4(),uuid4();db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s),(%s)',(tech,ops));db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'SUPER_ADMIN'),(%s,'OPERATIONS_ADMIN')",(tech,ops))
      scopes=[{'pin':'456001','collection':x} for x in ['MP_ART_HANDLOOM','VILLAGE_ORIGIN','MP_LOCAL_FOOD','VILLAGE_COW_BASED','ALL']]
      scope_sha=digest('|'.join(sorted(x['pin']+':'+x['collection'] for x in scopes)))
      pin=dict(origin=origin,mode='test',sourceSha='7d4c54cdac6c33dd170757090ecf6e8be85d4a65',database=val('SELECT current_database()'),branch='br-localfixture',project='local-fixture',reviewSha=digest('synthetic current reviewed collection scope'),role='gs_public_collection_rpc',bindingId=str(uuid4()),scopeSha=scope_sha,scopes=scopes,expiresAtMs=int(time.time()*1000)+600000)
      pin_sha=digest(json.dumps(dict(sorted(pin.items())),separators=(',',':')))
      db.execute("INSERT INTO gramsetu_public_collection_runtime.review_bindings(id,mode,database_name,project_id,branch_id,source_sha,binding_sha,scope_sha,review_sha,tech_reviewer_id,ops_approver_id,valid_until) VALUES(%s,'test',current_database(),%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp()+interval '15 minutes')",(UUID(pin['bindingId']),pin['project'],pin['branch'],pin['sourceSha'],pin_sha,scope_sha,pin['reviewSha'],tech,ops))
      for x in scopes:db.execute("INSERT INTO gramsetu_public_collection_runtime.review_scopes(binding_id,pincode,collection) VALUES(%s,%s,%s)",(UUID(pin['bindingId']),x['pin'],x['collection']))
      send({'pin':pin,'buyer':str(buyer)});ready=json.loads(proc.stdout.readline());assert ready['ready']
      failures=[];native=[];save='gs_combined_guest_local'
      CHECK="SELECT current_user AS current_role, session_user AS session_role, current_database() AS database, current_setting('transaction_isolation') AS isolation, current_setting('transaction_read_only') AS read_only, current_setting('statement_timeout') AS statement_timeout, current_setting('lock_timeout') AS lock_timeout"
      SQL='SELECT gramsetu_public_collection_runtime.collection_page($1::uuid,$2::text,$3::text,$4::text,$5::text,$6::text,$7::text,$8::text,$9::integer) AS value'
      cols=['current_role','session_role','database','isolation','read_only','statement_timeout','lock_timeout']
      def work():
        open_tx=False
        try:
          for line in proc.stdout:
            m=json.loads(line);assert m['kind']=='native';sql,args=m['sql'],m['args'];rows=[]
            try:
              if sql=='BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE':
                assert not open_tx;db.execute('SAVEPOINT '+save);db.execute('SET SESSION AUTHORIZATION gs_public_collection_rpc');open_tx=True
              elif sql in ("SET LOCAL statement_timeout = '1500ms'","SET LOCAL lock_timeout = '500ms'"):assert open_tx;db.execute(sql)
              elif sql==CHECK:assert open_tx;rows=[dict(zip(cols,db.execute(sql).fetchone()))]
              elif sql==SQL:assert open_tx;native.append(args);rows=[{'value':db.execute(sql,args).fetchone()[0]}]
              elif sql=='COMMIT':assert open_tx;db.execute('RESET SESSION AUTHORIZATION');db.execute('ROLLBACK TO SAVEPOINT '+save);db.execute('RELEASE SAVEPOINT '+save);open_tx=False
              else:raise AssertionError('unexpected SQL')
              send({'value':{'rows':rows}})
            except Exception as e:
              if open_tx:db.execute('RESET SESSION AUTHORIZATION');db.execute('ROLLBACK TO SAVEPOINT '+save);db.execute('RELEASE SAVEPOINT '+save);open_tx=False
              failures.append(str(e));send({'error':getattr(e,'sqlstate','XX000')})
        except Exception as e:failures.append(str(e))
      t=threading.Thread(target=work,daemon=True);t.start()
      with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ['GS_TEST_CHROMIUM'],args=['--no-sandbox'])
        for width in (390,1440):
          ctx=browser.new_context(viewport={'width':width,'height':900},service_workers='block',ignore_https_errors=True)
          page=ctx.new_page();errs=[];foreign=[];page.on('pageerror',lambda e:errs.append(str(e)));page.on('request',lambda q:foreign.append(q.url) if not q.url.startswith(origin+'/') else None)
          base=origin+'/gramsetu/marketplace/';page.goto(base+'#/')
          box=page.locator('[data-rich-city-availability]');box.wait_for();inp=box.locator('[name=pin]');go=lambda:box.get_by_role('button',name='उपलब्धता जाँचें').click()
          inp.fill('४५६००१');go();box.get_by_role('heading',name='QA Ujjain woven decorative bag').wait_for(timeout=15000);box.get_by_role('heading',name='QA Ujjain handloom table mat').wait_for()
          assert native[-1][2]=='456001';assert '25.00' in box.inner_text() and '15.00' in box.inner_text() and '5.00' in box.inner_text()
          n=len(native);inp.fill('456003');go();box.get_by_text('इस पिन और चयन के लिए कोई जाँचा उपलब्ध ऑफ़र नहीं मिला।').wait_for();assert len(native)==n
          session=page.evaluate("""async()=>{const r=await fetch('/api/gramsetu/auth/signin',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify({email:'synthetic@example.invalid',password:'SyntheticOnly'})});if(r.status!==200)throw Error('signin '+r.status);const s=await fetch('/api/gramsetu/auth/session',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:'{}'});return await s.json()}""")
          assert set(session)=={'userId','expiresAtMs'} and session['userId']==str(buyer)
          proof=page.evaluate("""async({actor,grants})=>{const {RICH_CITY_BUILD,RICH_CITY_OPS_UI_BUILD}=await import('./rich-city-build.js');const {createVillageCityBrowserBridge}=await import('./village-city-browser-bridge-v8.mjs');const {createOperationalArtifactLoader}=await import('./operational-artifact-loader.mjs');const b=await createVillageCityBrowserBridge({config:RICH_CITY_BUILD});const offer=await b.loadApprovedOfferTerms({scopeId:grants[3].id,revision:1,sha256:grants[3].sha256});const a=await createOperationalArtifactLoader({...RICH_CITY_OPS_UI_BUILD.artifactConfig,sourceSha:RICH_CITY_BUILD.sourceSha,origin:location.origin,mode:'test',expectedActor:actor,getSession:b.getSession});const text=await a.loadApprovedAgreementTerms({policyId:grants[0].id,termsVersion:grants[0].version,sha256:grants[0].sha256});return {offer,text}}""",{'actor':str(buyer),'grants':ready['grants']})
          assert proof['offer']==ready['inputs'][3][3] and proof['text']==ready['inputs'][0][3]
          assert not foreign,foreign;assert not errs,errs;assert before_counts()==initial;assert not failures,failures
          print(f'PASS actual loopback HTTPS canonical rich DOM {width}: native reviewed guest pack/price, outside PIN no SQL, cookie JWT typed signin/session, canonical approved Hindi GET/POST loaders, unchanged order/stock/ledger',flush=True);ctx.close()
        browser.close()
    finally:
      proc.terminate();proc.wait(timeout=5)
      if 't' in locals():t.join(timeout=5)
sourcefile=review_dir/'increment-0233/native_preview.py';orig=sourcefile.read_bytes();assert hashlib.sha256(orig).hexdigest()=='5b9813c8c47d83191f8e38072fc18c013ba127ff09381a6748ff5aea954b83c5'
marker="        assert review(action='APPLY',handle=bx['handle'],quote_hash=bx['quoteHash'])['selected']==bx\n";assert orig.decode().count(marker)==1
patched=orig.decode().replace(marker,marker+"        browser_hook(db,buyer,a['lot'],b['lot'],a['scope'],b['scope'],initial,before_counts)\n")
namespace={'browser_hook':browser_hook};exec(compile(patched,str(sourcefile),'exec'),namespace);db=DB()
try:
 namespace['exercise_preview'](db)
 assert db.execute('SELECT count(*) FROM gramsetu_test_private.profiles').fetchone()[0]==0
 assert db.execute('SELECT count(*) FROM marketplace.orders').fetchone()[0]==0
 assert db.execute('SELECT count(*) FROM gramsetu_public_collection_runtime.review_bindings').fetchone()[0]==0
finally:db.close()
