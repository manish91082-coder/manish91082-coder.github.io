"""Actual same-build current synthetic profile reissue and native browser host
bridge. The original 0231 fixture remains unchanged on disk; browser branch
is disposable, restores canonical order/stock/capacity and continues fixture."""
import os,sys,json,hashlib,pathlib,subprocess,threading,tempfile,importlib.util
from uuid import UUID,uuid4
P=pathlib.Path(__file__).resolve().parent
S=P.parent/'increment-0231/native_service.py'
b=S.read_bytes();assert hashlib.sha256(b).hexdigest()=='dcb4200a9196ce1684522415f9ab508e4b0973d326ae70584d915f43e4cc24d4'
SOURCE='7d4c54cdac6c33dd170757090ecf6e8be85d4a65'
ORIGIN='https://gs-current-review.invalid'
DEPLOYMENT='dpl_LOCALCURRENT7D4'
ARCHIVE='b80d4b2a4a22a5aec6403799a53ef3e59d2759e786c5606ca7259512d800dbbd'
sys.path.insert(0,str(S.parent))
s=b.decode()
for old,new,count in [('7b8e179e8fdbce47b08e1633dc6b1db4e3424154',SOURCE,1),('gs-native-review.invalid','gs-current-review.invalid',2),('dpl_LOCALV9',DEPLOYMENT,1),("offer_sha=digest('pickup offer and returns')","offer_sha=digest('काल्पनिक लिखित भाव; वास्तविक भुगतान नहीं।')",1)]:
 assert s.count(old)==count;s=s.replace(old,new)
assert os.environ.get('GS_LOCAL_ARCHIVE_SHA256')==ARCHIVE
needle="lane_actor={A:[buyer,applicant,outsider]";assert s.count(needle)==1
s=s.replace(needle,"lane_actor={'gs_test_pickup_slot_read':[buyer],'gs_test_pickup_accept_read':[applicant],A:[buyer,applicant,outsider]")
needle="all_keys={**ops_keys,**live_keys,";assert s.count(needle)==1
s=s.replace(needle,"pickup_read_keys={k:secrets.token_bytes(32) for k in ('gs_test_pickup_slot_read','gs_test_pickup_accept_read')}\n all_keys={**pickup_read_keys,**ops_keys,**live_keys,")
helper=r'''
def browser_current_branch(customer,seller,other,scope,slot,lot):
  admin();reset();reset_proof()
  before=tuple(val('SELECT count(*) FROM marketplace.'+t) for t in ['orders','payments','stock_reservations','city_commercial_seller_acceptances','commercial_capture_journal'])
  stock=val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot);capacity=val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',slot)
  db.execute('SAVEPOINT current_browser_branch')
  try:
   # Local dual reviewed session admissions, exact profile/offer/PIN/slot.
   for lane,actor in [('gs_test_pickup_slot_read',customer),('gs_test_pickup_accept_read',seller)]:
    db.execute("INSERT INTO gramsetu_pickup_read_private.keys VALUES(%s,%s,decode(%s,'hex'))",profile_id,lane,pickup_read_keys[lane].hex())
    sid=digest('current-'+str(actor));expiry=int(time.time())+600
    msg='|'.join(['GS-TEST-PICKUP-READ-ADMISSION-v1',profile_sha,lane,str(actor),sid,str(scope),'456001',str(slot),str(expiry)])
    db.execute('INSERT INTO gramsetu_pickup_read_private.admissions VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)',profile_id,lane,actor,sid,scope,'456001',slot,expiry,hmac.new(auth_keys[0],msg.encode(),'sha256').hexdigest(),hmac.new(auth_keys[1],msg.encode(),'sha256').hexdigest())
   # Guest independent exact review, existing 0224 role, no new grant.
   tech,guest_ops=uuid4(),uuid4();db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s),(%s)',tech,guest_ops);db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'SUPER_ADMIN'),(%s,'OPERATIONS_ADMIN')",tech,guest_ops)
   scopes=[{'pin':'456001','collection':x} for x in ['MP_ART_HANDLOOM','VILLAGE_ORIGIN','MP_LOCAL_FOOD','VILLAGE_COW_BASED','ALL']]
   scopeSha=digest('|'.join(sorted(x['pin']+':'+x['collection'] for x in scopes)))
   guestPin=dict(origin=ORIGIN,mode='test',sourceSha=SOURCE,database=profile['database'],branch=profile['branch'],project=profile['project'],reviewSha=digest('current synthetic scoped guest review'),role='gs_public_collection_rpc',bindingId=str(uuid4()),scopeSha=scopeSha,scopes=scopes,expiresAtMs=int(time.time()*1000)+600000)
   # Existing 0224 guest digest sorts only top-level object keys, nested scope
   # record order remains pin then collection, as supplied to actual guest route.
   guestSha=digest(json.dumps(dict(sorted(guestPin.items())),separators=(',',':')))
   db.execute("INSERT INTO gramsetu_public_collection_runtime.review_bindings(id,mode,database_name,project_id,branch_id,source_sha,binding_sha,scope_sha,review_sha,tech_reviewer_id,ops_approver_id,valid_until) VALUES(%s,'test',current_database(),%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp()+interval '15 minutes')",guestPin['bindingId'],guestPin['project'],guestPin['branch'],SOURCE,guestSha,scopeSha,guestPin['reviewSha'],tech,guest_ops)
   for x in scopes:db.execute("INSERT INTO gramsetu_public_collection_runtime.review_scopes(binding_id,pincode,collection) VALUES(%s,%s,%s)",guestPin['bindingId'],x['pin'],x['collection'])
   metadata=dict(profile=profile,profileSha=profile_sha,coreKeys={'customer':live_keys['gs_live_customer_rpc'].hex(),'seller':live_keys['gs_live_seller_rpc'].hex()},readKeys={'SLOTS':pickup_read_keys['gs_test_pickup_slot_read'].hex(),'ACCEPT':pickup_read_keys['gs_test_pickup_accept_read'].hex()},buyer=str(customer),seller=str(seller),other=str(other),offer=str(scope),slot=str(slot),guestPin=guestPin)
   got=run_current_browser(db,metadata,profile,profile_sha)
   order=UUID(got['order'])
   assert val("SELECT count(*) FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.orders o ON o.id=c.order_id JOIN marketplace.customer_profiles b ON b.id=c.customer_profile_id WHERE c.order_id=%s AND c.offer_scope_id=%s AND c.pickup_slot_id=%s AND b.user_id=%s AND o.order_status='SELLER_ACCEPTED'",order,scope,slot,customer)==1
   assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)==stock-1
   assert val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',slot)==capacity-1
   assert val('SELECT count(*) FROM marketplace.city_commercial_seller_acceptances WHERE order_id=%s',order)==1
   assert val('SELECT count(*) FROM marketplace.payments WHERE order_id=%s',order)==0
   print('PASS current browser actual canonical order, independently accepted seller, one stock and slot, no payment',file=sys.stderr,flush=True)
  finally:
   admin();db.execute('ROLLBACK TO SAVEPOINT current_browser_branch');db.execute('RELEASE SAVEPOINT current_browser_branch');admin();reset();reset_proof()
  assert tuple(val('SELECT count(*) FROM marketplace.'+t) for t in ['orders','payments','stock_reservations','city_commercial_seller_acceptances','commercial_capture_journal'])==before
  assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)==stock and val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',slot)==capacity
  print('PASS current browser branch rollback restores exact stock/order/ledger; original fixture continues',file=sys.stderr,flush=True)
'''
needle='def worker(role,query,*args):';assert s.count(needle)==1;s=s.replace(needle,helper+'\n'+needle)
needle="quote=yield corestage(customer,c,'read_my_city_commercial_pickup_quote'";assert s.count(needle)==1;s=s.replace(needle,"browser_current_branch(customer,seller,other,scope,slot,lot)\n  "+needle)
if os.environ.get('GS_CURRENT_SOURCE_ONLY')=='1':compile(s,'exact-current-0231-native-browser-branch','exec');print('PASS current fixture source syntax');raise SystemExit(0)
def run_current_browser(db,metadata,profile,profile_sha):
 from contextlib import redirect_stdout
 val=lambda q,*a:db.execute(q,a).fetchone()[0]
 contract=json.loads(subprocess.check_output(['node',str(P/'emit-native-contract.mjs')],text=True))
 roles,ra,acl,guestCheck,guest=contract['roles'],contract['roleAuditSQL'],contract['aclSQL'],contract['guestCheck'],contract['guest']
 colsRole=['db','login','active_role','elevated','memberships','db_owner','db_create','schema_create'];colsAcl=['raw','funcs'];colsGuest=['current_role','session_role','database','isolation','read_only','statement_timeout','lock_timeout']
 active=None;opened=False;committed=False;failed=False;settings={};errors=[];nativeCounts={k:0 for k in roles};audited=set()
 def admin():db.execute('SET SESSION AUTHORIZATION postgres');db.select_admin()
 def audit(lane):
  # Actual native role/ACL audit under declared NOLOGIN role; never synthetic rows.
  role=dict(zip(colsRole,db.execute(ra).fetchone()))
  assert role==dict(db=profile['database'],login=lane,active_role='none',elevated=False,memberships=0,db_owner=False,db_create=False,schema_create=0)
  ac=dict(zip(colsAcl,db.execute(acl).fetchone()));assert ac['raw']==0
  sigs=sorted(x.replace(', ',',') for x in ac['funcs'])
  if lane==guest:assert sigs==['gramsetu_public_collection_runtime.collection_page(uuid,text,text,text,text,text,text,text,integer)']
  else:assert hashlib.sha256(json.dumps(sigs,separators=(',',':')).encode()).hexdigest()==profile['lanes'][lane]['allowlist_sha256']
  audited.add(lane);print('PASS native role ACL '+lane,file=sys.stderr,flush=True)
 def start(lane):
  nonlocal active,opened,committed,failed,settings
  assert active is None and lane in roles;admin();assert val("SELECT coalesce(current_setting('gramsetu.live_proof',true),'')")=='';settings={k:val('SELECT current_setting(%s)',k) for k in ('search_path','statement_timeout','lock_timeout','idle_in_transaction_session_timeout')};db.execute('SAVEPOINT current_native_connection');db.execute('SET SESSION AUTHORIZATION '+lane)
  db.execute("SET LOCAL search_path = pg_catalog, pg_temp");db.execute("SET LOCAL statement_timeout = '4000ms'");db.execute("SET LOCAL lock_timeout = '1500ms'");db.execute("SET LOCAL idle_in_transaction_session_timeout = '5000ms'")
  assert val("SELECT current_setting('search_path')")=='pg_catalog, pg_temp'
  active=lane;opened=False;committed=False;failed=False;audit(lane)
 def dispose(lane):
  nonlocal active,opened,committed,failed
  assert lane==active
  if opened and not committed:db.execute('ROLLBACK TO SAVEPOINT current_native_request');db.execute('RELEASE SAVEPOINT current_native_request')
  if failed or not committed:db.execute('ROLLBACK TO SAVEPOINT current_native_connection')
  admin()
  db.execute('RELEASE SAVEPOINT current_native_connection');admin();[db.execute('SELECT set_config(%s,%s,true)',k,v) for k,v in settings.items()];active=None;opened=False;committed=False;failed=False
  # A real transaction COMMIT clears transaction-local signed proof GUCs.
  # Nested synthetic savepoint RELEASE does not; clear existing proof only.
  for key in ('actor','session_sha','route','resource_kind','resource','args_sha','expiry','proof'):db.execute("SELECT set_config(%s,'',true)",'gramsetu.live_'+key)
  assert val("SELECT coalesce(current_setting('gramsetu.live_proof',true),'')")==''
 with tempfile.TemporaryDirectory(prefix='gs-current-browser-tls-') as tls:
  k=pathlib.Path(tls)/'key.pem';cert=pathlib.Path(tls)/'cert.pem'
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=gs-current-review.invalid','-addext','subjectAltName=DNS:gs-current-review.invalid','-keyout',str(k),'-out',str(cert)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  env={**os.environ,'GS_LOCAL_TLS_KEY':str(k),'GS_LOCAL_TLS_CERT':str(cert)}
  proc=subprocess.Popen(['node',os.environ['GS_CURRENT_HOST_SCRIPT']],env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=sys.stderr,text=True)
  def send(v):proc.stdin.write(json.dumps(v,default=str)+'\n');proc.stdin.flush()
  try:
   bootstrap=json.loads(proc.stdout.readline());assert bootstrap['origin']==ORIGIN and bootstrap['proxy'].startswith('http://127.0.0.1:')
   send(metadata);ready=json.loads(proc.stdout.readline());assert ready['ready'] is True and len(ready['artifactManifestSha256'])==64 and ready['artifactManifestSha256']!=ARCHIVE;print('Current local artifact host reported prepared; browser verification next',file=sys.stderr,flush=True)
   def work():
    nonlocal active,opened,committed,failed
    try:
     for line in proc.stdout:
      m=json.loads(line);kind=m.get('kind');lane=m.get('lane');rows=[]
      try:
       assert lane in roles
       if kind=='connect':
        assert set(m)=={'kind','lane'} and lane!=guest;start(lane)
       elif kind=='dispose':
        assert set(m)=={'kind','lane'} and lane!=guest;dispose(lane)
       else:
        assert set(m)=={'kind','lane','sql','args'} and kind=='native';sql,args=m['sql'],m['args'];assert sql in roles[lane] and isinstance(args,list) and len(args)==roles[lane][sql]
        assert all(x is None or isinstance(x,(str,int,bool)) for x in args)
        if lane==guest and sql=='BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE':
         start(lane);db.execute('SAVEPOINT current_native_request');opened=True
        else:
         assert active==lane and not failed
         if sql=='BEGIN':
          assert not opened and not committed;db.execute('SAVEPOINT current_native_request');opened=True
         elif sql=='COMMIT':
          assert opened and not committed;db.execute('RELEASE SAVEPOINT current_native_request');committed=True
          if lane==guest:dispose(lane)
         elif sql=='ROLLBACK':
          assert lane==guest;dispose(lane)
         elif sql in (ra,acl):
          assert lane!=guest and not opened
          rows=[dict(zip(colsRole if sql==ra else colsAcl,db.execute(sql,args).fetchone()))]
         elif sql.startswith('SET LOCAL '):
          assert opened and not committed;db.execute(sql,args)
         elif sql==guestCheck:
          assert lane==guest and opened;rows=[dict(zip(colsGuest,db.execute(sql,args).fetchone()))]
         else:
          assert opened and not committed;rows=[{'value':db.execute(sql,args).fetchone()[0]}];nativeCounts[lane]+=1;print('PASS native '+lane+' '+sql.split('(')[0].split('.')[-1],file=sys.stderr,flush=True)
       send({'value':{'rows':rows}})
      except Exception as e:
       # Expected read/role denial never leaks SQL, claims, grant or proof.
       err=getattr(e,'sqlstate',None)
       if err not in ('42501','22023','P0002','55000','23505'):errors.append(type(e).__name__);err='42501'
       why=next((z for z in ('0205 bind closed','0205 proof expiry','0205 MAC denied','0205 route/args denied','0205 proof required','0225 TEST core actor scope denied') if z in str(e)),'fixed denial')
       print('Native controlled denial '+str(lane)+' '+str(kind)+' '+type(e).__name__+' '+str(err)+' '+why,file=sys.stderr,flush=True)
       failed=True
       if lane==guest and active==lane:
        try:dispose(lane)
        except Exception:errors.append('guest-dispose')
       send({'error':err})
    except Exception:errors.append('bridge-worker-failed')
    finally:
     if active is not None:
      try:dispose(active)
      except Exception:errors.append('final-dispose')
   t=threading.Thread(target=work,daemon=True);t.start()
   spec=importlib.util.spec_from_file_location('current_browser_driver',os.environ['GS_CURRENT_BROWSER_DRIVER']);driver=importlib.util.module_from_spec(spec);spec.loader.exec_module(driver)
   public={k:v for k,v in metadata.items() if k in ('buyer','seller','other','offer','slot')}
   with redirect_stdout(sys.stderr):got=driver.run_browser(ORIGIN,bootstrap['proxy'],public,ready)
   assert set(got)=={'order'} and UUID(got['order'])
   assert not errors,errors;assert audited==set(roles),audited;assert all(n>0 for n in nativeCounts.values()),nativeCounts
   print('PASS actual native SQL role and complete effective ACL audit for all five distinct lanes',file=sys.stderr,flush=True)
   return got
  finally:
   proc.terminate()
   try:proc.wait(timeout=5)
   except subprocess.TimeoutExpired:proc.kill();proc.wait()
   if 't' in locals():t.join(timeout=5)
   assert not ('t' in locals() and t.is_alive())
ns={'__file__':str(S),'__name__':'__main__','run_current_browser':run_current_browser,'SOURCE':SOURCE,'ORIGIN':ORIGIN,'DEPLOYMENT':DEPLOYMENT,'ARCHIVE':ARCHIVE}
exec(compile(s,'exact-current-0231-native-browser-branch','exec'),ns)
