"""Independent exact current mixed native TEST scope, canonical quote/reserve. No payment."""
from pathlib import Path
from hashlib import sha256
from uuid import uuid4,UUID
from secrets import token_bytes
from hmac import new as hmac_new
from copy import deepcopy
import types,sys,time,json,subprocess,select,atexit,importlib.util
P=Path(__file__).resolve().parent
for path in [P.parent/'increment-0219',P.parent/'increment-0215-0217',P.parent/'increment-0213-0214',P.parent]:sys.path.append(str(path))
from review_bridge import DB
from review_local_errors import DBError,Jsonb
SOURCE='77813e1d35cb6e5778e09ac3d8d9ad3f3db41d6d'; ARCHIVE='6ced5b2a80d0218f4acd178ebc5949be728751160d4608f672840cebc6b3fedf'; MANIFEST='bcf1dc33bc532455bf284603085c06bc9a1927534c5665d4aefa271a1c163ec2'
def pinned(p,h):
 b=p.read_bytes();assert sha256(b).hexdigest()==h,p.name;return b.decode()
def digest(v):return sha256(v.encode()).hexdigest()
def exercise_atomic(db,f,contract,hq):
 def run(s,*a):return db.execute(s,a)
 def one(s,*a):return run(s,*a).fetchone()[0]
 def trusted():run('SET SESSION AUTHORIZATION postgres');run('RESET ROLE')
 def actor(u):trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(u));run('SET LOCAL ROLE authenticated')
 def jhash(v):return digest(one('SELECT gramsetu_actor_private.canonical_arg(%s::jsonb)',Jsonb(v)))
 buyer,other,rv,ops,pick_scope,home_scope,home_slot,addr=(f[k] for k in ['buyer','other','verifier','ops','pickup_scope','scope','slot','addr'])
 trusted();pickup_slot=one("SELECT slot.id FROM marketplace.assisted_pickup_slots slot JOIN marketplace.partner_pickup_site_approvals a ON a.pickup_location_id=slot.pickup_location_id JOIN marketplace.city_commercial_offer_scopes x ON x.pickup_approval_id=a.id WHERE x.id=%s AND slot.slot_status='OPEN' AND marketplace.pickup_public_remaining(slot)>0 ORDER BY slot.id LIMIT 1",pick_scope);assert pickup_slot
 actor(buyer);pq=one('SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)',pick_scope,pickup_slot);hq=one('SELECT marketplace.read_my_city_commercial_home_quote(%s,%s,%s,1)',home_scope,home_slot,addr);assert pq['total_minor']==3000 and hq['total_minor']==3200
 trusted();pr=one("SELECT jsonb_build_object('sellerId',l.organisation_id,'skuId',l.product_sku_id,'merchantScopeId',ms.id,'merchantAccountId',ma.id,'providerAccountId',ma.provider_account_id,'lotId',lot.id) FROM marketplace.city_commercial_offer_scopes o JOIN marketplace.seller_listings l ON l.id=o.listing_id JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=o.merchant_scope_id JOIN marketplace.commercial_merchant_accounts ma ON ma.id=ms.merchant_account_id JOIN marketplace.partner_pickup_site_approvals a ON a.id=o.pickup_approval_id JOIN marketplace.inventory_lots lot ON lot.organisation_id=l.organisation_id AND lot.product_sku_id=l.product_sku_id AND lot.inventory_location_id=a.pickup_location_id AND lot.lot_status='AVAILABLE' AND lot.quantity_available>=1 WHERE o.id=%s",pick_scope)
 hr=one("SELECT jsonb_build_object('sellerId',l.organisation_id,'skuId',l.product_sku_id,'merchantScopeId',ms.id,'merchantAccountId',ma.id,'providerAccountId',ma.provider_account_id,'lotId',h.inventory_lot_id) FROM marketplace.city_commercial_home_quote_scopes h JOIN marketplace.city_commercial_offer_scopes o ON o.id=h.source_offer_scope_id JOIN marketplace.seller_listings l ON l.id=o.listing_id JOIN marketplace.city_commercial_home_contracts c ON c.id=%s AND c.home_scope_id=h.id JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=c.merchant_scope_id JOIN marketplace.commercial_merchant_accounts ma ON ma.id=ms.merchant_account_id WHERE h.id=%s",contract,home_scope)
 lines=[dict(pr,journey='PICKUP',scopeId=str(pick_scope),slotId=str(pickup_slot),currency='INR',amountMinor=pq['total_minor'],feeMinor=pq['pickup_fee_minor'],quantity=1,termsSha256=pq['terms_sha256'],quoteSha256=jhash(pq)),dict(hr,journey='HOME',scopeId=str(home_scope),slotId=str(home_slot),currency='INR',amountMinor=hq['total_minor'],feeMinor=hq['delivery_fee_minor'],quantity=1,termsSha256=hq['home_terms_sha256'],quoteSha256=jhash({k:v for k,v in hq.items() if k!='review_until'}))]
 assert lines[0]['merchantAccountId']!=lines[1]['merchantAccountId']
 # Actual existing 0225 parent independent authority plus new exact dual-signed
 # extension. No real credentials; generated ephemeral keys remain in test memory.
 for u in [buyer,other,rv,ops]:run('UPDATE neon_auth."user" SET email=%s,"emailVerified"=true WHERE id=%s','qa-'+str(u)+'@example.invalid',u)
 time.sleep(1.1);now=int(time.time());until=now+1800;auth_ids=[uuid4(),uuid4()];keys=[token_bytes(32),token_bytes(32)];core_key=token_bytes(32);parent_id=uuid4();db_name=one('SELECT current_database()');origin='https://gs-mixed-native.invalid';deployment='dpl_LOCALMIXED059632E';lane='gs_live_customer_rpc'
 for kid,key,u,l in zip(auth_ids,keys,[rv,ops],['VERIFIER','OPERATIONS_ADMIN']):run("INSERT INTO gramsetu_test_private.authority_keys VALUES(%s,%s,%s,decode(%s,'hex'),to_timestamp(%s),to_timestamp(%s))",kid,u,l,key.hex(),now,until+60)
 lane_pin={'key_id':'localmixedcore','transport_review_sha256':digest('synthetic transport'), 'role_review_sha256':digest('synthetic role'),'allowlist_sha256':one('SELECT gramsetu_actor_private.effective_allowlist_sha(%s)',lane),'key_sha256':sha256(core_key).hexdigest(),'actors':[str(buyer),str(other)]}
 profile={'mode':'test','profile_id':str(parent_id),'project':'synthetic-local','branch':'br-localfixture','database':db_name,'hostname':'ep-local-native.c-5.ap-southeast-1.aws.neon.tech','origin':origin,'auth_issuer':'https://ep-local-native.neonauth.c-5.ap-southeast-1.aws.neon.tech','auth_audience':'https://ep-local-native.neonauth.c-5.ap-southeast-1.aws.neon.tech','auth_base':'https://ep-local-native.neonauth.c-5.ap-southeast-1.aws.neon.tech/'+db_name+'/auth','source_sha':SOURCE,'archive_sha256':ARCHIVE,'deployment_id':deployment,'backend_binding_sha256':digest('synthetic local backend'),'offer_scope_id':str(pick_scope),'pickup_slot_id':str(pickup_slot),'merchant_account_id':pr['merchantAccountId'],'provider_account_id':pr['providerAccountId'],'max_quantity':1,'valid_from':now,'valid_until':until,'lanes':{lane:lane_pin}}
 parent_sha=jhash(profile);msg='GS-TEST-PROFILE-v1|'+parent_sha+'|'+str(auth_ids[0])+'|'+str(auth_ids[1]);mac=[hmac_new(k,msg.encode(),'sha256').hexdigest() for k in keys];run('INSERT INTO gramsetu_test_private.profiles VALUES(%s,%s::jsonb,%s,%s,%s,%s,%s)',parent_id,Jsonb(profile),parent_sha,*auth_ids,*mac);run("INSERT INTO gramsetu_test_private.core_keys VALUES(%s,%s,decode(%s,'hex'))",parent_id,lane,core_key.hex());assert one('SELECT gramsetu_test_private.profile_current(%s)',lane)['profile_sha256']==parent_sha
 assert not one("SELECT rolcanlogin OR rolinherit OR rolbypassrls OR rolsuper FROM pg_roles WHERE rolname='gs_test_mixed_native'");assert not one("SELECT has_function_privilege('gs_test_mixed_native','marketplace.submit_my_city_commercial_pickup_batch(uuid,jsonb,boolean)','EXECUTE')");assert not one("SELECT has_function_privilege('gs_test_mixed_native','marketplace.submit_my_city_commercial_home_checkout(uuid,uuid,uuid,integer,jsonb,text,boolean)','EXECUTE')");assert not one("SELECT has_schema_privilege('authenticated','gs_mixed_native_runtime','USAGE')");assert not one("SELECT has_table_privilege('gs_test_mixed_native','gs_mixed_native_private.profiles','SELECT,INSERT,UPDATE,DELETE')")
 group=uuid4();session_raw=str(uuid4());session=digest(session_raw);acl=one("SELECT gramsetu_actor_private.effective_allowlist_sha('gs_test_mixed_native')");assert acl=='b8e7e0d193023fbeb2ff1fe1e456257b615173e898d9c3df99fd575309495e16',acl
 route_manifest={'version':'GS_MIXED_NATIVE_SCOPE_LOCAL_V3','mode':'test','sourceSha':SOURCE,'archiveSha256':ARCHIVE,'operations':['QUOTE','RESERVE','GROUP_STATUS','LINE_STATUS'],'presentation':'GS_MIXED_BAG_QUOTE_REVIEW_V1','mounted':False};route_sha=jhash(route_manifest);assert route_sha=='d7b4bdda79a9dd450e780d1f11964a58a76b7801782dcecc52cba5b466e2482a'
 def issue(op,actor_id=buyer,sid=session,ls=None,wrong=False,route=route_sha,expiry=None):
  trusted();pid=uuid4();key=token_bytes(32);s={'version':'GS_MIXED_NATIVE_EXTENSION_V1','mode':'test','parentSha':parent_sha,'sourceSha':SOURCE,'archiveSha256':ARCHIVE,'routeManifestSha256':route,'origin':origin,'deploymentId':deployment,'database':db_name,'actor':str(actor_id),'sessionSha256':sid,'operation':op,'groupRequest':str(group),'homeContract':str(contract),'homeAddress':str(addr),'lines':lines if ls is None else ls,'validUntil':expiry or int(time.time())+240,'aclSha':acl,'keySha':sha256(key).hexdigest()};scope_sha=jhash(s);msg='|'.join(map(str,['GS-MIXED-NATIVE-EXTENSION-v1',pid,parent_id,scope_sha,*auth_ids]));m=[hmac_new(k,msg.encode(),'sha256').hexdigest() for k in keys];run("INSERT INTO gs_mixed_native_private.profiles VALUES(%s,%s,%s::jsonb,decode(%s,'hex'),%s,%s)",pid,parent_id,Jsonb(s),key.hex(),m[0],('a'*64 if wrong else m[1]));return(pid,s,key,scope_sha)
 def call(p,args,deny=None,bad_actor=False,bad_session=False,bad_mac=False,nonce=None):
  trusted();pid,s,key,scope_sha=p;ah=jhash(args);nonce=nonce or uuid4();exp=int(time.time())+15
  try:
   with db.transaction(force_rollback=deny is not None):
    run('SET SESSION AUTHORIZATION gs_test_mixed_native');ch=one('SELECT gs_mixed_native_runtime.challenge(%s)',pid);assert ch['profileId']==str(pid) and ch['scopeSha']==scope_sha
    msg='|'.join(map(str,['GS-MIXED-NATIVE-CALL-v1',pid,parent_id,scope_sha,ch['xid'],ch['pid'],s['actor'],s['sessionSha256'],s['operation'],ah,nonce,exp]));m=hmac_new(key,msg.encode(),'sha256').hexdigest()
    ans=one('SELECT gs_mixed_native_runtime.execute(%s,%s,%s,%s,%s::jsonb,%s,%s,%s)',pid,uuid4() if bad_actor else UUID(s['actor']),'a'*64 if bad_session else s['sessionSha256'],s['operation'],Jsonb(args),nonce,exp,'a'*64 if bad_mac else m)
    if deny:raise AssertionError('unexpected mixed result')
    return ans
  except DBError as e:
   if deny is None:raise
   assert e.sqlstate==deny,(e.sqlstate,deny,str(e));return str(e)
  finally:trusted()
 def call_node(p,args,session_value=session_raw,*,fence=None,cap=None,action=None,allow_denied=False):
  trusted();pid,scope,key,scope_sha=p;assert digest(session_value)==scope['sessionSha256'];sqls=json.loads((P/'SQL.json').read_text());envelope={'profileId':str(pid),'parentId':str(parent_id),'scopeSha':scope_sha,'scope':scope};payload={'envelope':envelope,'key':key.hex(),'sessionRaw':session_value,'args':args};seq=[];claimed=None
  if fence is not None:payload.update(fence=fence,cap=cap,action=action)
  with db.transaction():
   run('SET SESSION AUTHORIZATION gs_test_mixed_native');worker=subprocess.Popen(['node',str(P/('native-worker.mjs' if fence else 'native-worker-original.mjs'))],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,bufsize=1)
   try:
    worker.stdin.write(json.dumps(payload)+'\n');worker.stdin.flush()
    while True:
     if not select.select([worker.stdout],[],[],20)[0]:raise AssertionError('typed node worker timeout')
     line=worker.stdout.readline();assert line,'typed node worker exited';m=json.loads(line)
     if m['kind']=='result':
      assert m['status']==200 or allow_denied,m['body'];answer=m['body'];break
     if m['kind']=='verify':
      c=one('SELECT gs_mixed_native_runtime.challenge(%s)',pid);assert c['scopeSha']==scope_sha and c['profileId']==str(pid);worker.stdin.write('{"ok":true}\n');worker.stdin.flush();continue
     if m['kind']=='claim':
      assert claimed is None;claimed=UUID(m['nonce']);worker.stdin.write('{"ok":true}\n');worker.stdin.flush();continue
     assert m['kind']=='query' and m['name'] in sqls and m['sql']==sqls[m['name']];name=m['name'];seq.append(name);a=m['args'];out={'rows':[]}
     if name=='ROLE':assert not a;out={'rows':[{'value':one(m['sql'])}]}
     elif name=='SET':assert not a;[run(q.strip()) for q in m['sql'].split(';')]
     elif name=='CHALLENGE':assert a==[str(pid)];out={'rows':[{'value':one('SELECT gs_mixed_native_runtime.challenge(%s)',pid)}]}
     elif name=='EXECUTE':assert len(a)==8 and a[:4]==[str(pid),scope['actor'],scope['sessionSha256'],scope['operation']];assert not fence or scope['operation']!='RESERVE' or claimed==UUID(a[5]);out={'rows':[{'value':one('SELECT gs_mixed_native_runtime.execute(%s,%s,%s,%s,%s::jsonb,%s,%s,%s)',UUID(a[0]),UUID(a[1]),a[2],a[3],Jsonb(json.loads(a[4])),UUID(a[5]),a[6],a[7])}]}
     else:assert name in ('BEGIN','COMMIT') and not a # exact nested fixture tx, not actual PG commit
     worker.stdin.write(json.dumps({'ok':True,'result':out},default=str)+'\n');worker.stdin.flush()
    if action=='authorize' or allow_denied:assert seq==[],seq
    else:assert seq==['BEGIN','ROLE','SET','CHALLENGE','EXECUTE','COMMIT'],seq
    if fence and scope['operation']=='RESERVE' and not allow_denied:assert claimed is not None
    worker.stdin.close();assert worker.wait(timeout=5)==0
   finally:
    if worker.poll() is None:worker.kill();worker.wait()
  trusted();return answer
 def projected(q):return dict(q,lines=[{k:v for k,v in l.items() if k not in ('merchantScopeId','merchantAccountId','lotId')} for l in q['lines']])
 def snap():
  trusted();tables=('marketplace.orders','marketplace.order_lines','marketplace.order_events','marketplace.stock_reservations','marketplace.inventory_lots','marketplace.assisted_pickup_slots','marketplace.assisted_pickup_slot_holds','marketplace.assisted_pickup_plans','marketplace.fulfilment_slot_capacity','marketplace.fulfilment_slot_holds','marketplace.payments','marketplace.payment_events','marketplace.city_commercial_checkout_orders','marketplace.city_commercial_pickup_batches','marketplace.city_commercial_pickup_batch_orders','marketplace.city_commercial_home_checkout_orders','marketplace.partner_assignments','marketplace.inventory_movements','marketplace.audit_events','marketplace.commercial_payment_intents','marketplace.commercial_capture_journal','marketplace.refunds','gs_mixed_native_private.groups','gs_mixed_native_private.quotes');return {t:one("SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY to_jsonb(x)::text),'[]'::jsonb) FROM "+t+' x') for t in tables}
 args={'groupRequest':str(group)};before=snap();p=issue('QUOTE');call(p,args,bad_actor=True,deny='42501');call(p,args,bad_session=True,deny='42501');call(p,args,bad_mac=True,deny='42501');call(issue('QUOTE',wrong=True),args,deny='42501');call(issue('QUOTE',route=digest('wrong route')),args,deny='42501');call(issue('QUOTE',expiry=int(time.time())-1),args,deny='42501');wrong=deepcopy(lines);wrong[1]['merchantAccountId']=wrong[0]['merchantAccountId'];call(issue('QUOTE',ls=wrong),args,deny='55000');assert snap()==before
 spec=importlib.util.spec_from_file_location('rich_mixed_browser_v3',P/'rich-v3-browser.py');bm=importlib.util.module_from_spec(spec);spec.loader.exec_module(bm);browser=bm.RichMixedBrowser(source=SOURCE,archive=ARCHIVE,route_sha=route_sha,origin=origin,actor=buyer,session_raw=session_raw,group=group,lines=lines,issue=lambda op,sid:p if op=='QUOTE' and sid==session else issue(op,sid=sid),call_node=call_node,db_name=db_name,deployment=deployment);atexit.register(browser.close)
 q=browser.open_quote();assert q['quote']['version']=='GS_MIXED_BAG_QUOTE_REVIEW_V1' and q['quote']['totalMinor']==6200 and q['quote']['lines'][0]['destination'] and q['quote']['lines'][1]['destination']=='456001';assert q['status']=='REVIEW_ONLY' and len(q['lines'])==2 and q['lines'][0]['amountMinor']==3000 and q['lines'][1]['amountMinor']==3200 and 'providerAccountId' not in q['lines'][0];quoted=snap();assert {k:v for k,v in quoted.items() if k!='gs_mixed_native_private.quotes'}=={k:v for k,v in before.items() if k!='gs_mixed_native_private.quotes'};assert one('SELECT count(*) FROM gs_mixed_native_private.quotes')==1;before=quoted;call(p,args,deny='42501');assert projected(call(issue('QUOTE'),args))==q;short=call(issue('QUOTE',expiry=int(time.time())+90),args);assert short['quoteDigest']==q['quoteDigest'] and short['expiresAtMs']<=int(time.time()+90)*1000
 assert call(issue('GROUP_STATUS'),args)=={'status':'NO_MATCH','groupRequest':str(group),'retryAllowed':False}
 # User-generated opaque proof digests per line supplied to V2 exact contract;
 # fixture uses separately generated random bytes, no raw code stored or returned.
 reserve=dict(args,requestId=str(uuid4()),quoteDigest=q['quoteDigest'],pickupConfirmed=True,homeConfirmed=True,pickupProofSha256=sha256(token_bytes(32)).hexdigest(),homeProofSha256=sha256(token_bytes(32)).hexdigest())
 bad=deepcopy(reserve);bad['requestId']=None;call(issue('RESERVE'),bad,deny='42501');bad['requestId']='not-a-uuid';call(issue('RESERVE'),bad,deny='42501');bad=deepcopy(reserve);bad.pop('homeProofSha256');call(issue('RESERVE'),bad,deny='42501');bad=deepcopy(reserve);bad['homeConfirmed']=False;call(issue('RESERVE'),bad,deny='42501');bad=deepcopy(reserve);bad['homeProofSha256']=bad['pickupProofSha256'];call(issue('RESERVE'),bad,deny='42501');assert snap()==before
 with db.transaction(force_rollback=True):
  run("CREATE FUNCTION gs_mixed_native_private.fixture_second_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NOT EXISTS(SELECT 1 FROM marketplace.city_commercial_pickup_batches pb JOIN marketplace.city_commercial_pickup_batch_orders x ON x.batch_id=pb.id JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=x.order_id JOIN marketplace.stock_reservations r ON r.id=c.stock_reservation_id JOIN marketplace.assisted_pickup_plans pp ON pp.stock_reservation_id=r.id WHERE pb.customer_profile_id=NEW.customer_profile_id AND r.released_at IS NULL AND r.consumed_at IS NULL AND pp.proof_sha256='"+reserve['pickupProofSha256']+"') OR NOT EXISTS(SELECT 1 FROM marketplace.stock_reservations r JOIN marketplace.fulfilment_slot_holds h ON h.stock_reservation_id=r.id WHERE r.id=NEW.stock_reservation_id AND r.released_at IS NULL AND r.consumed_at IS NULL AND h.released_at IS NULL) THEN RAISE EXCEPTION 'first write missing' USING ERRCODE='P0002'; END IF; RAISE EXCEPTION 'second canonical write denied' USING ERRCODE='P0001'; END $$");run('CREATE TRIGGER mixed_native_fixture_failure BEFORE INSERT ON marketplace.city_commercial_home_checkout_orders FOR EACH ROW EXECUTE FUNCTION gs_mixed_native_private.fixture_second_fail()');assert 'second canonical write denied' in call(issue('RESERVE'),reserve,deny='P0001');assert snap()==before
 with db.transaction(force_rollback=True):
  receipt,reserve=browser.submit();browser.recovery();assert receipt=={'status':'GROUP_STATUS_REQUIRED','groupRequest':str(group),'requestId':reserve['requestId'],'retryAllowed':False};after=snap();assert len(after['marketplace.orders'])==len(before['marketplace.orders'])+2 and len(after['marketplace.stock_reservations'])==len(before['marketplace.stock_reservations'])+2 and len(after['marketplace.payments'])==0;assert call(issue('RESERVE'),reserve)==receipt;assert snap()==after
  bad=deepcopy(reserve);bad['requestId']=str(uuid4());call(issue('RESERVE'),bad,deny='22023');assert snap()==after
  status=call_node(issue('GROUP_STATUS',sid=digest('fresh signed session')),args,'fresh signed session');assert status['status']=='GROUP_STATUS_REVIEW_ONLY' and len(status['lines'])==2 and all(x['orderStatus']=='ORDER_CREATED' and x['newPaymentAllowed'] is False for x in status['lines']);po,ho=[x['orderId'] for x in status['lines']];ls=call_node(issue('LINE_STATUS'),dict(args,orderId=po));assert ls['line']==status['lines'][0];assert call(issue('LINE_STATUS'),dict(args,orderId=str(uuid4())))['status']=='NO_MATCH';call(issue('LINE_STATUS'),dict(args,orderId=None),deny='42501');call(issue('LINE_STATUS'),dict(args,orderId='not-a-uuid'),deny='42501')
  with db.transaction(force_rollback=True):
   run('UPDATE marketplace.orders SET grand_total=grand_total+1 WHERE id=%s',UUID(po));call(issue('GROUP_STATUS'),args,deny='55000')
  assert call(issue('GROUP_STATUS',actor_id=other,sid=digest('foreign')),args)['status']=='NO_MATCH';rev=issue('GROUP_STATUS');run('INSERT INTO gs_mixed_native_private.revocations VALUES(%s)',rev[0]);call(rev,args,deny='42501');assert snap()==after
  print('PASS actual rich Chromium mobile/desktop two separate confirmations, real lost reserve ACK/readback through V3 protected Fetch + Node exact role/ACL and canonical SQL, no external host/payment',flush=True)
  print('PASS independent 0225 parent + dual signed exact mixed extension; durable canonical quote, separate proof confirmations, atomic two writes + failure rollback, replay/foreign/session/revoke status; payment closed',flush=True)
 assert snap()==before
 browser.recovery(expect_match=False);assert snap()==before
 browser.close();atexit.unregister(browser.close);actor(buyer)
# Exact existing canonical fixture prefix, no downstream payment operations.
name='gramsetu_city_commercial_home_checkout_test';p=P.parent/'increment-0213-0214'/f'{name}.py'
s=pinned(p,'0f7538076adf6554b99b383bab911aa64ca49909462b2682578efcde53523a42')
marker="trusted();run('UPDATE marketplace.city_commercial_home_contracts SET checkout_enabled=true WHERE id=%s',contract)"
assert s.count(marker)==1;s=s[:s.index(marker)+len(marker)]+"\n    exercise_atomic(db,f,contract,q)\n"
m=types.ModuleType(name);m.__file__=str(p);m.__dict__.update(exercise_atomic=exercise_atomic);exec(compile(s,'exact-reviewed-home-contract-prefix-mixed-atomic','exec'),m.__dict__);sys.modules[name]=m
name='gramsetu_city_commercial_home_quote_test';p=P.parent/'increment-0213-0214'/f'{name}.py'
s=pinned(p,'c393d4e22c45ee159f81c349ef7f600988b49ce4c9e345bfcb29712fda421403')
marker="        exercise_city_commercial_home_checkout(db,dict(buyer=buyer,other=other,verifier=verifier,ops=ops,scope=scope,slot=slot,addr=addr_review,lot=f['lot']))"
assert s.count(marker)==1;s=s[:s.index(marker)]+marker.replace("lot=f['lot']","lot=f['lot'],pickup_scope=f['retail_offer']")+"\n"
m=types.ModuleType(name);m.__file__=str(p);exec(compile(s,'exact-reviewed-home-mixed-context','exec'),m.__dict__);sys.modules[name]=m
p=P.parent/'increment-0219/gramsetu_city_commercial_franchise_owned_retail_test.py'
s=pinned(p,'d7959dbafdd74514444c456541b5925aa1609f33de37f0b144c5173aa1f0f13f')
marker='        secrets_by_order={}'
assert s.count(marker)==1;s=s[:s.index(marker)]+"        print('PASS combined mixed order fixture nested rollback; original downstream unrelated payment fixture not executed')\n"
ns={};exec(compile(s,'exact-reviewed-franchise-mixed-atomic-prefix','exec'),ns)
db=DB()
try:
 ns['exercise_city_commercial_franchise_owned_retail'](db)
 for t in ('marketplace.orders','marketplace.stock_reservations','marketplace.payments','marketplace.fulfilment_slot_holds','gs_mixed_native_private.groups','gs_mixed_native_private.profiles','gs_mixed_native_private.calls','gs_mixed_native_private.quotes','gramsetu_test_private.profiles','gramsetu_test_private.authority_keys','gramsetu_test_private.core_keys'):
  assert db.execute('SELECT count(*) FROM '+t).fetchone()[0]==0,t
 print('PASS mixed atomic full disposable rollback')
finally:db.close()
