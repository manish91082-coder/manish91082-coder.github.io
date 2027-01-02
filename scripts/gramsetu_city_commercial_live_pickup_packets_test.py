"""Actual private packet validation using disposable canonical pickup/return records.
LIVE cannot activate in this DB; original authenticated TEST flows stay valid.
"""
from uuid import uuid4
from hashlib import sha256
import psycopg

def exercise_city_commercial_live_pickup_packets(db, order, ret):
 def run(s,*a):return db.execute(s,a)
 def one(s,*a):return run(s,*a).fetchone()[0]
 def reject(code,s,*a):
  with db.transaction(force_rollback=True):
   try:run(s,*a)
   except psycopg.Error as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
   else:raise AssertionError('unexpected packet acceptance')
 digest=sha256(b'synthetic physical reviewed packet').hexdigest()
 run('RESET ROLE')
 assert one('SELECT mode FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s',order)=='test'
 buyer=one('SELECT p.user_id FROM marketplace.customer_profiles p JOIN marketplace.city_commercial_checkout_orders c ON c.customer_profile_id=p.id WHERE c.order_id=%s',order)
 pack=run('SELECT actor_user_id,staff_authorization_id FROM marketplace.city_commercial_pickup_pack_evidence WHERE order_id=%s',order).fetchone()
 review=run('SELECT reviewer_user_id,staff_authorization_id FROM marketplace.city_commercial_return_reviews WHERE return_id=%s',ret).fetchone()
 receipt=run('SELECT receiver_user_id,staff_authorization_id FROM marketplace.city_commercial_return_receipt_attestations WHERE return_id=%s',ret).fetchone()
 assert pack and review and receipt
 reviewer=uuid4();fin=uuid4()
 for who,role in [(reviewer,'OPERATIONS_ADMIN'),(fin,'FINANCE')]:
  run('INSERT INTO neon_auth."user"(id) VALUES(%s)',who);run('INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,%s)',who,role)
 check='SELECT marketplace.require_city_commercial_pickup_action_packet(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)'
 stages=[(None,'PACK',pack[0],pack[1],None,1,None,None),
 (ret,'RETURN_REVIEW',review[0],None,review[1],1,None,None),
 (ret,'RETURN_RECEIPT',receipt[0],None,receipt[1],1,'WRONG_ITEM',None),
 (ret,'RETURN_REFUND',fin,None,None,1,None,2500)]
 insert="""INSERT INTO marketplace.city_commercial_live_pickup_action_packets(id,order_id,return_id,operation,actor_id,pack_staff_id,return_staff_id,quantity,physical_condition,amount_minor,evidence_sha256,reviewer_id,private_reviewed_evidence_reference,reviewed_at,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp()-interval '2 hours',clock_timestamp()+interval '1 hour')"""
 for r,op,a,ps,rs,qty,cond,amt in stages:
  p=uuid4();args=(p,order,r,op,a,ps,rs,qty,cond,amt,digest)
  reject('42501',check,*args)
  run(insert,*args,reviewer,uuid4())
  run(check,*args)
  for i,bad in [(1,uuid4()),(2,uuid4()),(3,'WRONG_STAGE'),(4,buyer),(7,2),(10,'f'*64)]:
   wrong=list(args);wrong[i]=bad;reject('42501',check,*wrong)
  if cond:
   wrong=list(args);wrong[8]='INTACT';reject('42501',check,*wrong)
  if amt:
   wrong=list(args);wrong[9]=1;reject('42501',check,*wrong)
  reject('55000','UPDATE marketplace.city_commercial_live_pickup_action_packets SET evidence_sha256=%s WHERE id=%s','e'*64,p)
  run('SELECT set_config(\'request.jwt.claim.sub\',%s,true)',str(a));run('SET LOCAL ROLE authenticated')
  reject('42501',check,*args)
  reject('42501','SELECT id FROM marketplace.city_commercial_live_pickup_action_packets')
  run('RESET ROLE')
  with db.transaction(force_rollback=True):
   run('UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s',reviewer)
   reject('42501',check,*args)
  run('INSERT INTO marketplace.city_commercial_live_pickup_packet_revocations(packet_id,reason_sha256) VALUES(%s,%s)',p,digest)
  reject('42501',check,*args)
  p2=uuid4();args2=(p2,*args[1:]);run(insert.replace("clock_timestamp()+interval '1 hour'","clock_timestamp()-interval '1 hour'"),*args2,reviewer,uuid4());reject('42501',check,*args2)
 assert one("SELECT count(*) FROM pg_trigger WHERE tgname IN('live_pickup_pack_packet','live_pickup_return_review_packet','live_pickup_return_receipt_packet','live_pickup_return_refund_packet') AND tgenabled='O'")==4
 assert one('SELECT count(*) FROM marketplace.city_commercial_return_receipt_attestations WHERE return_id=%s',ret)==1
 assert one("SELECT count(*) FROM marketplace.return_receipts WHERE return_id=%s",ret)==1
 print('PASS 0198 actual canonical TEST pickup/return remains valid; independent private PACK/REVIEW/RECEIPT/REFUND packet exact binding, wrong stage/actor/qty/digest/condition/amount, access, immutable, expiry, revocation/role-loss denied; four canonical append gates installed; LIVE not activated')
