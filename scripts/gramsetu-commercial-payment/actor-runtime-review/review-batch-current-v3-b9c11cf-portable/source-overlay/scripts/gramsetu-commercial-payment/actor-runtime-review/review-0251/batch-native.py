from pathlib import Path
from hashlib import sha256
from uuid import uuid4,UUID
from secrets import token_bytes
from hmac import new as hmac_new
import sys,json,time,os,secrets,re
from datetime import datetime,timezone,timedelta
from contextlib import redirect_stdout
P=Path(__file__).resolve().parent;sys.path.insert(0,str(P.parent))
from review_bridge import DB
from review_local_errors import DBError,Jsonb
import importlib.util
spec=importlib.util.spec_from_file_location("current_v3_bridge",P/"current-v3-bridge.py");v3=importlib.util.module_from_spec(spec);spec.loader.exec_module(v3)
def emit(v):
 if 'value' in v and profile and profile['operation'] in v3.OPS:v={'value':v3.output(profile,v['value'])}
 print(json.dumps(v,default=str,ensure_ascii=False),file=sys.__stdout__,flush=True)
def one(db,s,*a):return db.execute(s,a).fetchone()[0]
def request(actor,op):
 v=json.loads(sys.stdin.readline());assert set(v)=={'actor','op','args'} and v['actor']==str(actor) and v['op']==op;return v3.take(profile,op,v['args'])
profile=None
def native(db,actor,op,args,*,wrong=False,expired=False,nonce=None,session=None,deny=False,other_lane=False,code="42501"):
 p=profile;assert p and p['actor']==str(actor);db.execute('RESET ROLE');d=one(db,'SELECT gramsetu_actor_private.canonical_arg(%s::jsonb)',Jsonb(args))
 nonce=nonce or uuid4();exp=int(time.time())+15 if not expired else int(time.time())-1;ss=session or p['session'];lane='gs_test_batch_'+p['role'].lower()
 if other_lane:lane='gs_test_batch_buyer' if p['role']=='SELLER' else 'gs_test_batch_seller'
 try:
  with db.transaction(force_rollback=deny):
   db.execute('SET SESSION AUTHORIZATION '+lane)
   ch=one(db,'SELECT gramsetu_batch_test_runtime.challenge(%s)',p['id']);assert ch['actor']==str(actor) and ch['session']==p['session'] and ch['runtime']==p['runtime'] and ch['manifest']==p['manifest']
   vals=['GS-TEST-PICKUP-BATCH-CALL-v1',p['id'],actor,p['session'],p['source'],p['archive'],p['runtime'],p['manifest'],p['origin'],p['db'],ch['xid'],ch['pid'],op,sha256(d.encode()).hexdigest(),nonce,exp];sig=hmac_new(p['key'],'|'.join(map(str,vals)).encode(),'sha256').hexdigest()
   v=one(db,'SELECT gramsetu_batch_test_runtime.execute(%s,%s,%s,%s,%s::jsonb,%s,%s,%s)',p['id'],uuid4() if wrong else actor,ss,op,Jsonb(args),nonce,exp,sig)
   if deny:raise AssertionError('unexpected BATCH signed positive')
   return v
 except DBError as e:
  if not deny:raise
  assert e.sqlstate==code,(e.sqlstate,e)
 finally:db.execute('SET SESSION AUTHORIZATION postgres');db.execute('RESET ROLE');db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(actor,))
def insert_profile(db,p):
 body={x:v for x,v in p.items() if x not in ('key','rk','ak')};d=one(db,'SELECT gramsetu_actor_private.canonical_arg(%s::jsonb)',Jsonb(body));msg=('GS-TEST-PICKUP-BATCH-PROFILE-v1|'+d+'|'+sha256(p['key']).hexdigest()).encode();macs=[hmac_new(p[x],msg,'sha256').hexdigest() for x in ('rk','ak')]
 db.execute('INSERT INTO gramsetu_batch_test_private.profile VALUES(%s,%s::jsonb,decode(%s,%s),decode(%s,%s),decode(%s,%s),%s,%s)',(p['id'],Jsonb(body),p['key'].hex(),'hex',p['rk'].hex(),'hex',p['ak'].hex(),'hex',*macs))
def provision(db,actor,role,operation,batchreq,scope,slot,scopef,slot2,reviewer,approver,order=None,session=None,internal=False,return_id=None,ticket=None,support_request=None,assignee=None):
 global profile
 db.execute('RESET ROLE');k=token_bytes(32)
 p=dict(id=str(uuid4()),actor=str(actor),session=session or sha256(str(uuid4()).encode()).hexdigest(),role=role,operation=operation,batchRequest=str(batchreq),scopeA=str(scope),slotA=str(slot),scopeB=str(scopef),slotB=str(slot2),order=str(order) if order else None,returnId=str(return_id) if return_id else None,ticketId=str(ticket) if ticket else None,supportRequest=str(support_request) if support_request else None,assignee=str(assignee) if assignee else None,source='b9c11cf26ae57739cb928cbacc5754c87ca0b3be',archive='94683e2b7876dd2fcfadfebe2118165d0e7246670d8ba4d3e388e9b3f05f14d9',runtime='e492a99d12318a7df1da931169fd393259e648dfc61e32ec70d7d9e8e4b64993',manifest='84835d37d8525e68ee1eba8cec16c8dd02e32ed7b14953b3c0df1e3fdcb9f409',origin='https://gs-batch-review.invalid',db=one(db,'SELECT current_database()'),reviewer=str(reviewer),approver=str(approver),expiry=int(time.time())+180,key=k,rk=token_bytes(32),ak=token_bytes(32))
 insert_profile(db,p);profile=p
 lane='gs_test_batch_'+role.lower();assert not one(db,"SELECT rolcanlogin OR rolinherit OR rolbypassrls OR rolsuper FROM pg_roles WHERE rolname=%s",lane);assert not one(db,"SELECT has_table_privilege(%s,'marketplace.city_commercial_pickup_batches','SELECT,INSERT,UPDATE,DELETE')",lane);assert not one(db,"SELECT has_function_privilege(%s,'marketplace.submit_my_city_commercial_pickup_batch(uuid,jsonb,boolean)','EXECUTE')",lane)
 op='QUOTE' if operation=='SUBMIT' else 'RECEIPT' if operation=='RECEIPT' else operation if operation in ('REFUND_WORKER','QUALITY_INSPECT','QUALITY_HOLD') else 'CAPTURE' if internal else 'READ'
 for kw in ({'wrong':True},{'expired':True},{'session':'a'*64},{'other_lane':True}):native(db,actor,op,{},deny=True,**kw)
 if operation not in ('CAPTURE','RECEIPT','REFUND_WORKER','QUALITY_INSPECT','QUALITY_HOLD'):
  n=uuid4();native(db,actor,op,{},nonce=n);native(db,actor,op,{},nonce=n,deny=True)
 if operation=='STATUS':
  wrong={**p,'id':str(uuid4()),'slotA':p['slotB'],'slotB':p['slotA'],'key':token_bytes(32),'rk':token_bytes(32),'ak':token_bytes(32)}
  insert_profile(db,wrong);profile=wrong;native(db,actor,'READ',{},deny=True);profile=p
  print('PASS independently signed swapped exact slot owner read denied',file=sys.stderr)

 if not internal:
  stage={k:p[k] for k in ('actor','role','operation','batchRequest','scopeA','slotA','scopeB','slotB','order','returnId','ticketId','supportRequest','assignee','runtime','manifest','session')}|{'profile':p['id']}
  if operation in v3.OPS:stage=v3.prepare(db,p,stage,native(db,actor,'READ',{}))
  emit({'stage':stage})
 return p
def end_profile(db,actor):
 global profile
 db.execute('RESET ROLE');db.execute('INSERT INTO gramsetu_batch_test_private.revocation VALUES(%s)',(profile['id'],));native(db,actor,'READ',{},deny=True);profile=None
def stage_submit(db,buyer,req,scope,slot,scopef,slot2,reviewer,approver,q1,q2):
 # Actual historical return policy before original purchase; no retroactive terms.
 db.execute("SET SESSION AUTHORIZATION postgres");db.execute("RESET ROLE")
 db.execute("INSERT INTO marketplace.city_commercial_return_policies(offer_scope_id,terms_sha256,general_days,wrong_damaged_days,return_collection_fee_minor,pickup_fee_refund_rule,approval_evidence_sha256,verified_by,approved_by,verified_at,approved_at,valid_until) SELECT id,terms_sha256,3,7,0,'ON_FULL_ORDER_RETURN',%s,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day' FROM marketplace.city_commercial_offer_scopes WHERE id=%s",(sha256(b'LOCAL_PROPOSED_SYNTHETIC_FULL_ORIGINAL_RETURN_POLICY').hexdigest(),reviewer,approver,scope))
 provision(db,buyer,'BUYER','SUBMIT',req,scope,slot,scopef,slot2,reviewer,approver)
 args=request(buyer,'QUOTE');v=native(db,buyer,'QUOTE',args);assert v==[q1,q2];emit({'value':v})
 args=request(buyer,'SUBMIT');assert args['batchRequest']==str(req) and args['confirmed'] is True
 bad={**args,'entries':[args['entries'][0],{**args['entries'][1],'pickup_slot_id':str(slot)}]};native(db,buyer,'SUBMIT',bad,deny=True)
 result=native(db,buyer,'SUBMIT',args);assert native(db,buyer,'SUBMIT',args)==result;emit({'value':result});end_profile(db,buyer)
 print('PASS actual signed batch two quote/submit, wrong slot, same request replay, revoked profile',file=sys.stderr)
 return result,args['entries']
def stage_status(db,buyer,req,scope,slot,scopef,slot2,reviewer,approver):
 provision(db,buyer,'BUYER','STATUS',req,scope,slot,scopef,slot2,reviewer,approver)
 v=native(db,buyer,'READ',request(buyer,'READ'));emit({'value':v});end_profile(db,buyer);return v
def stage_seller(db,actor,operation,req,scope,slot,scopef,slot2,reviewer,approver,order,call=None,grant=None,session=None):
 provision(db,actor,'SELLER',operation,req,scope,slot,scopef,slot2,reviewer,approver,order,session)
 v=native(db,actor,'READ',request(actor,'READ'));emit({'value':v})
 op='ACCEPT' if operation=='ACCEPT' else 'DECLINE';args=request(actor,op);assert set(args)=={'request','confirmed'} and args['confirmed'] is True;rid=UUID(args['request'])
 if op=='ACCEPT':v=native(db,actor,'ACCEPT',args);assert native(db,actor,'ACCEPT',args)==v
 else:v=call(grant,actor,order,rid);assert call(grant,actor,order,rid)==v
 emit({'value':v});end_profile(db,actor)
 return v,rid
def stage_pay_and_receipt(db,buyer,other,finance,req,scope,slot,scopef,slot2,reviewer,approver,a,b):
 global profile
 p=provision(db,buyer,'BUYER','PAY_CONFIRM',req,scope,slot,scopef,slot2,reviewer,approver,a)
 # Even separately authorized native worker cannot capture before exact current
 # buyer confirmation. No new payment record is allowed in that branch.
 provision(db,finance,'WORKER','CAPTURE',req,scope,slot,scopef,slot2,reviewer,approver,a,internal=True)
 native(db,finance,'CAPTURE',{},deny=True);end_profile(db,finance);profile=p
 assert one(db,'SELECT count(*) FROM marketplace.payments')==0
 args=request(buyer,'READ');v=native(db,buyer,'READ',args);emit({'value':v})
 args=request(buyer,'CONFIRM_PAYMENT');assert args=={'order':str(a),'amountMinor':3000,'confirmed':True}
 for bad in ({**args,'order':str(b)},{**args,'amountMinor':6000},{**args,'confirmed':False}):native(db,buyer,'CONFIRM_PAYMENT',bad,deny=True)
 v=native(db,buyer,'CONFIRM_PAYMENT',args);assert v['amountMinor']==3000;native(db,buyer,'CONFIRM_PAYMENT',args,deny=True)
 emit({'value':v});end_profile(db,buyer)
 # Lost ACK cannot authorize a second confirmation under a fresh valid scope.
 fresh={**p,'id':str(uuid4()),'session':sha256(str(uuid4()).encode()).hexdigest(),'key':token_bytes(32),'rk':token_bytes(32),'ak':token_bytes(32)}
 insert_profile(db,fresh);profile=fresh;native(db,buyer,'CONFIRM_PAYMENT',args,deny=True);end_profile(db,buyer)
 assert one(db,'SELECT count(*) FROM gramsetu_batch_test_private.payment_confirmation')==1
 assert one(db,'SELECT count(*) FROM marketplace.payments')==0
 # Separate signed worker profile; browser has no access to it. Actual canonical
 # local simulated provider evidence, never a real provider call.
 w=provision(db,finance,'WORKER','CAPTURE',req,scope,slot,scopef,slot2,reviewer,approver,a,internal=True)
 native(db,finance,'CAPTURE',{'amountMinor':6000},deny=True)
 got=native(db,finance,'CAPTURE',{});assert got=={'order':str(a),'amountMinor':3000,'status':'CAPTURED_SIMULATED_TEST_ONLY'}
 native(db,finance,'CAPTURE',{},deny=True);end_profile(db,finance)
 assert one(db,"SELECT count(*) FROM marketplace.payments WHERE order_id=%s AND payment_status='CAPTURED' AND amount=30 AND currency='INR'",a)==1
 assert one(db,"SELECT count(*) FROM marketplace.commercial_capture_journal WHERE amount_minor=3000 AND currency='INR'")==1
 assert one(db,"SELECT count(*) FROM marketplace.payments WHERE order_id=%s",b)==0
 assert one(db,"SELECT count(*) FROM marketplace.commercial_payment_intents WHERE order_id=%s",b)==0
 # Signed owner read with a fresh scoped session. Independent profile targeting
 # the other buyer or sibling rejected before any native mutation.
 last=None
 for _ in range(2):
  p=provision(db,buyer,'BUYER','RECEIPT',req,scope,slot,scopef,slot2,reviewer,approver,a)
  for wrong_actor,wrong_order in ((other,a),(buyer,b)):
   bad={**p,'id':str(uuid4()),'actor':str(wrong_actor),'order':str(wrong_order),'key':token_bytes(32),'rk':token_bytes(32),'ak':token_bytes(32)}
   insert_profile(db,bad);profile=bad;native(db,wrong_actor,'RECEIPT',{},deny=True);profile=p
  args=request(buyer,'RECEIPT');rec=native(db,buyer,'RECEIPT',args);assert rec['captureMinor']==3000 and rec['orderId']==str(a) and rec['testOnly'] is True
  if last is not None:assert rec==last
  last=rec;emit({'value':rec});end_profile(db,buyer)
 assert one(db,'SELECT count(*) FROM marketplace.city_commercial_customer_receipts WHERE order_id=%s',a)==1
 assert one(db,'SELECT count(*) FROM marketplace.city_commercial_customer_receipts WHERE order_id=%s',b)==0
 print('PASS E05 fresh exact accepted-only browser confirm, separately signed mock TEST worker, one canonical capture and two fresh owner identical receipt reads; declined order nonpayable, wrong/replay/revoke denied',file=sys.stderr)
def stage_fulfil(db,buyer,other,seller,counter,sm,cm,approval,req,scope,slot,scopef,slot2,reviewer,approver,a,b):
 global profile
 for mem,operation in ((sm,'PACK'),(cm,'HANDOVER')):
  db.execute("INSERT INTO marketplace.city_commercial_pickup_staff_authorizations(pickup_approval_id,organisation_member_id,operation,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",(approval,mem,operation,sha256(('LOCAL_SYNTHETIC_'+operation).encode()).hexdigest()))
 old=one(db,"SELECT p.proof_sha256 FROM marketplace.assisted_pickup_plans p JOIN marketplace.city_commercial_checkout_orders c ON c.stock_reservation_id=p.stock_reservation_id WHERE c.order_id=%s",a)
 provision(db,seller,'SELLER','PACK',req,scope,slot,scopef,slot2,reviewer,approver,a)
 v=native(db,seller,'READ',request(seller,'READ'));emit({'value':v})
 args=request(seller,'PACK');assert set(args)=={'request','evidence','confirmed'} and args['confirmed'] is True
 native(db,seller,'PACK',{**args,'confirmed':False},deny=True)
 with db.transaction(force_rollback=True):
  db.execute("UPDATE marketplace.city_commercial_pickup_staff_authorizations SET revoked_at=clock_timestamp() WHERE pickup_approval_id=%s AND organisation_member_id=%s AND operation='PACK'",(approval,sm));native(db,seller,'PACK',args,deny=True)
 v=native(db,seller,'PACK',args);assert native(db,seller,'PACK',args)==v
 emit({'value':v});end_profile(db,seller)
 assert one(db,'SELECT order_status FROM marketplace.orders WHERE id=%s',a)=='PACKED'
 p=provision(db,buyer,'BUYER','RECOVER',req,scope,slot,scopef,slot2,reviewer,approver,a)
 v=native(db,buyer,'READ',request(buyer,'READ'));emit({'value':v})
 # Canonical recent reauth server role; independent verifier has authenticated
 # only a generated local fixture credential and exact current actor/session.
 def authorize(user,order,request_id,evidence,verified_at,deny=False,code='42501'):
  try:
   with db.transaction(force_rollback=deny):
    db.execute('RESET ROLE');db.execute('SET SESSION AUTHORIZATION gramsetu_commercial_pickup_reauth_runtime')
    v=one(db,'SELECT gramsetu_pickup_reauth_runtime.authorize_pickup_proof_reissue(%s,%s,%s,%s,%s)',user,order,request_id,evidence,verified_at)
    if deny:raise AssertionError('unexpected reauthorization')
    return v
  except DBError as e:
   if not deny:raise
   assert e.sqlstate==code,(e.sqlstate,e)
  finally:db.execute('SET SESSION AUTHORIZATION postgres');db.execute('RESET ROLE');db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(buyer,))
 def check_creds(v):
  return set(v)=={'order','request','email','password','confirmed'} and v['order']==str(a) and v['confirmed'] is True and secrets.compare_digest(v['email'],'qa-batch-buyer@example.invalid') and secrets.compare_digest(v['password'],os.environ['GS_BATCH_TEST_PASSWORD'])
 bad=request(buyer,'AUTHORIZE_REISSUE');assert not check_creds(bad);bad.clear();emit({'value':{'approved':False}})
 good=request(buyer,'AUTHORIZE_REISSUE');assert check_creds(good);rid=UUID(good['request']);good.clear()
 assert native(db,buyer,'READ',{})['proof_reissue_possible'] is True
 # Before reauth even correctly signed owner request does not rotate.
 native(db,buyer,'REISSUE',{'request':str(rid),'hash':sha256(token_bytes(32)).hexdigest(),'confirmed':True},deny=True)
 ev=sha256(token_bytes(32)+p['session'].encode()+str(rid).encode()).hexdigest();now=datetime.now(timezone.utc)
 authorize(other,a,rid,ev,now,deny=True)
 authorize(buyer,a,rid,ev,now-timedelta(seconds=90),deny=True)
 z=authorize(buyer,a,rid,ev,now);assert z['status']=='AUTHORIZED';assert authorize(buyer,a,rid,ev,now)==z
 authorize(buyer,a,uuid4(),ev,now,deny=True,code='22023')
 db.execute('INSERT INTO gramsetu_batch_test_private.recovery_binding VALUES(%s,%s,%s,%s,%s)',(p['id'],a,rid,p['session'],ev))
 fresh={**p,'id':str(uuid4()),'session':sha256(str(uuid4()).encode()).hexdigest(),'key':token_bytes(32),'rk':token_bytes(32),'ak':token_bytes(32)}
 insert_profile(db,fresh);profile=fresh;native(db,buyer,'REISSUE',{'request':str(rid),'hash':sha256(token_bytes(32)).hexdigest(),'confirmed':True},deny=True);end_profile(db,buyer);profile=p
 emit({'value':{'approved':True,'order':str(a),'request':str(rid)}})
 args=request(buyer,'REISSUE');assert args['request']==str(rid) and args['confirmed'] is True and args['hash']!=old
 native(db,buyer,'REISSUE',{**args,'hash':old},deny=True,code='22023')
 v=native(db,buyer,'REISSUE',args);assert v==str(a) and native(db,buyer,'REISSUE',args)==v
 assert authorize(buyer,a,rid,ev,now)['status']=='CONSUMED'
 emit({'value':v});end_profile(db,buyer)
 fresh_hash=args['hash'];assert one(db,"SELECT marketplace.effective_city_pickup_proof(c.stock_reservation_id,p.proof_sha256) FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.assisted_pickup_plans p ON p.stock_reservation_id=c.stock_reservation_id WHERE c.order_id=%s",a)==fresh_hash!=old
 assert one(db,"SELECT count(*) FROM marketplace.city_commercial_pickup_proof_reissues WHERE order_id=%s",a)==1
 current=provision(db,counter,'COUNTER','HANDOVER',req,scope,slot,scopef,slot2,reviewer,approver,a)
 wrong={**current,'id':str(uuid4()),'actor':str(seller),'key':token_bytes(32),'rk':token_bytes(32),'ak':token_bytes(32)}
 insert_profile(db,wrong);profile=wrong;native(db,seller,'READ',{},deny=True);profile=current
 v=native(db,counter,'READ',request(counter,'READ'));emit({'value':v})
 # Actual old digest from immutable first buyer proof; canonical internal
 # validator denies it without fabricating old raw code or exposing a digest route.
 c= db.execute("SELECT stock_reservation_id,pickup_location_id,customer_profile_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s",(a,)).fetchone()
 with db.transaction(force_rollback=True):
  try:one(db,'SELECT marketplace.complete_assisted_pickup(%s,%s,%s,%s,%s,%s)',uuid4(),*c,counter,old)
  except DBError as e:assert e.sqlstate=='42501'
  else:raise AssertionError('old canonical proof accepted')
 args=request(counter,'HANDOVER');assert set(args)=={'request','rawProof','confirmed'} and args['confirmed'] is True and sha256(args['rawProof'].encode()).hexdigest()==fresh_hash
 native(db,counter,'HANDOVER',{**args,'rawProof':fresh_hash},deny=True)
 with db.transaction(force_rollback=True):
  db.execute("UPDATE marketplace.city_commercial_pickup_staff_authorizations SET revoked_at=clock_timestamp() WHERE pickup_approval_id=%s AND organisation_member_id=%s AND operation='HANDOVER'",(approval,cm));native(db,counter,'HANDOVER',args,deny=True)
 v=native(db,counter,'HANDOVER',args);assert native(db,counter,'HANDOVER',args)==v
 native(db,counter,'HANDOVER',{**args,'request':str(uuid4())},deny=True,code='22023');args.clear()
 emit({'value':v});end_profile(db,counter)
 assert one(db,'SELECT order_status FROM marketplace.orders WHERE id=%s',a)=='DELIVERED'
 assert one(db,'SELECT count(*) FROM marketplace.assisted_pickup_handovers WHERE stock_reservation_id=%s',c[0])==1
 assert one(db,'SELECT count(*) FROM marketplace.city_commercial_pickup_pack_evidence WHERE order_id=%s',a)==1
 assert one(db,"SELECT count(*) FROM marketplace.order_events WHERE order_id=%s AND next_status='DELIVERED'",a)==1
 original=one(db,'SELECT marketplace.city_commercial_customer_receipt_json(r) FROM marketplace.city_commercial_customer_receipts r WHERE order_id=%s',a)
 p=provision(db,buyer,'BUYER','RECEIPT',req,scope,slot,scopef,slot2,reviewer,approver,a)
 rec=native(db,buyer,'RECEIPT',request(buyer,'RECEIPT'));assert rec['captureMinor']==3000 and rec==original;emit({'value':rec});end_profile(db,buyer)
 assert one(db,'SELECT count(*) FROM marketplace.city_commercial_customer_receipts WHERE order_id=%s',a)==1
 print('PASS E05 actual canonical PACK, recent independent TEST reauth, owner browser-generated new proof, old effective digest denied, independent counter HANDOVER, immutable owner payment receipt and one delivered event',file=sys.stderr)
def stage_quality(db,buyer,seller,counter,req,scope,slot,scopef,slot2,reviewer,approver,a,rid):
 global profile
 src=db.execute("SELECT o.seller_organisation_id,l.organisation_id,rr.receiving_location_id,rr.quarantine_lot_id FROM marketplace.returns r JOIN marketplace.orders o ON o.id=r.order_id JOIN marketplace.return_receipts rr ON rr.return_id=r.id JOIN marketplace.inventory_locations l ON l.id=rr.receiving_location_id WHERE r.id=%s",(rid,)).fetchone()
 seller_org,site_org,site,qlot=src;inspector,quality_review=uuid4(),uuid4()
 db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s),(%s)',(inspector,quality_review))
 mem=one(db,"INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'INVENTORY_OPERATOR','ACTIVE') RETURNING id",site_org,inspector)
 qmem=one(db,"INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'ADMIN','ACTIVE') RETURNING id",seller_org,quality_review)
 db.execute('INSERT INTO marketplace.return_inspector_site_assignments(location_id,organisation_member_id) VALUES(%s,%s)',(site,mem))
 p=provision(db,quality_review,'QUALITY_REVIEWER','QUALITY_HOLD',req,scope,slot,scopef,slot2,reviewer,approver,a,internal=True,return_id=rid)
 holdargs={'decision':'HOLD','evidence':sha256(b'LOCAL_SYNTHETIC_DISTINCT_QUALITY_REVIEW_HOLD').hexdigest()}
 native(db,quality_review,'QUALITY_HOLD',holdargs,deny=True);end_profile(db,quality_review)
 p=provision(db,inspector,'QUALITY_INSPECTOR','QUALITY_INSPECT',req,scope,slot,scopef,slot2,reviewer,approver,a,internal=True,return_id=rid)
 args={'condition':'FAIL','evidence':sha256(b'LOCAL_SYNTHETIC_WRONG_ITEM_INSPECTION_FAIL').hexdigest()}
 native(db,inspector,'QUALITY_INSPECT',{**args,'condition':'PASS'},deny=True)
 wrong={**p,'id':str(uuid4()),'actor':str(counter),'key':token_bytes(32),'rk':token_bytes(32),'ak':token_bytes(32)}
 insert_profile(db,wrong);profile=wrong;native(db,counter,'QUALITY_INSPECT',args,deny=True);profile=p
 with db.transaction(force_rollback=True):
  db.execute('UPDATE marketplace.return_inspector_site_assignments SET revoked_at=clock_timestamp() WHERE location_id=%s AND organisation_member_id=%s',(site,mem));native(db,inspector,'QUALITY_INSPECT',args,deny=True)
 v=native(db,inspector,'QUALITY_INSPECT',args);assert v=={'returnId':str(rid),'condition':'FAIL'} and native(db,inspector,'QUALITY_INSPECT',args)==v;end_profile(db,inspector)
 # Test canonical RESTOCK_ELIGIBLE with explicitly verified synthetic policy,
 # still denied after actual FAIL; no policy survives this negative branch.
 with db.transaction(force_rollback=True):
  sku=one(db,'SELECT product_sku_id FROM marketplace.inventory_lots WHERE id=%s',qlot)
  db.execute("INSERT INTO marketplace.return_restock_policies VALUES(%s,'QA-NEGATIVE',true,'VERIFIED')",(sku,))
  try:one(db,'SELECT marketplace.record_return_disposition(%s,%s,%s,%s)',rid,quality_review,'RESTOCK_ELIGIBLE',holdargs['evidence'])
  except DBError as e:assert e.sqlstate=='55000'
  else:raise AssertionError('failed wrong item unexpectedly dispositioned for restock')
 p=provision(db,quality_review,'QUALITY_REVIEWER','QUALITY_HOLD',req,scope,slot,scopef,slot2,reviewer,approver,a,internal=True,return_id=rid)
 native(db,quality_review,'QUALITY_HOLD',{**holdargs,'decision':'RESTOCK_ELIGIBLE'},deny=True)
 with db.transaction(force_rollback=True):
  db.execute("UPDATE marketplace.organisation_members SET membership_status='SUSPENDED' WHERE id=%s",(qmem,));native(db,quality_review,'QUALITY_HOLD',holdargs,deny=True)
 v=native(db,quality_review,'QUALITY_HOLD',holdargs);assert v=={'returnId':str(rid),'decision':'HOLD'} and native(db,quality_review,'QUALITY_HOLD',holdargs)==v;end_profile(db,quality_review)
 assert db.execute("SELECT i.condition_result,d.decision,i.inspector_user_id<>d.reviewer_user_id FROM marketplace.return_inspections i JOIN marketplace.return_dispositions d ON d.return_id=i.return_id WHERE i.return_id=%s",(rid,)).fetchone()==('FAIL','HOLD',True)
 assert db.execute("SELECT quantity_available,lot_status FROM marketplace.inventory_lots WHERE id=%s",(qlot,)).fetchone()==(0,'QUARANTINE')
 print('PASS E05 separate scoped native synthetic failed quality inspection and independent HOLD; eligible-restock denied',file=sys.stderr)
def stage_support_open(db,buyer,seller,req,scope,slot,scopef,slot2,reviewer,approver,a,rid):
 global profile
 support,assigner=uuid4(),uuid4();db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s),(%s)',(support,assigner))
 for uid,role in ((support,'SUPPORT'),(assigner,'OPERATIONS_ADMIN')):db.execute('INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,%s)',(uid,role))
 db.execute("INSERT INTO marketplace.city_commercial_support_policies VALUES('test',true,%s,clock_timestamp(),NULL)",(sha256(b'LOCAL_SYNTHETIC_SUPPORT_POLICY').hexdigest(),))
 sr=uuid4();p=provision(db,buyer,'BUYER','SUPPORT_OPEN',req,scope,slot,scopef,slot2,reviewer,approver,a,return_id=rid,support_request=sr)
 v=native(db,buyer,'READ',request(buyer,'READ'));emit({'value':v})
 args=request(buyer,'SUPPORT_OPEN');native(db,buyer,'SUPPORT_OPEN',{**args,'confirmed':False},deny=True)
 v=native(db,buyer,'SUPPORT_OPEN',args);assert native(db,buyer,'SUPPORT_OPEN',args)==v and v['status']=='OPEN';ticket=UUID(v['ticketId']);emit({'value':v});end_profile(db,buyer)
 p=provision(db,assigner,'OPS','SUPPORT_ASSIGN',req,scope,slot,scopef,slot2,reviewer,approver,a,return_id=rid,ticket=ticket,support_request=sr,assignee=support)
 v=native(db,assigner,'READ',request(assigner,'READ'));emit({'value':v})
 args=request(assigner,'SUPPORT_ASSIGN');native(db,assigner,'SUPPORT_ASSIGN',{**args,'assignee':str(seller)},deny=True)
 v=native(db,assigner,'SUPPORT_ASSIGN',args);assert native(db,assigner,'SUPPORT_ASSIGN',args)==v;emit({'value':v});end_profile(db,assigner)
 p=provision(db,support,'SUPPORT','SUPPORT_START',req,scope,slot,scopef,slot2,reviewer,approver,a,return_id=rid,ticket=ticket,support_request=sr)
 v=native(db,support,'READ',request(support,'READ'));emit({'value':v});args=request(support,'SUPPORT_START')
 native(db,support,'SUPPORT_START',{**args,'revision':0},deny=True)
 with db.transaction(force_rollback=True):
  db.execute("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='SUPPORT'",(support,));native(db,support,'SUPPORT_START',args,deny=True)
 v=native(db,support,'SUPPORT_START',args);assert native(db,support,'SUPPORT_START',args)==v;emit({'value':v});end_profile(db,support)
 assert one(db,"SELECT ticket_status FROM marketplace.support_tickets WHERE id=%s",ticket)=='IN_PROGRESS'
 return ticket,sr,support
def stage_support_close(db,buyer,other,seller,req,scope,slot,scopef,slot2,reviewer,approver,a,rid,ticket,sr,support):
 global profile
 for actor,role,op in ((support,'SUPPORT','SUPPORT_RESOLVE'),(buyer,'BUYER','SUPPORT_CLOSE')):
  p=provision(db,actor,role,op,req,scope,slot,scopef,slot2,reviewer,approver,a,return_id=rid,ticket=ticket,support_request=sr)
  v=native(db,actor,'READ',request(actor,'READ'));emit({'value':v});args=request(actor,op)
  native(db,actor,op,{**args,'confirmed':False},deny=True)
  v=native(db,actor,op,args);assert native(db,actor,op,args)==v;emit({'value':v});end_profile(db,actor)
 p=provision(db,buyer,'BUYER','SUPPORT_STATUS',req,scope,slot,scopef,slot2,reviewer,approver,a,return_id=rid,ticket=ticket,support_request=sr)
 for foreign in (other,seller):
  bad={**p,'id':str(uuid4()),'actor':str(foreign),'key':token_bytes(32),'rk':token_bytes(32),'ak':token_bytes(32)}
  insert_profile(db,bad);profile=bad;native(db,foreign,'READ',{},deny=True);profile=p
 v=native(db,buyer,'READ',request(buyer,'READ'));assert v['status']=='CLOSED' and v['revision']==4 and v['refundMinor']==3000 and v['originalPickupRefundMinor']==500 and v['returnCollectionFeeMinor']==0 and v['quarantine']=='HOLD';emit({'value':v});end_profile(db,buyer)
 assert one(db,'SELECT count(*) FROM marketplace.city_commercial_support_events WHERE ticket_id=%s',ticket)==5
 assert one(db,"SELECT count(*) FROM marketplace.city_commercial_support_cases WHERE ticket_id=%s AND owner_user_id=%s AND order_id=%s AND category='RETURN'",ticket,buyer,a)==1
 assert one(db,"SELECT ticket_status FROM marketplace.support_tickets WHERE id=%s",ticket)=='CLOSED'
 print('PASS E05 owner wrong-item complaint, independent Ops assignment/support review, actual refund/quality remedy linked and owner closed; no photo or extra money',file=sys.stderr)
def stage_returns(db,buyer,other,seller,counter,finance,sm,cm,approval,merchant,req,scope,slot,scopef,slot2,reviewer,approver,a,b):
 global profile
 for mem,operation in ((sm,'REVIEW'),(cm,'RECEIVE')):
  db.execute("INSERT INTO marketplace.city_commercial_return_staff_authorizations(pickup_approval_id,organisation_member_id,operation,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",(approval,mem,operation,sha256(('LOCAL_SYNTHETIC_RETURN_'+operation).encode()).hexdigest()))
 db.execute("INSERT INTO marketplace.city_commercial_refund_release_policies(merchant_account_id,evidence_sha256,finance_reviewer_id,ops_approver_id,approved_at,valid_until,enabled) VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day',true)",(merchant,sha256(b'LOCAL_SYNTHETIC_REFUND_POLICY').hexdigest(),finance,approver))
 rid=uuid4();p=provision(db,buyer,'BUYER','RETURN_REQUEST',req,scope,slot,scopef,slot2,reviewer,approver,a,return_id=rid)
 v=native(db,buyer,'READ',request(buyer,'READ'));emit({'value':v})
 args=request(buyer,'RETURN_REQUEST')
 for bad in ({**args,'quantity':2},{**args,'confirmed':False},{**args,'returnId':str(uuid4())},{**args,'returnCollectionFeeMinor':500}):native(db,buyer,'RETURN_REQUEST',bad,deny=True)
 v=native(db,buyer,'RETURN_REQUEST',args);assert native(db,buyer,'RETURN_REQUEST',args)==v;emit({'value':v});end_profile(db,buyer)
 assert one(db,'SELECT return_status FROM marketplace.returns WHERE id=%s',rid)=='REQUESTED'
 for actor,role,op,mem,nativeop in ((seller,'SELLER','RETURN_REVIEW',sm,'REVIEW'),(counter,'COUNTER','RETURN_RECEIVE',cm,'RECEIVE')):
  p=provision(db,actor,role,op,req,scope,slot,scopef,slot2,reviewer,approver,a,return_id=rid)
  v=native(db,actor,'READ',request(actor,'READ'));emit({'value':v})
  args=request(actor,op)
  for bad in ({**args,'quantity':2},{**args,'confirmed':False},{**args,'returnId':str(uuid4())}):native(db,actor,op,bad,deny=True)
  with db.transaction(force_rollback=True):
   db.execute("UPDATE marketplace.city_commercial_return_staff_authorizations SET revoked_at=clock_timestamp() WHERE pickup_approval_id=%s AND organisation_member_id=%s AND operation=%s",(approval,mem,nativeop));native(db,actor,op,args,deny=True)
  v=native(db,actor,op,args);assert native(db,actor,op,args)==v;emit({'value':v});end_profile(db,actor)
 assert one(db,'SELECT return_status FROM marketplace.returns WHERE id=%s',rid)=='RECEIVED'
 fee_facts=db.execute("SELECT pol.return_collection_fee_minor,pol.pickup_fee_refund_rule,pol.recorded_at<=co.created_at,co.amount_minor,o.delivery_fee*100,rq.reason_code,att.physical_condition FROM marketplace.city_commercial_return_requests rq JOIN marketplace.city_commercial_return_policies pol ON pol.id=rq.policy_id JOIN marketplace.returns r ON r.id=rq.return_id JOIN marketplace.city_commercial_checkout_orders co ON co.order_id=r.order_id JOIN marketplace.orders o ON o.id=co.order_id JOIN marketplace.city_commercial_return_receipt_attestations att ON att.return_id=r.id WHERE r.id=%s",(rid,)).fetchone()
 assert fee_facts==(0,'ON_FULL_ORDER_RETURN',True,3000,500,'WRONG_ITEM','WRONG_ITEM')
 assert one(db,'SELECT count(*) FROM marketplace.payments WHERE order_id=%s',a)==1
 stage_quality(db,buyer,seller,counter,req,scope,slot,scopef,slot2,reviewer,approver,a,rid)
 ticket,sr,support=stage_support_open(db,buyer,seller,req,scope,slot,scopef,slot2,reviewer,approver,a,rid)
 qlot=one(db,'SELECT quarantine_lot_id FROM marketplace.return_receipts WHERE return_id=%s',rid)
 assert db.execute("SELECT quantity_received,quantity_available,lot_status FROM marketplace.inventory_lots WHERE id=%s",(qlot,)).fetchone()==(1,0,'QUARANTINE')
 with db.transaction(force_rollback=True):
  try:db.execute("UPDATE marketplace.inventory_lots SET lot_status='AVAILABLE',quantity_available=1 WHERE id=%s",(qlot,))
  except DBError as e:assert e.sqlstate=='55000'
  else:raise AssertionError('unexpected saleable returned item')
 # Distinct synthetic current Finance worker, cannot run before explicit approval.
 worker=uuid4();db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s)',(worker,));db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'FINANCE')",(worker,))
 provision(db,worker,'WORKER','REFUND_WORKER',req,scope,slot,scopef,slot2,reviewer,approver,a,internal=True,return_id=rid)
 native(db,worker,'REFUND_WORKER',{},deny=True);end_profile(db,worker)
 p=provision(db,finance,'FINANCE','REFUND_FINANCE',req,scope,slot,scopef,slot2,reviewer,approver,a,return_id=rid)
 v=native(db,finance,'READ',request(finance,'READ'));emit({'value':v})
 args=request(finance,'REFUND_FINANCE')
 for bad in ({**args,'amountMinor':2500},{**args,'amountMinor':3500},{**args,'confirmed':False},{**args,'returnId':str(uuid4())}):native(db,finance,'REFUND_FINANCE',bad,deny=True)
 v=native(db,finance,'REFUND_FINANCE',args);assert native(db,finance,'REFUND_FINANCE',args)==v
 native(db,finance,'REFUND_FINANCE',{**args,'request':str(uuid4())},deny=True,code='P0001')
 emit({'value':v});end_profile(db,finance)
 # Owner sees pending exact return, not invented success before worker.
 p=provision(db,buyer,'BUYER','RETURN_STATUS',req,scope,slot,scopef,slot2,reviewer,approver,a,return_id=rid)
 v=native(db,buyer,'READ',request(buyer,'READ'));assert v['status']=='RECEIVED' and v['refundState']=='FINANCE_CONFIRMATION_PENDING';emit({'value':v});end_profile(db,buyer)
 # Same Finance approver cannot independently run refund. Exact separately
 # signed current worker can run only the approved original method.
 provision(db,finance,'WORKER','REFUND_WORKER',req,scope,slot,scopef,slot2,reviewer,approver,a,internal=True,return_id=rid);native(db,finance,'REFUND_WORKER',{},deny=True);end_profile(db,finance)
 provision(db,worker,'WORKER','REFUND_WORKER',req,scope,slot,scopef,slot2,reviewer,approver,a,internal=True,return_id=rid)
 native(db,worker,'REFUND_WORKER',{'amountMinor':3000},deny=True)
 v=native(db,worker,'REFUND_WORKER',{});assert v=={'returnId':str(rid),'status':'REFUNDED_SIMULATED_TEST_ONLY','amountMinor':3000}
 native(db,worker,'REFUND_WORKER',{},deny=True);end_profile(db,worker)
 assert one(db,'SELECT return_status FROM marketplace.returns WHERE id=%s',rid)=='CLOSED'
 assert one(db,"SELECT count(*) FROM marketplace.refunds WHERE order_id=%s AND amount=30 AND refund_status='REFUNDED'",a)==1
 assert one(db,"SELECT count(*) FROM marketplace.commercial_refund_journal WHERE amount_minor=3000 AND currency='INR'")==1
 assert one(db,'SELECT count(*) FROM marketplace.city_commercial_refund_intents WHERE return_id=%s AND amount_minor=3000 AND pickup_fee_minor=500',rid)==1
 assert one(db,'SELECT count(*) FROM marketplace.payments WHERE order_id=%s',a)==1
 assert one(db,'SELECT count(*) FROM marketplace.orders')==2
 print('PASS Q98 synthetic zero buyer reverse fee, actual full original INR30 including INR5 checkout pickup fee, no additional buyer payment/order; Q101 supplier responsibility and cost ledger unproved',file=sys.stderr)
 assert one(db,"SELECT count(*) FROM marketplace.payments WHERE order_id=%s AND amount=30 AND payment_status='REFUNDED'",a)==1
 assert one(db,"SELECT sum(j.amount_minor) FROM marketplace.commercial_capture_journal j JOIN marketplace.payments p ON p.id=j.payment_id WHERE p.order_id=%s",a)-one(db,"SELECT sum(j.amount_minor) FROM marketplace.commercial_refund_journal j JOIN marketplace.refunds f ON f.id=j.refund_id WHERE f.order_id=%s",a)==0
 assert db.execute("SELECT quantity_available,lot_status FROM marketplace.inventory_lots WHERE id=%s",(qlot,)).fetchone()==(0,'QUARANTINE')
 assert one(db,"SELECT count(*) FROM marketplace.returns WHERE order_id=%s",b)==0 and one(db,"SELECT count(*) FROM marketplace.refunds WHERE order_id=%s",b)==0
 stage_support_close(db,buyer,other,seller,req,scope,slot,scopef,slot2,reviewer,approver,a,rid,ticket,sr,support)
 assert one(db,"SELECT count(*) FROM marketplace.city_commercial_support_cases WHERE order_id=%s",b)==0
 assert one(db,"SELECT count(*) FROM marketplace.refunds WHERE order_id=%s",a)==1
 p=provision(db,buyer,'BUYER','RETURN_STATUS',req,scope,slot,scopef,slot2,reviewer,approver,a,return_id=rid)
 for wrong_actor,wrong_order in ((other,a),(buyer,b)):
  bad={**p,'id':str(uuid4()),'actor':str(wrong_actor),'order':str(wrong_order),'key':token_bytes(32),'rk':token_bytes(32),'ak':token_bytes(32)}
  insert_profile(db,bad);profile=bad;native(db,wrong_actor,'READ',{},deny=True);profile=p
 v=native(db,buyer,'READ',request(buyer,'READ'));assert v['status']=='CLOSED' and v['refundState']=='REFUNDED_VERIFIED' and v['refundMinor']==3000 and v['originalPickupRefundMinor']==500 and v['returnCollectionFeeMinor']==0;emit({'value':v});end_profile(db,buyer)
 original=one(db,'SELECT marketplace.city_commercial_customer_receipt_json(r) FROM marketplace.city_commercial_customer_receipts r WHERE order_id=%s',a)
 p=provision(db,buyer,'BUYER','RECEIPT',req,scope,slot,scopef,slot2,reviewer,approver,a)
 rec=native(db,buyer,'RECEIPT',request(buyer,'RECEIPT'));assert rec==original and rec['captureMinor']==3000;emit({'value':rec});end_profile(db,buyer)
 print('PASS E05 actual one returned pack with separately reviewed/quarantined receipt; Finance-approved original method simulated INR30 full refund including original INR5 pickup fee, zero buyer return fee, immutable INR30 receipt, rejected sibling untouched',file=sys.stderr)
def stage_accounting(db,buyer,other,seller,producer,counter,second_seller,finance,ops,scope,slot,merchant,account,a,b):
 # Do not insert historical beneficiary contract, pretend fee, PSP settlement,
 # bank statement, allocation or payout. Existing canonical read-only lane.
 def restore():
  db.execute('RESET SESSION AUTHORIZATION');db.execute('SET SESSION AUTHORIZATION postgres');db.execute('RESET ROLE')
 restore()
 cap=db.execute("SELECT p.id,j.payment_event_id,j.amount_minor,j.currency,i.merchant_account_id,j.credit_account FROM marketplace.payments p JOIN marketplace.commercial_payment_intents i ON i.payment_id=p.id JOIN marketplace.commercial_capture_journal j ON j.payment_id=p.id WHERE p.order_id=%s AND p.payment_status='REFUNDED'",(a,)).fetchone()
 assert cap[2:]==(3000,'INR',merchant,'ORDER_FUNDS_PENDING_ALLOCATION')
 refund=db.execute("SELECT f.payment_id,j.capture_event_id,j.amount_minor,j.currency,i.merchant_account_id FROM marketplace.refunds f JOIN marketplace.commercial_refund_journal j ON j.refund_id=f.id JOIN marketplace.city_commercial_refund_intents i ON i.refund_id=f.id WHERE f.order_id=%s AND f.refund_status='REFUNDED'",(a,)).fetchone()
 assert refund==(cap[0],cap[1],3000,'INR',merchant) and cap[2]-refund[2]==0
 assert one(db,"SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=%s",cap[0])==1
 assert one(db,"SELECT count(*) FROM marketplace.commercial_refund_journal WHERE capture_event_id=%s",cap[1])==1
 assert one(db,"SELECT count(*) FROM marketplace.payments WHERE order_id=%s",b)==0
 assert one(db,"SELECT count(*) FROM marketplace.refunds WHERE order_id=%s",b)==0
 assert one(db,"SELECT count(*) FROM marketplace.city_commercial_settlement_contracts WHERE offer_scope_id=%s",scope)==0
 assert one(db,"SELECT marketplace.city_commercial_settlement_contract_current_for_sale(c.offer_scope_id,c.created_at) FROM marketplace.city_commercial_checkout_orders c WHERE c.order_id=%s",a) is False
 assert one(db,"SELECT marketplace.city_commercial_settlement_allocation_current(%s)",a) is False
 assert one(db,"SELECT marketplace.city_commercial_settlement_allocation_current(%s)",b) is False
 tables=['city_commercial_settlement_review_packets','city_commercial_settlement_review_packet_bindings','city_commercial_settlement_ops_review_packets','city_commercial_settlement_batches','city_commercial_settlement_allocations','city_commercial_settlement_confirmations','city_commercial_settlement_postings']
 assert all(one(db,'SELECT count(*) FROM marketplace.'+t)==0 for t in tables)
 # Canonical fee invalid without actual fee evidence, not a made-up zero fee.
 with db.transaction(force_rollback=True):
  try:one(db,"SELECT marketplace.city_commercial_settlement_calculation(%s,NULL,NULL)",a)
  except DBError as e:assert e.sqlstate=='P0001' and str(e)=='commercial_settlement_fee_invalid'
  else:raise AssertionError('missing fee unexpectedly allocates')
 # Current independent Finance/Ops canonical packet list empty. Missing packet
 # cannot prepare/confirm a bank allocation, no fabricated reference.
 for uid,action in ((finance,'prepare'),(ops,'confirm')):
  try:
   db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(uid,));db.execute('SET LOCAL ROLE authenticated')
   v=one(db,"SELECT marketplace.list_my_city_commercial_settlement_packets('test',20)")
   assert v['mode']=='test' and v['actorId']==str(uid) and v['rows']==[]
   with db.transaction(force_rollback=True):
    try:one(db,'SELECT marketplace.'+action+"_my_city_commercial_settlement_packet(%s,'test',true)",uuid4())
    except DBError as e:assert e.sqlstate=='42501'
    else:raise AssertionError('unissued review packet accepted')
  finally:restore()
 # Existing canonical 0229 signed proof (not a new financial projector).
 lane='gs_test_commercial_statement_read';key=token_bytes(32);rv,ap=uuid4(),uuid4();rkey,akey=token_bytes(32),token_bytes(32);rk,ak=uuid4(),uuid4()
 actors=[buyer,other,seller,producer,counter,second_seller,finance]
 for uid in actors:db.execute('UPDATE neon_auth."user" SET "emailVerified"=true,email=%s WHERE id=%s',('qa-'+str(uid)+'@example.test',uid))
 for uid,role,kid,k in ((rv,'VERIFIER',rk,rkey),(ap,'OPERATIONS_ADMIN',ak,akey)):
  db.execute('INSERT INTO neon_auth."user"(id,"emailVerified",email) VALUES(%s,true,%s)',(uid,'qa-'+str(uid)+'@example.test'))
  db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role,granted_at) VALUES(%s,%s,clock_timestamp()-interval '1 minute')",(uid,role))
  db.execute("INSERT INTO gramsetu_test_private.authority_keys VALUES(%s,%s,%s,decode(%s,'hex'),clock_timestamp()-interval '1 minute',clock_timestamp()+interval '10 minutes')",(kid,uid,role,k.hex()))
 def call(sql,args=()):
  try:
   with db.transaction():
    db.execute('RESET ROLE');db.execute('SET SESSION AUTHORIZATION '+lane)
    return one(db,sql,*args)
  finally:restore()
 def deny_call(sql,args=()):
  try:call(sql,args)
  except DBError as e:assert e.sqlstate in ('42501','P0002')
  else:raise AssertionError('unexpected statement raw entry')
 deny_call('SELECT gramsetu_statement_runtime.challenge()')
 for t in ('marketplace.city_commercial_settlement_allocations','marketplace.city_commercial_settlement_postings','marketplace.commercial_refund_journal','gramsetu_statement_private.keys'):
  deny_call('SELECT * FROM '+t)
 deny_call("SELECT gramsetu_refund_runtime.claim(%s,%s,'test')",(uuid4(),account))
 assert one(db,"SELECT rolcanlogin OR rolinherit OR rolbypassrls OR rolsuper FROM pg_roles WHERE rolname=%s",lane) is False
 digest=lambda v:sha256(v.encode()).hexdigest()
 pid=uuid4();now=int(time.time());db_name=one(db,'SELECT current_database()')
 pin=dict(key_id='qa-batch-statement-key',transport_review_sha256=digest('exact local statement transport'),role_review_sha256=digest('exact local statement role'),allowlist_sha256=one(db,'SELECT gramsetu_actor_private.effective_allowlist_sha(%s)',lane),key_sha256=sha256(key).hexdigest(),actors=[str(x) for x in actors])
 assert pin['allowlist_sha256']=='e745865e707ccc305ba9b946c7073a9338b6ae7000943753e771426b81998cf3'
 manifest=dict(mode='test',profile_id=str(pid),project='synthetic-local',branch='br-localfixture',database=db_name,hostname='ep-localreview.c-5.ap-southeast-1.aws.neon.tech',origin='https://gs-batch-review.invalid',auth_issuer='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech',auth_audience='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech',auth_base='https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech/'+db_name+'/auth',source_sha='b9c11cf26ae57739cb928cbacc5754c87ca0b3be',archive_sha256='94683e2b7876dd2fcfadfebe2118165d0e7246670d8ba4d3e388e9b3f05f14d9',deployment_id='dpl_LOCALBATCHACCOUNTING',backend_binding_sha256='e492a99d12318a7df1da931169fd393259e648dfc61e32ec70d7d9e8e4b64993',offer_scope_id=str(scope),pickup_slot_id=str(slot),merchant_account_id=str(merchant),provider_account_id=account,max_quantity=1,valid_from=now,valid_until=now+180,lanes={lane:pin})
 canonical=one(db,'SELECT gramsetu_actor_private.canonical_arg(%s::jsonb)',Jsonb(manifest));ph=digest(canonical);msg='GS-TEST-PROFILE-v1|'+ph+'|'+str(rk)+'|'+str(ak)
 macs=[hmac_new(k,msg.encode(),'sha256').hexdigest() for k in (rkey,akey)]
 db.execute('INSERT INTO gramsetu_test_private.profiles VALUES(%s,%s,%s,%s,%s,%s,%s)',(pid,Jsonb(manifest),ph,rk,ak,*macs))
 db.execute("INSERT INTO gramsetu_statement_private.keys VALUES(%s,decode(%s,'hex'))",(pid,key.hex()))
 session=digest('independent current synthetic statement session')
 def statement(uid,role,*,sid=session,wrong=False,expired=False,offset=0):
  try:
   with db.transaction():
    db.execute('RESET ROLE');db.execute('SET SESSION AUTHORIZATION '+lane)
    ch=one(db,'SELECT gramsetu_statement_runtime.challenge()');assert ch['test_profile_sha256']==ph;expiry=int(time.time())+(0 if expired else 15)
    msg='|'.join(map(str,['GS-TEST-STATEMENT-v1',ph,lane,ch['key_id'],ch['transport_review_sha256'],ch['role_review_sha256'],ch['allowlist_sha256'],ch['xid'],ch['pid'],sid,uid,role,offset,expiry]))
    mac='0'*64 if wrong else hmac_new(key,msg.encode(),'sha256').hexdigest()
    v=one(db,'SELECT gramsetu_statement_runtime.list_statements(%s,%s,%s,%s,%s,%s)',uid,sid,role,offset,expiry,mac);assert v['authorized'] is True and v['userId']==str(uid) and v['sessionSha256']==sid and v['role']==role
    z=v['result'];assert z['testOnly'] is True and z['payoutsEnabled'] is False
    assert all(x['paidBySystem'] is False for x in z['rows']+z['wholesale'])
    assert str(a) not in str(z) and str(b) not in str(z)
    return z
  finally:restore()
 def reject(uid,role,**kw):
  try:statement(uid,role,**kw)
  except DBError as e:assert e.sqlstate in ('42501','P0002')
  else:raise AssertionError('unexpected signed statement scope')
 own=statement(seller,'SELLER');counterrow=statement(counter,'COUNTER');prod=statement(producer,'PRODUCER')
 for record,kind in [(own,'SELLER_PAYABLE'),(counterrow,'COUNTER_PAYABLE')]:
  assert len(record['rows'])==1;row=record['rows'][0]
  assert set(row)=={'label','kind','state','amountMinor','currency','reviewCurrent','paidBySystem'} and row['kind']==kind and row['state']=='AWAITING_ALLOCATION' and row['amountMinor'] is None and row['reviewCurrent'] is False and row['currency']=='INR'
 assert len(prod['rows'])==1 and prod['rows'][0]['kind']=='PRODUCER_NO_DIRECT_ALLOCATION' and prod['rows'][0]['state']=='NO_DIRECT_PRODUCER_ALLOCATION' and prod['rows'][0]['amountMinor'] is None
 assert counterrow['wholesale']==[] and prod['wholesale']==[]
 # Earlier separate synthetic title purchase is historical wholesale evidence,
 # never a retail liability or proof paid by system.
 assert all(x['kind']=='SUPPLIER_PAID_EVIDENCE' and x['paidBySystem'] is False for x in own['wholesale'])
 for uid,role in ((finance,'FINANCE'),(second_seller,'SELLER'),(counter,'FRANCHISE'),(other,'SELLER'),(buyer,'SELLER'),(seller,'COUNTER')):
  z=statement(uid,role);assert z['rows']==[] and z['wholesale']==[]
 reject(other,'FINANCE');reject(uuid4(),'SELLER');reject(seller,'SELLER',wrong=True);reject(seller,'SELLER',expired=True);reject(seller,'SELLER',offset=1)
 assert statement(seller,'SELLER')==own
 assert statement(seller,'SELLER',sid=digest('fresh current synthetic session'))['rows'][0]['label']!=own['rows'][0]['label']
 with db.transaction(force_rollback=True):
  db.execute("UPDATE marketplace.organisation_members SET membership_status='SUSPENDED' WHERE user_id=%s",(seller,));assert statement(seller,'SELLER')['rows']==[]
 with db.transaction(force_rollback=True):
  db.execute("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='FINANCE'",(finance,));reject(finance,'FINANCE')
 db.execute('INSERT INTO gramsetu_test_private.profile_revocations(profile_id) VALUES(%s)',(pid,));reject(seller,'SELLER')
 # Owner original immutable receipt remains exact after all held finance reads.
 prior=one(db,'SELECT marketplace.city_commercial_customer_receipt_json(r) FROM marketplace.city_commercial_customer_receipts r WHERE order_id=%s',a)
 db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(buyer,));db.execute('SET LOCAL ROLE authenticated')
 try:rec=one(db,'SELECT marketplace.read_my_city_commercial_customer_receipt(%s)',a);assert rec==prior and rec['captureMinor']==3000
 finally:restore()
 assert all(one(db,'SELECT count(*) FROM marketplace.'+t)==0 for t in tables)
 assert one(db,"SELECT count(*) FROM marketplace.returns WHERE order_id=%s AND return_status='CLOSED'",a)==1
 assert one(db,"SELECT count(*) FROM marketplace.support_tickets WHERE order_id=%s AND ticket_status='CLOSED'",a)==1
 assert one(db,"SELECT count(*) FROM marketplace.return_receipts rr JOIN marketplace.returns r ON r.id=rr.return_id JOIN marketplace.inventory_lots q ON q.id=rr.quarantine_lot_id JOIN marketplace.return_dispositions d ON d.return_id=r.id WHERE r.order_id=%s AND q.lot_status='QUARANTINE' AND q.quantity_available=0 AND d.decision='HOLD'",a)==1
 print('PASS E05/E07/E09 exact canonical capture INR30/full refund INR30, zero gross pending allocation; no historical contract or genuine fee/bank packet; actual signed 0229 beneficiary hold null amounts, independent Finance/Ops empty, no entitlement/payout/settlement, immutable owner receipt',file=sys.stderr)
src=(P.parent/'0246-fixture.py').read_bytes();assert sha256(src).hexdigest()=='2840f84cb7cfcb5f224995c3501d9134e3eadba121f1ab44c1646f0e3e856c3a'
s=src.decode()
old="actor(buyer);result=val(batch,(req,Jsonb(entries)));assert result==val(batch,(req,Jsonb(list(reversed(entries)))))"
assert s.count(old)==1;s=s.replace(old,"actor(buyer);result,entries=stage_submit(db,buyer,req,scope,slot,scope_f,slot2,verifier,ops,q1,q2);actor(buyer);assert result==val(batch,(req,Jsonb(list(reversed(entries)))))")
old="accept_request=uuid4();assert val(accept,(a,accept_request))==a;assert val(accept,(a,accept_request))==a"
assert s.count(old)==1;s=s.replace(old,"v,accept_request=stage_seller(db,f['seller_user'],'ACCEPT',req,scope,slot,scope_f,slot2,verifier,ops,a);assert v==str(a);actor(f['seller_user']);assert val(accept,(a,accept_request))==a")
old="        before_pay=snapshot()"
assert s.count(old)==1;s=s.replace(old,old+"""
        before_read=stage_status(db,buyer,req,scope,slot,scope_f,slot2,verifier,ops);trusted()
        assert before_read['receipt']==result and {x['order_status'] for x in before_read['orders']}=={'SELLER_ACCEPTED','ORDER_CREATED'}
""")
old="            got=call(gb,staff,b,rr);assert got=={'status':'SELLER_REJECTED','orderId':str(b),'releasedQuantity':1}"
assert s.count(old)==1;s=s.replace(old,"            got,rr=stage_seller(db,staff,'DECLINE_READ',req,scope,slot,scope_f,slot2,verifier,ops,b,call,gb,sess);trusted();assert got=={'status':'SELLER_REJECTED','orderId':str(b),'releasedQuantity':1}")
old="            after_decline=snapshot()"
assert s.count(old)==1;s=s.replace(old,old+"""
            after_read=stage_status(db,buyer,req,scope,slot,scope_f,slot2,verifier,ops);trusted()
            assert after_read['receipt']==before_read['receipt'] and {x['order_status'] for x in after_read['orders']}=={'SELLER_ACCEPTED','SELLER_REJECTED'}
            with db.transaction(force_rollback=True):
                approved=val('SELECT marketplace.commercial_gateway_claim_intent(%s,%s,%s,%s)',(buyer,a,account,'test'));assert approved['amountMinor']==3000
            assert snapshot()==after_decline
            with db.transaction(force_rollback=True):
                stage_pay_and_receipt(db,buyer,other,finance,req,scope,slot,scope_f,slot2,verifier,ops,a,b)
                stage_fulfil(db,buyer,other,f['seller_user'],f['counter_user'],f['seller_member'],f['counter_member'],site_approval,req,scope,slot,scope_f,slot2,verifier,ops,a,b)
                stage_returns(db,buyer,other,f['seller_user'],f['counter_user'],finance,f['seller_member'],f['counter_member'],site_approval,merchant,req,scope,slot,scope_f,slot2,verifier,ops,a,b)
                stage_accounting(db,buyer,other,f['seller_user'],f['producer_user'],f['counter_user'],staff,finance,ops,scope,slot,merchant,account,a,b)
                trusted()
                assert status(b)=='SELLER_REJECTED' and hold(b)==(True,False)
                assert hold(a)==(False,True) and status(a)=='RETURN_REQUESTED'
                assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(lot,))==0 and val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(child,))==1
                assert val("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",(slot,))==0 and val("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",(slot2,))==1
            assert snapshot()==after_decline
""")
namespace={'stage_submit':stage_submit,'stage_seller':stage_seller,'stage_status':stage_status,'stage_pay_and_receipt':stage_pay_and_receipt,'stage_fulfil':stage_fulfil,'stage_returns':stage_returns,'stage_accounting':stage_accounting}
exec(compile(s,'exact-0246-signed-rich-batch','exec'),namespace)
db=DB()
try:
 with redirect_stdout(sys.stderr):
    namespace['exercise_city_commercial_pickup_batch'](db)
    for t in ['marketplace.orders','marketplace.payments','marketplace.commercial_payment_intents','gramsetu_decline_private.decisions','gramsetu_batch_test_private.profile','gramsetu_batch_test_private.payment_confirmation','gramsetu_batch_test_private.recovery_binding','gramsetu_batch_test_private.v3_dispatch','marketplace.city_commercial_customer_receipts','marketplace.commercial_capture_journal','marketplace.city_commercial_pickup_reissue_authorizations','marketplace.city_commercial_pickup_proof_reissues','marketplace.city_commercial_pickup_pack_evidence','marketplace.assisted_pickup_handovers','marketplace.returns','marketplace.return_receipts','marketplace.refunds','marketplace.commercial_refund_journal','marketplace.city_commercial_return_policies','marketplace.return_inspections','marketplace.return_dispositions','marketplace.city_commercial_support_cases','marketplace.city_commercial_support_events','marketplace.support_tickets','gramsetu_test_private.profiles','gramsetu_statement_private.keys','marketplace.city_commercial_settlement_batches','marketplace.city_commercial_settlement_allocations','marketplace.city_commercial_settlement_confirmations','marketplace.city_commercial_settlement_postings']:
        assert db.execute('SELECT count(*) FROM '+t).fetchone()[0]==0
 emit({'done':True,'rolledBack':True})
finally:db.close()
