"""Actual same-build current synthetic profile reissue and native browser host
bridge. The original 0231 fixture remains unchanged on disk; browser branch
is disposable, restores canonical order/stock/capacity and continues fixture."""
import os,sys,json,hashlib,pathlib,subprocess,threading,tempfile,importlib.util,time,hmac,re
from datetime import datetime,timedelta,timezone
from uuid import UUID,uuid4
P=pathlib.Path(__file__).resolve().parent
S=P.parent/'increment-0231/native_service.py'
b=S.read_bytes();assert hashlib.sha256(b).hexdigest()=='dcb4200a9196ce1684522415f9ab508e4b0973d326ae70584d915f43e4cc24d4'
SOURCE='c27ff918b2b34c17dae3c031d73fb3840ea9b86b'
ORIGIN='https://gs-current-review.invalid'
DEPLOYMENT='dpl_LOCALQ90PHOTOC27'
ARCHIVE='be6ed17bbcf0639eee76f3484a4e42bce04c55d4d6a1c4155d97156b78127085'
sys.path.insert(0,str(S.parent));sys.path.insert(0,str(P))
s=b.decode()
s=s.replace('  except BaseException as e:\n   print(\'LOCAL_0231_DIAGNOSTIC\'','  except SystemExit:\n   raise\n  except BaseException as e:\n   print(\'LOCAL_0231_DIAGNOSTIC\'')
for old,new,count in [('7b8e179e8fdbce47b08e1633dc6b1db4e3424154',SOURCE,1),('gs-native-review.invalid','gs-current-review.invalid',2),('dpl_LOCALV9',DEPLOYMENT,1),("offer_sha=digest('pickup offer and returns')","offer_sha=digest('काल्पनिक लिखित भाव; वास्तविक भुगतान नहीं।')",1)]:
 assert s.count(old)==count;s=s.replace(old,new)
assert os.environ.get('GS_LOCAL_ARCHIVE_SHA256')==ARCHIVE
needle="lane_actor={A:[buyer,applicant,outsider]";assert s.count(needle)==1
insert=" for role in ('BUYER','PRODUCER','SELLER','FRANCHISE','DISTRIBUTOR','DELIVERY'):\n  u=uuid4();enrollment_apps[role]=u;db.execute('INSERT INTO neon_auth.\"user\"(id,\"emailVerified\",email) VALUES(%s,true,%s)',u,'qa-enroll-'+role.lower()+'@example.invalid')\n"
prefix=" lane_actor={A:[buyer,applicant,outsider]"
assert s.count(prefix)==1;s=s.replace(prefix," enrollment_apps={}\n"+insert+prefix)

s=s.replace(needle,"lane_actor={'gs_test_complaint_photo':[buyer,staff1,staff2,ids['other_user']],'gs_test_city_slot_replacement':[buyer,ids['other_user']],'gs_test_pickup_offer_read':[],'gs_test_pickup_slot_read':[buyer],'gs_test_pickup_accept_read':[applicant],A:[buyer,applicant,outsider,*enrollment_apps.values()]")
needle="all_keys={**ops_keys,**live_keys,";assert s.count(needle)==1
s=s.replace(needle,"pickup_read_keys={k:secrets.token_bytes(32) for k in ('gs_test_pickup_slot_read','gs_test_pickup_accept_read')}\n offer_key=secrets.token_bytes(32)\n slot_replace_key=secrets.token_bytes(32)\n photo_key=secrets.token_bytes(32)\n all_keys={'gs_test_complaint_photo':photo_key,'gs_test_city_slot_replacement':slot_replace_key,'gs_test_pickup_offer_read':offer_key,**pickup_read_keys,**ops_keys,**live_keys,")
needle="aftercare_manifest=json.loads((D.parent/'increment-0223/0223-route-manifest.json').read_text());contract.update(aftercare_manifest)"
assert s.count(needle)==1
s=s.replace(needle,needle+"\ncontract.update({'submit_city_commercial_delivery_enrollment':{'resource_kind':'enrollment_policy','resource_key':'p_policy_id'},'read_my_city_commercial_delivery_status':{'resource_kind':'self_list','resource_key':None},'approve_my_city_commercial_delivery_assignment':{'resource_kind':'assignment','resource_key':'p_assignment'}})")
helper=r'''
def browser_current_branch(customer,seller,other,scope,slot,lot):
  admin();reset();reset_proof()
  before=tuple(val('SELECT count(*) FROM marketplace.'+t) for t in ['orders','payments','stock_reservations','city_commercial_seller_acceptances','commercial_capture_journal','commercial_payment_intents','city_commercial_pickup_pack_evidence','assisted_pickup_handovers','city_commercial_customer_receipts','returns','return_receipts','refunds','commercial_refund_journal','support_tickets','city_commercial_support_cases','city_commercial_support_events','city_commercial_enrollment_policies','city_commercial_enrollments','city_commercial_actor_activations','city_commercial_membership_document_policies','city_commercial_membership_documents','city_commercial_identity_proofs','city_commercial_delivery_admissions','inventory_lots','inventory_movements'])
  stock=val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot);capacity=val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',slot)
  db.execute('SAVEPOINT current_browser_branch')
  try:
   print('Current paid fixture preparing read admissions',file=sys.stderr,flush=True)
   # Local dual reviewed session admissions, exact profile/offer/PIN/slot.
   for lane,actor in [('gs_test_pickup_slot_read',customer),('gs_test_pickup_accept_read',seller)]:
    db.execute("INSERT INTO gramsetu_pickup_read_private.keys VALUES(%s,%s,decode(%s,'hex'))",profile_id,lane,pickup_read_keys[lane].hex())
    sid=digest('current-'+str(actor));expiry=int(time.time())+600
    msg='|'.join(['GS-TEST-PICKUP-READ-ADMISSION-v1',profile_sha,lane,str(actor),sid,str(scope),'456001',str(slot),str(expiry)])
    db.execute('INSERT INTO gramsetu_pickup_read_private.admissions VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)',profile_id,lane,actor,sid,scope,'456001',slot,expiry,hmac.new(auth_keys[0],msg.encode(),'sha256').hexdigest(),hmac.new(auth_keys[1],msg.encode(),'sha256').hexdigest())
   db.execute("INSERT INTO gramsetu_pickup_offer_private.keys VALUES(%s,decode(%s,'hex'))",profile_id,offer_key.hex())
   expiry=int(time.time())+600;msg='|'.join(['GS-TEST-PICKUP-OFFER-ADMISSION-v1',profile_sha,'gs_test_pickup_offer_read',str(scope),'456001','12',str(expiry)])
   mac=[hmac.new(k,msg.encode(),'sha256').hexdigest() for k in auth_keys]
   db.execute('INSERT INTO gramsetu_pickup_offer_private.admissions VALUES(%s,%s,%s,%s,%s,%s)',profile_id,scope,'456001',expiry,*mac)
   print('Current paid fixture preparing guest',file=sys.stderr,flush=True)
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
   print('Current paid fixture preparing staff authorization',file=sys.stderr,flush=True)
   # Independent synthetic staff site authorization, same exact approval.
   for member,operation in [(seller_member,'PACK'),(counter_member,'HANDOVER')]:
    print('Current paid fixture authorizing '+operation,file=sys.stderr,flush=True)
    db.execute("INSERT INTO marketplace.city_commercial_pickup_staff_authorizations(pickup_approval_id,organisation_member_id,operation,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",approval,member,operation,digest('current synthetic '+operation))
   for member,operation in [(seller_member,'REVIEW'),(counter_member,'RECEIVE')]:
    print('Current paid fixture authorizing '+operation,file=sys.stderr,flush=True)
    db.execute("INSERT INTO marketplace.city_commercial_return_staff_authorizations(pickup_approval_id,organisation_member_id,operation,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",approval,member,operation,digest('current synthetic '+operation))
   print('Current paid fixture preparing payment pin',file=sys.stderr,flush=True)
   preflight='gs_payment_buyer_preflight';pr=profile['lanes'][preflight]
   paymentPin=dict(project=profile['project'],branch=profile['branch'],database=profile['database'],deploymentId=profile['deployment_id'],sourceSha=profile['source_sha'],hostname='gs-current-review.invalid',backendBindingSha256=profile['backend_binding_sha256'],releaseId=None,testOfferScopeId=str(scope),mode='test',accountId=profile['provider_account_id'],merchantId=profile['merchant_account_id'],keyId=pr['key_id'],lane=preflight,transportReviewSha256=pr['transport_review_sha256'],roleReviewSha256=pr['role_review_sha256'],allowlistSha256=pr['allowlist_sha256'],testProfileSha256=profile_sha)
   paymentWorkerAcl=val("SELECT gramsetu_actor_private.effective_allowlist_sha('gramsetu_commercial_payment_runtime')")
   enrollment_policies={};enrollment_documents={}
   for role,u in enrollment_apps.items():
    terms='केवल काल्पनिक परीक्षण: ग्रामसेतु '+role+' की स्वीकृत शर्तें। वास्तविक बिक्री, माल या भुगतान सक्रिय नहीं।'
    privacy='केवल काल्पनिक परीक्षण: '+role+' निजता सूचना। निजी पहचान या बैंक विवरण न दें।'
    enrollment_policies[role]=dict(id=str(uuid4()),termsVersion='QA-ENROLLMENT-2',privacyVersion='GRAMSETU-REGISTRATION-PRIVACY-1.0',terms=terms,privacy=privacy,termsSha=digest(terms),privacySha=digest(privacy))
    enrollment_documents[role]=[]
    for kind in ('AGREEMENT_RECEIPT','ROLE_CARD','MEMBERSHIP_CERTIFICATE'):
     tx='केवल काल्पनिक परीक्षण · ग्रामसेतु '+role+' '+kind+'। सरकारी प्रमाणपत्र, लाइसेंस या डिजिटल हस्ताक्षर नहीं।'
     enrollment_documents[role].append(dict(id=str(uuid4()),kind=kind,templateVersion='QA-ENROLLMENT-DOC-2',text=tx,sha256=digest(tx)))
   db.execute("INSERT INTO gramsetu_city_slot_review_private.signed_key VALUES(%s,decode(%s,'hex'))",profile_id,slot_replace_key.hex())
   metadata=dict(photoProofKey=photo_key.hex(),slotReplacementProofKey=slot_replace_key.hex(),enrollmentActors={**{r:str(u) for r,u in enrollment_apps.items()},'VERIFIER':str(verifier),'OPS':str(ops),'OUTSIDER':str(outsider)},enrollmentVerifier=str(verifier),enrollmentOps=str(ops),enrollmentOutsider=str(outsider),enrollmentKeys={l:ops_keys[l].hex() for l in (A,V,O)},enrollmentPolicies=enrollment_policies,enrollmentDocuments=enrollment_documents,profile=profile,profileSha=profile_sha,coreKeys={'customer':live_keys['gs_live_customer_rpc'].hex(),'seller':live_keys['gs_live_seller_rpc'].hex()},readKeys={'SLOTS':pickup_read_keys['gs_test_pickup_slot_read'].hex(),'ACCEPT':pickup_read_keys['gs_test_pickup_accept_read'].hex()},buyer=str(customer),seller=str(seller),other=str(other),offer=str(scope),slot=str(slot),guestPin=guestPin,offerProofKey=offer_key.hex(),offerPin='456001',counter=str(ids['franchise_user']),paymentPin=paymentPin,paymentProofKey=pay_key.hex(),merchantAccountId=profile['merchant_account_id'],providerAccountId=profile['provider_account_id'],paymentWorkerAclSha256=paymentWorkerAcl,finance=str(finance),ops=str(ops),staff1=str(staff1),staff2=str(staff2),supportKeys={AW:ops_keys[AW].hex(),AO:ops_keys[AO].hex()},refundDiscoveryProofKey=refund_discovery_key.hex(),refundWorkerAclSha256=val("SELECT gramsetu_actor_private.effective_allowlist_sha('gramsetu_commercial_refund_worker')"),aftercareKeys={l:ops_keys[l].hex() for l in (AB,AS,AC)},aftercareAclSha256={l:profile['lanes'][l]['allowlist_sha256'] for l in (AB,AS,AC)})
   bind_private('gs_refund_status_discovery');bind_private('gs_refund_status_read')
   got=run_current_browser(db,metadata,profile,profile_sha,dict(grant=grant,typed_aftercare=typed_aftercare,issuer_state=issuer_state,auth_ids=auth_ids,auth_keys=auth_keys,independent_v=independent_v,independent_o=independent_o,scope=scope,profile_id=profile_id,finance=finance,ops=ops,merchant=merchant,admin=admin,reset=reset,ops_rpc=ops_rpc))
   order=UUID(got['order'])
   assert val("SELECT count(*) FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.orders o ON o.id=c.order_id JOIN marketplace.customer_profiles b ON b.id=c.customer_profile_id WHERE c.order_id=%s AND c.offer_scope_id=%s AND c.pickup_slot_id=%s AND b.user_id=%s AND o.order_status='DELIVERED'",order,scope,slot,customer)==1,'canonical order delivered, no return requested in targeted proof'
   assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)==stock-1,'stock one consumed'
   assert val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',slot)==capacity-1,'slot once consumed'
   assert val('SELECT count(*) FROM marketplace.city_commercial_seller_acceptances WHERE order_id=%s',order)==1,'one seller acceptance'
   assert val("SELECT count(*) FROM marketplace.order_events WHERE order_id=%s AND next_status='DELIVERED' AND event_note='COMMERCIAL_PICKUP_DELIVERED'",order)==1,'one actual delivered event'
   assert val('SELECT count(*) FROM marketplace.assisted_pickup_handovers h JOIN marketplace.city_commercial_checkout_orders c ON c.stock_reservation_id=h.stock_reservation_id WHERE c.order_id=%s',order)==1,'one counter handover'
   assert val('SELECT count(*) FROM marketplace.payments WHERE order_id=%s',order)==1,'one payment'
   assert val('SELECT count(*) FROM marketplace.commercial_capture_journal j JOIN marketplace.payments p ON p.id=j.payment_id WHERE p.order_id=%s AND j.amount_minor=3000 AND j.currency=\'INR\'',order)==1,'one INR 3000 capture'
   assert val('SELECT count(*) FROM marketplace.city_commercial_customer_receipts WHERE order_id=%s',order)==1,'one original receipt'
   assert val('SELECT count(*) FROM marketplace.city_commercial_pickup_pack_evidence WHERE order_id=%s',order)==1,'one pack'
   assert val('SELECT count(*) FROM marketplace.returns WHERE order_id=%s',order)==0 and val('SELECT count(*) FROM marketplace.refunds WHERE order_id=%s',order)==0
   assert val("SELECT count(*) FROM marketplace.city_commercial_support_cases WHERE ticket_id=%s AND order_id=%s AND owner_user_id=%s",UUID(got['ticket']),order,customer)==1
   assert val('SELECT count(*) FROM gramsetu_complaint_photo_test.receipt')==1
   assert val('SELECT count(DISTINCT xid) FROM gramsetu_complaint_photo_test.used_transactions')>=6
   assert val('SELECT count(*) FROM gramsetu_complaint_photo_test.signed_revocations')==1
   assert val('SELECT count(*) FROM marketplace.city_commercial_live_launch_releases')==0
   print('PASS targeted committed exact same order pickup/capture/receipt/support/photo and native revoke',file=sys.stderr,flush=True)
   print(json.dumps({'targetedCommitted':True}),flush=True)
   raise SystemExit(0)
  finally:
   pass # targeted committed disposable DB: caller owns physical deletion; no old rollback claim
  assert tuple(val('SELECT count(*) FROM marketplace.'+t) for t in ['orders','payments','stock_reservations','city_commercial_seller_acceptances','commercial_capture_journal','commercial_payment_intents','city_commercial_pickup_pack_evidence','assisted_pickup_handovers','city_commercial_customer_receipts','returns','return_receipts','refunds','commercial_refund_journal','support_tickets','city_commercial_support_cases','city_commercial_support_events','city_commercial_enrollment_policies','city_commercial_enrollments','city_commercial_actor_activations','city_commercial_membership_document_policies','city_commercial_membership_documents','city_commercial_identity_proofs','city_commercial_delivery_admissions','inventory_lots','inventory_movements'])==before
  assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)==stock and val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',slot)==capacity
  print('PASS current browser branch rollback restores exact stock/order/ledger; original fixture continues',file=sys.stderr,flush=True)
'''
needle='def worker(role,query,*args):';assert s.count(needle)==1;s=s.replace(needle,helper+'\n'+needle)
needle="quote=yield corestage(customer,c,'read_my_city_commercial_pickup_quote'";assert s.count(needle)==1;s=s.replace(needle,"browser_current_branch(customer,seller,other,scope,slot,lot)\n  "+needle)
if os.environ.get('GS_CURRENT_SOURCE_ONLY')=='1':compile(s,'exact-current-0231-native-browser-branch','exec');print('PASS current fixture source syntax');raise SystemExit(0)
def run_current_browser(db,metadata,profile,profile_sha,review_context):
 from enrollment_stage import EnrollmentStage
 from slot_stage import SlotStage
 from contextlib import redirect_stdout
 val=lambda q,*a:db.execute(q,a).fetchone()[0]
 contract=json.loads(subprocess.check_output(['node',str(P/'emit-native-contract.mjs')],text=True))
 roles,ra,acl,guestCheck,guest,workerRole=contract['roles'],contract['roleAuditSQL'],contract['aclSQL'],contract['guestCheck'],contract['guest'],contract['worker']
 refundWorker=contract['refundWorker'];workers={workerRole,refundWorker};refund_event=threading.Event();refund_result={};refund_stage={}
 colsRole=['db','login','active_role','elevated','memberships','db_owner','db_create','schema_create'];colsAcl=['raw','funcs'];colsGuest=['current_role','session_role','database','isolation','read_only','statement_timeout','lock_timeout']
 active=None;opened=False;committed=False;failed=False;real_commit=False;settings={};errors=[];nativeCounts={k:0 for k in roles};audited=set();registry={};guard=threading.RLock()
 def admin():db.execute('SET SESSION AUTHORIZATION postgres');db.select_admin()
 def audit(lane):
  # Actual native role/ACL audit under declared NOLOGIN role; never synthetic rows.
  role=dict(zip(colsRole,db.execute(ra).fetchone()))
  assert role==dict(db=profile['database'],login=lane,active_role='none',elevated=False,memberships=0,db_owner=False,db_create=False,schema_create=0)
  ac=dict(zip(colsAcl,db.execute(acl).fetchone()));assert ac['raw']==0
  sigs=sorted(x.replace(', ',',') for x in ac['funcs'])
  if lane==guest:assert sigs==['gramsetu_public_collection_runtime.collection_page(uuid,text,text,text,text,text,text,text,integer)']
  else:assert hashlib.sha256(json.dumps(sigs,separators=(',',':')).encode()).hexdigest()==(metadata['paymentWorkerAclSha256'] if lane==workerRole else metadata['refundWorkerAclSha256'] if lane==refundWorker else profile['lanes'][lane]['allowlist_sha256'])
  audited.add(lane);print('PASS native role ACL '+lane,file=sys.stderr,flush=True)
 def start(lane):
  nonlocal active,opened,committed,failed,settings
  assert active is None and lane in roles;admin();
  if real_commit:db.execute('BEGIN ISOLATION LEVEL READ COMMITTED')
  assert val("SELECT coalesce(current_setting('gramsetu.live_proof',true),'')")=='';settings={k:val('SELECT current_setting(%s)',k) for k in ('search_path','statement_timeout','lock_timeout','idle_in_transaction_session_timeout')};db.execute('SAVEPOINT current_native_connection');db.execute('SET SESSION AUTHORIZATION '+lane)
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
  for key in ('grant','actor','session_sha','route','kind','resource','args_sha','expiry','proof'):db.execute("SELECT set_config(%s,'',true)",'gramsetu.ops_'+key)
  assert val("SELECT coalesce(current_setting('gramsetu.live_proof',true),'')")==''
  if real_commit:db.execute('COMMIT')
 # Test-only staged reviewer accepts a finite set of exact currently authorized
 # operations and the single canonical browser order. Never exposed to HTTP.
 shapes=json.loads((P.parent/'increment-0223/0223-route-manifest.json').read_text())
 buyerLane='gs_ops_aftercare_buyer_rpc';sellerLane='gs_ops_aftercare_seller_rpc';counterLane='gs_ops_aftercare_counter_rpc'
 actors={buyerLane:metadata['buyer'],sellerLane:metadata['seller'],counterLane:metadata['counter']}
 supportLane='gs_ops_aftercare_support_rpc';assignLane='gs_ops_aftercare_assign_rpc'
 support_actors={metadata['buyer']:buyerLane,metadata['staff1']:supportLane,metadata['staff2']:supportLane,metadata['ops']:assignLane}
 support_routes={'open_my_city_commercial_support','list_my_city_commercial_support','read_my_city_commercial_support_case','list_city_commercial_support_assignees','act_my_city_commercial_support'}
 permitted={'list_my_city_commercial_operations_work','pack_city_commercial_pickup','handover_city_commercial_pickup','list_my_city_commercial_customer_receipt_orders','read_my_city_commercial_customer_receipt','list_my_city_commercial_return_work','read_my_city_commercial_return','approve_city_commercial_return','receive_city_commercial_return','request_my_city_commercial_return'}
 def canon(x):return json.dumps(x,sort_keys=True,separators=(',',':'),ensure_ascii=False,default=str)
 def digest(x):return hashlib.sha256(x.encode()).hexdigest()
 enroll=EnrollmentStage(db,metadata,profile,profile_sha,review_context,lambda:active,guard,registry,admin)
 slot_stage=SlotStage(db,metadata,profile,profile_sha,review_context,enroll.idle_guard,admin)
 def stage_review(actor,route,args):
  nonlocal real_commit
  if route in ('photo_commit_boundary','photo_revoke','photo_negative'):
   assert actor==metadata['buyer'] and set(args)=={'order','ticket'}
   deadline=time.monotonic()+10
   while True:
    with guard:
     if active is None:
      admin();order,ticket=UUID(args['order']),UUID(args['ticket']);assert val("SELECT count(*) FROM marketplace.city_commercial_support_cases c JOIN marketplace.support_tickets t ON t.id=c.ticket_id WHERE c.order_id=%s AND c.owner_user_id=%s AND c.ticket_id=%s",order,UUID(actor),ticket)==1
      if route=='photo_commit_boundary':
       assert not real_commit and val("SELECT count(*) FROM marketplace.city_commercial_customer_receipts WHERE order_id=%s",order)==1
       assert val("SELECT count(*) FROM marketplace.support_tickets WHERE id=%s AND ticket_status='OPEN'",ticket)==1
       expiry=min(profile['valid_until'],int(time.time())+600);msg='|'.join(['GS-TEST-COMPLAINT-PHOTO-ADMISSION-v1',profile_sha,'gs_test_complaint_photo',str(ticket),str(expiry)])
       db.execute('INSERT INTO gramsetu_complaint_photo_test.signed_admission VALUES(%s,%s,decode(%s,\'hex\'),%s,%s,%s)',UUID(profile['profile_id']),ticket,metadata['photoProofKey'],expiry,*[hmac.new(k,msg.encode(),'sha256').hexdigest() for k in review_context['auth_keys']]);db.execute("INSERT INTO gramsetu_complaint_photo_test.policy(ticket_id,owner_id,approval_sha256,enabled,expires_at,retention_until) VALUES(%s,%s,%s,true,clock_timestamp()+interval '10 minutes',clock_timestamp()+interval '20 minutes')",ticket,UUID(actor),digest('independent ticket photo'))
       db.execute('COMMIT');real_commit=True;print('PASS exact support-open real commit boundary',file=sys.stderr,flush=True)
      elif route=='photo_negative':
       assert real_commit
       receipt=val('SELECT r.id FROM gramsetu_complaint_photo_test.receipt r JOIN gramsetu_complaint_photo_test.intent i ON i.id=r.intent_id WHERE i.ticket_id=%s',ticket)
       lane='gs_test_complaint_photo';key=bytes.fromhex(metadata['photoProofKey']);
       def probe(who,op,a,expired=False,wrong=False,deny=False,replay=False):
        admin();db.execute('BEGIN ISOLATION LEVEL READ COMMITTED');db.execute('SET SESSION AUTHORIZATION '+lane)
        try:
         ch=val('SELECT gramsetu_complaint_photo_runtime.challenge()');assert ch['profile_sha256']==profile_sha and ch['ticket_id']==str(ticket)
         sid=digest('current-'+who);expiry=int(time.time())+(-1 if expired else 15);tt=str(uuid4()) if wrong else str(ticket)
         def invoke(op,a):
          h=digest(canon(a));fields=['GS-TEST-COMPLAINT-PHOTO-v1',profile_sha,ch['deployment_id'],ch['project'],ch['branch'],ch['database'],ch['lane'],ch['key_id'],ch['transport_review_sha256'],ch['role_review_sha256'],ch['allowlist_sha256'],ch['xid'],str(ch['pid']),who,sid,tt,op,h,str(expiry)]
          return val('SELECT gramsetu_complaint_photo_runtime.execute(%s,%s,%s,%s,%s::jsonb,%s,%s)',UUID(who),sid,UUID(tt),op,canon(a),expiry,hmac.new(key,'|'.join(fields).encode(),'sha256').hexdigest())
         db.execute('SAVEPOINT photo_expected_deny')
         try:
          v=invoke(op,a);assert not deny
          if replay:
           for second,b in [(op,a),('AUTHORIZE_READ',{'receiptId':str(receipt)})]:
            db.execute('SAVEPOINT photo_replay_deny')
            try:invoke(second,b);raise AssertionError('second signed operation allowed')
            except Exception as e:assert getattr(e,'sqlstate',None)=='42501' and 'transaction already consumed' in str(e)
            db.execute('ROLLBACK TO SAVEPOINT photo_replay_deny');db.execute('RELEASE SAVEPOINT photo_replay_deny')
          db.execute('RELEASE SAVEPOINT photo_expected_deny');db.execute('COMMIT');return v
         except Exception as e:
          assert deny and getattr(e,'sqlstate',None)=='42501';db.execute('ROLLBACK');return None
        finally:admin()
       assert probe(metadata['staff1'],'AUTHORIZE_READ',{'receiptId':str(receipt)},deny=True) is None
       assert probe(metadata['other'],'AUTHORIZE_READ',{'receiptId':str(receipt)},deny=True) is None
       assert probe(actor,'LIST',{},expired=True,deny=True) is None
       assert probe(actor,'LIST',{},wrong=True,deny=True) is None
       assert len(probe(actor,'LIST',{},replay=True))==1
       print('PASS same-order native photo expired/foreign/old reviewer and exact plus different valid MAC second operation denied',file=sys.stderr,flush=True)
      else:
       assert real_commit;db.execute('INSERT INTO gramsetu_complaint_photo_test.signed_revocations VALUES(%s)',UUID(profile['profile_id']))
      return {'approved':True}
    assert time.monotonic()<deadline;time.sleep(.03)
  if route in ('q90_setup','q90_rollback'):return slot_stage.stage(actor,route,args)
  if enroll.accepts(route):return enroll.stage(actor,route,args)
  # Exact immutable read grants already reviewed in this fixture can be
  # reused while another native lane finishes. No DB owner access or new
  # grants; request still runs canonical current checks under signed lane.
  if route in permitted|support_routes and (route.startswith('list_') or route.startswith('read_')) and isinstance(args,dict):
   info=shapes[route]
   if set(args)=={k for k,t in info['params']}:
    lane=support_actors.get(actor) if route in support_routes else {'PACK':sellerLane,'HANDOVER':counterLane}.get(args.get('p_operation')) if route=='list_my_city_commercial_operations_work' else {'BUYER':buyerLane,'REVIEW':sellerLane,'RECEIVE':counterLane}.get(args.get('p_operation')) if route=='list_my_city_commercial_return_work' else info['lanes'][0] if len(info['lanes'])==1 else None
    if lane in info['lanes'] and (route in support_routes and actor in support_actors or route not in support_routes and (actor==actors.get(lane) or route=='read_my_city_commercial_customer_receipt' and actor==metadata['other'])):
     typed={k:UUID(v) if t=='uuid' and v is not None else v for k,t in info['params'] for v in [args[k]]}
     resource=info['resource_key'];intent=dict(profileSha=profile_sha,actor=actor,sessionSha=digest('current-'+actor),lane=lane,operation=route,resourceKind=info['resource_kind'],resourceId=args[resource] if resource else None,argsSha=digest(canon(typed)),offerScopeId=str(review_context['scope']))
     if canon(intent) in registry:return {'approved':True}
  if route=='finance_refund_approve':
   assert actor==metadata['finance'] and set(args)=={'p_order','p_return_id','p_amount_minor'} and args['p_amount_minor']==2500
   order,ret=UUID(args['p_order']),UUID(args['p_return_id']);assert str(order)==args['p_order'] and str(ret)==args['p_return_id']
   deadline=time.monotonic()+5
   while active is not None and time.monotonic()<deadline:time.sleep(.03)
   with guard:
    assert active is None;admin()
    assert val("SELECT count(*) FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.customer_profiles b ON b.id=c.customer_profile_id JOIN marketplace.returns r ON r.order_id=c.order_id WHERE c.order_id=%s AND c.offer_scope_id=%s AND b.user_id=%s AND r.id=%s AND r.return_status='RECEIVED'",order,review_context['scope'],UUID(metadata['buyer']),ret)==1
    assert val('SELECT count(*) FROM marketplace.refunds WHERE order_id=%s',order)==0
    merchant=review_context['merchant'];finance=review_context['finance'];ops=review_context['ops'];assert finance!=ops
    db.execute("INSERT INTO marketplace.city_commercial_refund_release_policies(merchant_account_id,evidence_sha256,finance_reviewer_id,ops_approver_id,approved_at,valid_until,enabled) VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day',true)",merchant,digest('current independent refund policy'),finance,ops)
    db.execute('UPDATE marketplace.commercial_merchant_accounts SET sales_enabled=false WHERE id=%s',merchant)
    db.select_actor(finance);q=val('SELECT marketplace.quote_my_city_commercial_refund(%s)',ret)
    assert q['amountMinor']==2500 and q['pickupFeeMinor']==0
    refund=val('SELECT marketplace.approve_my_city_commercial_refund(%s,%s,%s,%s)',ret,uuid4(),2500,digest('current independent finance approval'));admin();review_context['reset']();db.execute("SELECT set_config('request.jwt.claim.sub','',true)")
    db.execute("INSERT INTO gramsetu_refund_read_private.staff_scope(user_id,refund_id,merchant_account_id,evidence_sha256,reviewer_id,approver_id,valid_from,valid_until) VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 hour')",finance,refund,merchant,digest('current independent finance read'),review_context['independent_v'],review_context['independent_o'])
    refund_stage.update(refund=refund,order=order,ret=ret)
    print('PASS independent native Finance exact received return quote/approval INR2500; no browser approval claim',file=sys.stderr,flush=True)
   return {'approved':True}
  if route=='finance_refund_run':
   assert actor==metadata['finance'] and set(args)=={'p_order','p_return_id'} and refund_stage['order']==UUID(args['p_order']) and refund_stage['ret']==UUID(args['p_return_id'])
   # Only the independently reviewed exact native refund can enter worker.
   with guard:
    assert active is None;admin();assert val('SELECT count(*) FROM marketplace.refunds WHERE id=%s AND order_id=%s',refund_stage['refund'],refund_stage['order'])==1
    refund_event.clear();refund_result.clear();send({'kind':'refund_job','refundId':str(refund_stage['refund'])})
   assert refund_event.wait(30) and refund_result.get('ok') is True and refund_result.get('returnClosed') is True and refund_result.get('state')=='REFUNDED'
   return {'approved':True}
  if route=='finance_refund_revoke':
   assert actor==metadata['finance'] and args=={}
   with guard:
    assert active is None;admin();assert val('SELECT count(*) FROM marketplace.commercial_refund_journal WHERE refund_id=%s AND amount_minor=2500',refund_stage['refund'])==1;db.execute('UPDATE gramsetu_refund_read_private.staff_scope SET revoked_at=clock_timestamp() WHERE refund_id=%s',refund_stage['refund'])
   return {'approved':True}
  if route in support_routes:
   assert actor in support_actors and isinstance(args,dict)
   deadline=time.monotonic()+5
   while active is not None and time.monotonic()<deadline:time.sleep(.03)
   with guard:
    assert active is None;admin();info=shapes[route];lane=support_actors[actor];assert lane in info['lanes'] and set(args)=={k for k,t in info['params']}
    for k,t in info['params']:
     v=args[k]
     if t=='uuid':assert v is None and k=='p_assignee_id' or isinstance(v,str) and str(UUID(v))==v
     elif t=='integer':assert type(v)==int and (0<=v<=7 if k=='p_expected_revision' else 1<=v<=20)
     elif t=='boolean':assert v is True
     elif t=='text':assert (v is None and k=='p_message') or isinstance(v,str) and 1<=len(v)<=128
     else:raise AssertionError('unreviewed support argument type')
    rows=db.execute("SELECT o.id,o.order_status FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.orders o ON o.id=c.order_id JOIN marketplace.customer_profiles b ON b.id=c.customer_profile_id WHERE c.offer_scope_id=%s AND b.user_id=%s",review_context['scope'],UUID(metadata['buyer'])).rows
    assert len(rows)==1;order,status=rows[0];assert status in ('DELIVERED','RETURN_REQUESTED')
    typed={k:UUID(v) if t=='uuid' and v is not None else v for k,t in info['params'] for v in [args[k]]}
    resource=info['resource_key'];intent=dict(profileSha=profile_sha,actor=actor,sessionSha=digest('current-'+actor),lane=lane,operation=route,resourceKind=info['resource_kind'],resourceId=args[resource] if resource else None,argsSha=digest(canon(typed)),offerScopeId=str(review_context['scope']))
    key=canon(intent)
    if key in registry:return {'approved':True}
    cases=db.execute('SELECT c.ticket_id,t.ticket_status,t.assigned_to FROM marketplace.city_commercial_support_cases c JOIN marketplace.support_tickets t ON t.id=c.ticket_id WHERE c.order_id=%s AND c.owner_user_id=%s',order,UUID(metadata['buyer'])).rows
    if route=='open_my_city_commercial_support':
     assert lane==buyerLane and not cases and args['p_order_id']==str(order) and args['p_category']=='PRODUCT' and isinstance(args['p_message'],str) and args['p_message'].startswith('QA ')
    elif route=='list_my_city_commercial_support' and not cases:
     assert actor in support_actors
    else:
     assert len(cases)==1;ticket,case_status,assigned=cases[0]
     if 'p_ticket_id' in args:assert args['p_ticket_id']==str(ticket)
     if route=='act_my_city_commercial_support':
      revision=val('SELECT max(revision) FROM marketplace.city_commercial_support_events WHERE ticket_id=%s',ticket)
      assert revision==args['p_expected_revision']
      seq=[('ASSIGN',metadata['ops'],metadata['staff1']),('START',metadata['staff1'],None),('RESOLVE',metadata['staff1'],None),('ESCALATE',metadata['buyer'],None),('ASSIGN',metadata['ops'],metadata['staff2']),('START',metadata['staff2'],None),('RESOLVE',metadata['staff2'],None),('CLOSE',metadata['buyer'],None)]
      action,expected_actor,assignee=seq[revision]
      assert (args['p_action'],actor,args['p_assignee_id'])==(action,expected_actor,assignee)
      if action in ('START','RESOLVE'):assert str(assigned)==actor
      if action in ('RESOLVE','ESCALATE'):assert isinstance(args['p_message'],str) and args['p_message'].startswith('QA ')
      else:assert args['p_message'] is None
    gid=review_context['grant'](UUID(actor),lane,route,typed,policy=review_context['scope'],evidence=digest('independent current synthetic complaint review '+route))
    sc,until=db.execute('SELECT scope_sha256,floor(extract(epoch from valid_until)*1000)::bigint FROM gramsetu_ops_private.operation_grants WHERE id=%s',gid).fetchone()
    registry[key]={**intent,'grantId':str(gid),'scopeSha256':sc,'validUntilMs':until}
    print('PASS staged exact support grant '+route,file=sys.stderr,flush=True)
    return {'approved':True}
  assert route in permitted and isinstance(args,dict) and (actor in actors.values() or route=='read_my_city_commercial_customer_receipt' and actor==metadata['other'])
  deadline=time.monotonic()+5
  while active is not None and time.monotonic()<deadline:time.sleep(.03)
  with guard:
   assert active is None;admin()
   info=shapes[route];assert set(args)=={k for k,t in info['params']}
   for k,t in info['params']:
    v=args[k]
    if t=='uuid':assert isinstance(v,str) and str(UUID(v))==v
    elif t=='integer':assert type(v)==int and 0<v<=(1 if k=='p_quantity' else 20)
    elif t=='boolean':assert v is True
    elif t=='text':assert v is None if k=='p_note' else isinstance(v,str) and len(v)<=128
    else:raise AssertionError('unreviewed argument type')
   if route=='list_my_city_commercial_operations_work':lane={'PACK':sellerLane,'HANDOVER':counterLane}[args['p_operation']]
   elif route=='list_my_city_commercial_return_work':lane={'BUYER':buyerLane,'REVIEW':sellerLane,'RECEIVE':counterLane}[args['p_operation']]
   else:assert len(info['lanes'])==1;lane=info['lanes'][0]
   assert (actor==actors[lane] or route=='read_my_city_commercial_customer_receipt' and actor==metadata['other'] and lane==buyerLane) and lane in info['lanes']
   rows=db.execute("SELECT o.id,o.order_status FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.orders o ON o.id=c.order_id JOIN marketplace.customer_profiles b ON b.id=c.customer_profile_id WHERE c.offer_scope_id=%s AND b.user_id=%s",review_context['scope'],UUID(metadata['buyer'])).rows
   assert len(rows)==1;order,status=rows[0]
   for k in ('p_order','p_order_id'):
    if k in args:assert args[k]==str(order)
   if route!='list_my_city_commercial_operations_work':assert val('SELECT count(*) FROM marketplace.commercial_capture_journal j JOIN marketplace.payments p ON p.id=j.payment_id WHERE p.order_id=%s AND j.amount_minor=3000 AND j.currency=\'INR\'',order)==1
   if route=='pack_city_commercial_pickup':assert status=='PAYMENT_PENDING'
   if route=='handover_city_commercial_pickup':
    assert status=='PACKED' and re.fullmatch('[a-f0-9]{64}',args['p_raw_proof'])
    proof=val('SELECT marketplace.effective_city_pickup_proof(c.stock_reservation_id,p.proof_sha256) FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.assisted_pickup_plans p ON p.stock_reservation_id=c.stock_reservation_id WHERE c.order_id=%s',order)
    assert digest(args['p_raw_proof'])==proof
   if 'receipt' in route:assert status in ('DELIVERED','RETURN_REQUESTED','RETURNED','REFUND_PENDING','REFUNDED')
   if route in ('request_my_city_commercial_return','read_my_city_commercial_return','approve_city_commercial_return','receive_city_commercial_return') or route=='list_my_city_commercial_return_work':
    assert status in ('DELIVERED','RETURN_REQUESTED','RETURNED','REFUND_PENDING','REFUNDED')
   if 'p_return_id' in args and route!='request_my_city_commercial_return':assert val('SELECT count(*) FROM marketplace.returns WHERE id=%s AND order_id=%s',UUID(args['p_return_id']),order)==1
   if route=='receive_city_commercial_return':assert args['p_condition']=='WRONG_ITEM'
   typed={k:UUID(v) if t=='uuid' else v for k,t in info['params'] for v in [args[k]]}
   # Independently reviewed exact local return packet, existing 0231 native
   # one-shot issuer. Deliberately no browser HTTP request issuance claim.
   if route=='request_my_city_commercial_return':
    assert status=='DELIVERED' and args['p_reason_code']=='WRONG_ITEM' and args['p_note'] is None and args['p_quantity']==1 and actor==metadata['buyer']
    packet_id,grant_id=uuid4(),uuid4();vf=datetime.now(timezone.utc);vu=vf+timedelta(minutes=4);args_sha=digest(canon(typed));ev=digest('independent current synthetic return packet')
    ah=review_context['auth_ids'];ak=review_context['auth_keys'];pid=review_context['profile_id'];ret=typed['p_return_id']
    rec=dict(packet=packet_id,profile=pid,grant=grant_id,actor=UUID(actor),order=order,**{'return':ret},offer=review_context['scope'],args_sha=args_sha,review_evidence_sha=ev,valid_from_us=(vf-datetime(1970,1,1,tzinfo=timezone.utc))//timedelta(microseconds=1),valid_until_us=(vu-datetime(1970,1,1,tzinfo=timezone.utc))//timedelta(microseconds=1))
    msg='GS-TEST-RETURN-PACKET-v1|'+profile_sha+'|'+digest(canon(rec))+'|'+str(ah[0])+'|'+str(ah[1]);mac=[hmac.new(k,msg.encode(),'sha256').hexdigest() for k in ak]
    db.execute('INSERT INTO gramsetu_return_issue_private.packets VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)',packet_id,pid,grant_id,UUID(actor),order,ret,review_context['scope'],args_sha,ev,vf.isoformat(),vu.isoformat(),*ah,*mac)
    review_context['issuer_state'].update(packet=packet_id,grant=grant_id,args=typed)
    result=review_context['typed_aftercare'](UUID(actor),dict(name=route,dbLane=lane,args=typed),digest('current-'+actor));assert str(result)==str(ret)
    print('PASS independent same-order native signed return request; browser HTTP issuance not claimed',file=sys.stderr,flush=True)
    return {'returnId':str(ret)}
   resource=info['resource_key'];intent=dict(profileSha=profile_sha,actor=actor,sessionSha=digest('current-'+actor),lane=lane,operation=route,resourceKind=info['resource_kind'],resourceId=args[resource] if resource else None,argsSha=digest(canon(typed)),offerScopeId=str(review_context['scope']))
   key=canon(intent)
   if key in registry:return {'approved':True}
   ev=digest('independently reviewed current synthetic '+route)
   gid=review_context['grant'](UUID(actor),lane,route,typed,policy=review_context['scope'],evidence=ev)
   sc,until=db.execute('SELECT scope_sha256,floor(extract(epoch from valid_until)*1000)::bigint FROM gramsetu_ops_private.operation_grants WHERE id=%s',gid).fetchone()
   registry[key]={**intent,'grantId':str(gid),'scopeSha256':sc,'validUntilMs':until}
   print('PASS staged exact independent grant '+route,file=sys.stderr,flush=True)
   return {'approved':True}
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
      guard.acquire()
      try:
       if kind=='refund_job_result':
        assert set(m)=={'kind','ok','state','returnClosed'};refund_result.update(m);refund_event.set();continue
       if kind=='resolve_grant':
        assert set(m)=={'kind','intent'} and isinstance(m['intent'],dict);send({'value':registry.get(canon(m['intent']))});continue
       assert lane in roles
       if kind=='committed':
        assert lane in workers and set(m)=={'kind','lane','sql','args'};sql,args=m['sql'],m['args'];assert sql in roles[lane] and sql not in (ra,acl) and isinstance(args,list) and len(args)==roles[lane][sql] and all(x is None or isinstance(x,(str,int,bool)) for x in args)
        if lane==refundWorker:
         assert refund_stage.get('refund') is not None and args[0]==str(refund_stage['refund'])
         ai=2 if '.mark_review(' in sql or '.bind(' in sql else 1
         assert args[ai]==metadata['providerAccountId'] and args[ai+1]=='test'
        start(lane);db.execute('SAVEPOINT current_native_request');opened=True
        rows=[{'value':db.execute(sql,args).fetchone()[0]}];nativeCounts[lane]+=1;db.execute('RELEASE SAVEPOINT current_native_request');committed=True;dispose(lane)
        send({'value':{'rows':rows}});continue
       if kind=='connect':
        assert set(m)=={'kind','lane'} and lane!=guest;start(lane)
       elif kind=='dispose':
        assert set(m)=={'kind','lane'} and lane!=guest;dispose(lane)
       else:
        assert set(m)=={'kind','lane','sql','args'} and kind=='native';sql,args=m['sql'],m['args'];assert sql in roles[lane] and isinstance(args,list) and len(args)==roles[lane][sql]
        # Existing reviewed enrollment JSONB parameters only. Synthetic RPC
        # transport converts plain JSON to the same native typed PG binding.
        if lane in ('gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc','gs_test_city_slot_replacement'):
         json_positions={int(i)-1 for i in re.findall(r'\$(\d+)::jsonb',sql)}
         args=[json.dumps(x,ensure_ascii=False,separators=(',',':')) if i in json_positions and isinstance(x,dict) else x for i,x in enumerate(args)]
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
       if lane in ({guest}|workers) and active==lane:
        try:dispose(lane)
        except Exception:errors.append('guest-dispose')
       send({'error':err})
      finally:guard.release()
    except Exception:errors.append('bridge-worker-failed')
    finally:
     if active is not None:
      try:dispose(active)
      except Exception:errors.append('final-dispose')
   t=threading.Thread(target=work,daemon=True);t.start()
   spec=importlib.util.spec_from_file_location('current_browser_driver',os.environ['GS_CURRENT_BROWSER_DRIVER']);driver=importlib.util.module_from_spec(spec);spec.loader.exec_module(driver)
   public={k:v for k,v in metadata.items() if k in ('buyer','seller','other','counter','offer','slot','finance','ops','staff1','staff2')};public.update({k:metadata[k] for k in ('enrollmentActors','enrollmentPolicies','enrollmentDocuments','enrollmentVerifier','enrollmentOps','enrollmentOutsider')});public['stage_review']=stage_review;public['slotReplacementEnabled']=True
   with redirect_stdout(sys.stderr):got=driver.run_browser(ORIGIN,bootstrap['proxy'],public,ready,stage_review=stage_review)
   assert set(got)=={'order','ticket'} and UUID(got['order']) and UUID(got['ticket'])
   assert slot_stage.q is None and real_commit;assert not errors,errors;assert {"gs_test_complaint_photo","gs_ops_aftercare_buyer_rpc","gs_ops_aftercare_support_rpc","gs_ops_aftercare_assign_rpc","gs_live_customer_rpc","gs_live_seller_rpc"}<=audited,audited
   print('PASS actual targeted native role and complete effective ACL audits',file=sys.stderr,flush=True)
   return got
  finally:
   proc.terminate()
   try:proc.wait(timeout=5)
   except subprocess.TimeoutExpired:proc.kill();proc.wait()
   if 't' in locals():t.join(timeout=5)
   assert not ('t' in locals() and t.is_alive())
ns={'__file__':str(S),'__name__':'__main__','run_current_browser':run_current_browser,'SOURCE':SOURCE,'ORIGIN':ORIGIN,'DEPLOYMENT':DEPLOYMENT,'ARCHIVE':ARCHIVE}
exec(compile(s,'exact-current-0231-native-browser-branch','exec'),ns)
