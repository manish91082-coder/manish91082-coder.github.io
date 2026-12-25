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
def emit(v):print(json.dumps(v,default=str,ensure_ascii=False),file=sys.__stdout__,flush=True)
def one(db,s,*a):return db.execute(s,a).fetchone()[0]
def request(actor,op):
 v=json.loads(sys.stdin.readline());assert set(v)=={'actor','op','args'} and v['actor']==str(actor) and v['op']==op;return v['args']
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
def provision(db,actor,role,operation,batchreq,scope,slot,scopef,slot2,reviewer,approver,order=None,session=None,internal=False):
 global profile
 db.execute('RESET ROLE');k=token_bytes(32)
 p=dict(id=str(uuid4()),actor=str(actor),session=session or sha256(str(uuid4()).encode()).hexdigest(),role=role,operation=operation,batchRequest=str(batchreq),scopeA=str(scope),slotA=str(slot),scopeB=str(scopef),slotB=str(slot2),order=str(order) if order else None,source='9e09d43b3932da65853ca69e2947e06b1b4fbe9f',archive='aec49d5a82cf121977018ef67bcb91f29ee28e0b8da317354bb2093a3771f828',runtime='27607affc37471217e5a57de6c6ed1750061c62336f91f611fb2528f564e6bee',manifest='a7849fd0dbfa2ff7de3bd33037fc7ec162599bd70dcbcf0a22a025a935f9d129',origin='https://gs-batch-review.invalid',db=one(db,'SELECT current_database()'),reviewer=str(reviewer),approver=str(approver),expiry=int(time.time())+180,key=k,rk=token_bytes(32),ak=token_bytes(32))
 insert_profile(db,p);profile=p
 lane='gs_test_batch_'+role.lower();assert not one(db,"SELECT rolcanlogin OR rolinherit OR rolbypassrls OR rolsuper FROM pg_roles WHERE rolname=%s",lane);assert not one(db,"SELECT has_table_privilege(%s,'marketplace.city_commercial_pickup_batches','SELECT,INSERT,UPDATE,DELETE')",lane);assert not one(db,"SELECT has_function_privilege(%s,'marketplace.submit_my_city_commercial_pickup_batch(uuid,jsonb,boolean)','EXECUTE')",lane)
 op='QUOTE' if operation=='SUBMIT' else 'RECEIPT' if operation=='RECEIPT' else 'CAPTURE' if internal else 'READ'
 for kw in ({'wrong':True},{'expired':True},{'session':'a'*64},{'other_lane':True}):native(db,actor,op,{},deny=True,**kw)
 if operation not in ('CAPTURE','RECEIPT'):
  n=uuid4();native(db,actor,op,{},nonce=n);native(db,actor,op,{},nonce=n,deny=True)
 if operation=='STATUS':
  wrong={**p,'id':str(uuid4()),'slotA':p['slotB'],'slotB':p['slotA'],'key':token_bytes(32),'rk':token_bytes(32),'ak':token_bytes(32)}
  insert_profile(db,wrong);profile=wrong;native(db,actor,'READ',{},deny=True);profile=p
  print('PASS independently signed swapped exact slot owner read denied',file=sys.stderr)

 if not internal:emit({'stage':{k:p[k] for k in ('actor','role','operation','batchRequest','scopeA','slotA','scopeB','slotB','order','runtime','manifest','session') }|{'profile':p['id']}})
 return p
def end_profile(db,actor):
 global profile
 db.execute('RESET ROLE');db.execute('INSERT INTO gramsetu_batch_test_private.revocation VALUES(%s)',(profile['id'],));native(db,actor,'READ',{},deny=True);profile=None
def stage_submit(db,buyer,req,scope,slot,scopef,slot2,reviewer,approver,q1,q2):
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
                trusted()
                assert status(b)=='SELLER_REJECTED' and hold(b)==(True,False)
                assert hold(a)==(False,True) and status(a)=='DELIVERED'
                assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(lot,))==0 and val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(child,))==1
                assert val("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",(slot,))==0 and val("SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s",(slot2,))==1
            assert snapshot()==after_decline
""")
namespace={'stage_submit':stage_submit,'stage_seller':stage_seller,'stage_status':stage_status,'stage_pay_and_receipt':stage_pay_and_receipt,'stage_fulfil':stage_fulfil}
exec(compile(s,'exact-0246-signed-rich-batch','exec'),namespace)
db=DB()
try:
 with redirect_stdout(sys.stderr):
    namespace['exercise_city_commercial_pickup_batch'](db)
    for t in ['marketplace.orders','marketplace.payments','marketplace.commercial_payment_intents','gramsetu_decline_private.decisions','gramsetu_batch_test_private.profile','gramsetu_batch_test_private.payment_confirmation','gramsetu_batch_test_private.recovery_binding','marketplace.city_commercial_customer_receipts','marketplace.commercial_capture_journal','marketplace.city_commercial_pickup_reissue_authorizations','marketplace.city_commercial_pickup_proof_reissues','marketplace.city_commercial_pickup_pack_evidence','marketplace.assisted_pickup_handovers']:
        assert db.execute('SELECT count(*) FROM '+t).fetchone()[0]==0
 emit({'done':True,'rolledBack':True})
finally:db.close()
