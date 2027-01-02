"""Exact disposable cash return, explicit canonical refund denial, separate private TEST review."""
from pathlib import Path
from hashlib import sha256
from uuid import uuid4
import sys,types
P=Path(__file__).resolve().parent
for folder in [P.parent/'increment-0219',P.parent/'increment-0215-0217',P.parent/'increment-0213-0214',P.parent]:sys.path.append(str(folder))
from review_bridge import DB
from review_local_errors import DBError
from gramsetu_city_commercial_return_test import exercise_city_commercial_return
def digest(s):return sha256(('synthetic cash review '+s).encode()).hexdigest()
def pinned(p,h):
 b=p.read_bytes();assert sha256(b).hexdigest()==h,p.name;return b.decode()
def inspect_refund(db,f,prepared):
 def run(s,*a):return db.execute(s,a)
 def one(s,*a):return run(s,*a).fetchone()[0]
 def actor(uid):run('RESET ROLE');run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid))
 def deny(code,s,*a):
  with db.transaction(force_rollback=True):
   try:one(s,*a)
   except DBError as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
   else:raise AssertionError('unsafe cash refund review allowed')
 o=f['order'];rid=one('SELECT id FROM marketplace.city_commercial_center_cash_liability_receipts WHERE order_id=%s',o)
 pid=one('SELECT payment_id FROM marketplace.city_commercial_center_cash_liability_receipts WHERE id=%s',rid)
 pol=prepared['policy'];finance=prepared['finance'];member=one('SELECT receiver_member_id FROM marketplace.city_commercial_center_cash_policies WHERE id=%s',pol)
 receiver=one('SELECT user_id FROM marketplace.organisation_members WHERE id=%s',member)
 ret=exercise_city_commercial_return(db,dict(order=o,buyer=f['buyer'],seller=f['seller_actor'],counter=f['counter_actor'],outsider=f['other'],approval=f['approval'],scope=f['scope'],policy=one('SELECT id FROM marketplace.city_commercial_return_policies WHERE offer_scope_id=%s',f['scope']),seller_member=f['seller_member'],counter_member=f['counter_member']))
 run('RESET ROLE')
 deny('55000',"INSERT INTO marketplace.refunds(payment_id,order_id,amount,idempotency_key) VALUES(%s,%s,25,%s) RETURNING id",pid,o,str(uuid4()))
 assert one('SELECT count(*) FROM marketplace.refunds WHERE order_id=%s',o)==0
 assert one('SELECT gs_cash_refund_review.expected(%s,%s)',ret,rid)==2500
 apply='SELECT gs_cash_refund_review.apply(%s,%s,%s,%s,true)'
 actor(receiver);deny('42501',apply,ret,uuid4(),2500,digest('absent'))
 identity='SELECT gs_cash_refund_review.record_identity(%s,%s,%s,%s,%s,%s,true)'
 prepare='SELECT gs_cash_refund_review.prepare(%s,%s,%s,%s,true)'
 ih=digest('explicit TEST identity inspection');ah=digest('separate TEST authorization')
 ops=prepared['ops']
 actor(finance);deny('42501',identity,ret,rid,f['buyer'],member,ih,600)
 actor(ops);deny('42501',identity,ret,rid,f['other'],member,ih,600)
 deny('42501',identity,ret,uuid4(),f['buyer'],member,ih,600)
 deny('42501',identity,ret,rid,f['buyer'],member,ih,901)
 with db.transaction(force_rollback=True):
  assert str(one(identity,ret,rid,f['buyer'],member,ih,1))==str(ret)
  run('SELECT pg_sleep(1.1)')
  actor(finance);deny('42501',prepare,ret,ih,ah,2500)
 actor(ops);assert str(one(identity,ret,rid,f['buyer'],member,ih,600))==str(ret)
 deny('42501',prepare,ret,ih,ah,2500)
 actor(finance);deny('42501',prepare,ret,ih,ah,3000)
 assert str(one(prepare,ret,ih,ah,2500))==str(ret)
 deny('42501',apply,ret,uuid4(),2500,digest('same actor'))
 actor(f['other']);deny('42501',apply,ret,uuid4(),2500,digest('outsider'))
 actor(receiver);deny('22023',apply,ret,uuid4(),3000,digest('over'))
 with db.transaction(force_rollback=True):
  run("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='FINANCE'",finance)
  deny('42501',apply,ret,uuid4(),2500,digest('finance revoked'))
 with db.transaction(force_rollback=True):
  run("UPDATE marketplace.city_commercial_center_cash_policies SET enabled=false,revoked_at=clock_timestamp() WHERE id=%s",pol)
  deny('42501',apply,ret,uuid4(),2500,digest('policy revoked'))
 with db.transaction(force_rollback=True):
  run('INSERT INTO gs_cash_refund_review.revocation VALUES(%s,%s)',ret,digest('revocation'))
  deny('42501',apply,ret,uuid4(),2500,digest('revoked'))
 req=uuid4();e=digest('synthetic disbursement evidence')
 assert one(apply,ret,req,2500,e)==one(apply,ret,req,2500,e)
 deny('22023',apply,ret,uuid4(),2500,e)
 deny('22023',apply,ret,req,2500,digest('changed'))
 read='SELECT gs_cash_refund_review.read_receipt(%s)'
 actor(f['other']);assert one(read,ret) is None
 actor(f['buyer']);v=one(read,ret);assert v['amount_minor']==2500 and v['test_only'] and not v['real_cash'] and v['status']=='SYNTHETIC_DISBURSEMENT_RECORDED'
 with db.transaction(force_rollback=True):
  run('INSERT INTO gs_cash_refund_review.revocation VALUES(%s,%s)',ret,digest('after disbursement'))
  assert one(read,ret)==v
  actor(receiver);deny('42501',apply,ret,req,2500,e)
 actor(receiver)
 assert one('SELECT count(*) FROM gs_cash_refund_review.disbursement WHERE return_id=%s',ret)==1
 assert one("SELECT sum(CASE side WHEN 'DEBIT' THEN amount_minor ELSE -amount_minor END) FROM gs_cash_refund_review.postings WHERE return_id=%s",ret)==0
 assert one('SELECT payment_status FROM marketplace.payments WHERE id=%s',pid)=='CAPTURED'
 assert one('SELECT count(*) FROM marketplace.refunds WHERE order_id=%s',o)==0
 print('PASS Q48 exact cash return quarantine, canonical refund denied, separate private synthetic claim/disbursement replay/amount/revocation and balanced review-only postings; no payment or canonical refund')
cash=P.parent/'increment-0213-0214/gramsetu_city_commercial_center_cash_packet_test.py'
body=pinned(cash,'af6f3efcd41e425d6982e2a1ff3f3fdb4eb665fb9dbaf361579a058f83313ed0')
old="    exercise_city_commercial_cash_liability_receipt(db,f,prepared)"
assert body.count(old)==1
body=body.replace(old,old+"\n    with db.transaction(force_rollback=True):inspect_refund(db,f,prepared)")
mod=types.ModuleType('gramsetu_city_commercial_center_cash_packet_test');mod.__file__=str(cash);mod.__dict__.update(inspect_refund=inspect_refund)
exec(compile(body,str(cash),'exec'),mod.__dict__);sys.modules[mod.__name__]=mod
p=P.parent/'increment-0219/gramsetu_city_commercial_franchise_owned_retail_test.py'
body=pinned(p,'d7959dbafdd74514444c456541b5925aa1609f33de37f0b144c5173aa1f0f13f')
mark="        assert val('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',(scope,)) is False\n"
assert body.count(mark)==1
body=body.replace(mark,mark+"""
        db.execute(\"INSERT INTO marketplace.city_commercial_return_policies(offer_scope_id,terms_sha256,general_days,wrong_damaged_days,return_collection_fee_minor,pickup_fee_refund_rule,approval_evidence_sha256,verified_by,approved_by,verified_at,approved_at,valid_until) SELECT id,terms_sha256,3,7,0,'NONE',%s,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day' FROM marketplace.city_commercial_offer_scopes WHERE id=%s\",(digest('QA cash return policy'),verifier,ops,scope))
""")
ns={};exec(compile(body,str(p),'exec'),ns)
db=DB()
try:
 ns['exercise_city_commercial_franchise_owned_retail'](db)
 assert db.execute('SELECT count(*) FROM gs_cash_refund_review.disbursement',()).fetchone()[0]==0
 assert db.execute('SELECT count(*) FROM marketplace.orders',()).fetchone()[0]==0
 print('PASS Q48 full isolated rollback')
finally:db.close()
