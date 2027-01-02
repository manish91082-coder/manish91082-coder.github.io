"""Existing signed native fixture, one additive TEST slot reader callback."""
import sys,os,json,pathlib,hashlib,hmac,time
from uuid import UUID,uuid4
root=pathlib.Path(os.environ['GS_REVIEW_REPO']).resolve()
review_dir=root/'scripts/gramsetu-commercial-payment/actor-runtime-review'
sys.path[:0]=[str(review_dir),str(review_dir/'increment-0213-0214')]
from review_bridge import DB
from review_local_errors import DBError
lane='gs_test_commercial_slot_reader'
key=bytes.fromhex('77'*32)
dig=lambda s:hashlib.sha256(s.encode()).hexdigest()
mac=lambda k,msg:hmac.new(k,msg.encode(),'sha256').hexdigest()
def hook(db,pid,ph,buyer,other,sign_v,manifest,ak,scope,other_scope,slot,lot,initial,before_counts):
 val=lambda q,*a:db.execute(q,a).fetchone()[0]
 sid=dig('slot exact session');pin='456001';expires=int(time.time())+120
 db.execute("INSERT INTO gramsetu_slot_reader_private.keys VALUES(%s,decode(%s,'hex'))",(pid,key.hex()))
 def admission(actor,session,wrong=False):
  msg='|'.join(['GS-TEST-SLOT-ADMISSION-v1',ph,str(actor),session,str(scope),pin,str(slot),str(expires)])
  db.execute('INSERT INTO gramsetu_slot_reader_private.admissions VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s)',(pid,actor,session,scope,pin,slot,expires,'0'*64 if wrong else mac(ak[0],msg),mac(ak[1],msg)))
 admission(buyer,sid);admission(sign_v,dig('role session'));admission(buyer,dig('bad admission'),wrong=True)
 def read(actor=buyer,session=sid,offer=scope,pincode=pin,sl=slot,expired=False,forged=False,role=lane):
  try:
   with db.transaction():
    db.execute('SET SESSION AUTHORIZATION '+role)
    c=val('SELECT gramsetu_slot_reader_runtime.challenge()')
    assert c['test_profile_sha256']==ph
    exp=int(time.time())+(0 if expired else 15)
    msg='|'.join(['GS-TEST-SLOT-READER-v1',ph,lane,c['key_id'],c['transport_review_sha256'],c['role_review_sha256'],c['allowlist_sha256'],c['xid'],str(c['pid']),session,str(actor),str(offer),pincode,str(sl),str(exp)])
    return val('SELECT gramsetu_slot_reader_runtime.list_slots(%s,%s,%s,%s,%s,%s,%s)',actor,session,offer,pincode,sl,exp,'0'*64 if forged else mac(key,msg))
  finally:db.execute('RESET SESSION AUTHORIZATION');db.execute('SET SESSION AUTHORIZATION postgres');db.execute('RESET ROLE')
 def deny(**kw):
  try:read(**kw)
  except DBError as e:assert e.sqlstate in ('42501','P0002'),e
  else:raise AssertionError('unexpected slot admission')
 before_claim=val("SELECT current_setting('request.jwt.claim.sub',true)")
 got=read();assert len(got)==1 and set(got[0])=={'slot_id','opens_at','closes_at'} and got[0]['slot_id']==str(slot),got
 assert val("SELECT current_setting('request.jwt.claim.sub',true)")==before_claim
 deny(actor=other);deny(actor=sign_v,session=dig('role session'));deny(session=dig('wrong'));deny(session=dig('bad admission'));deny(offer=other_scope);deny(pincode='456003');deny(sl=uuid4());deny(expired=True);deny(forged=True);deny(role='authenticated')
 for sql,arg in [
 ("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s",lot),
 ("UPDATE marketplace.assisted_pickup_slots SET slot_status='CLOSED' WHERE id=%s",slot),
 ("UPDATE marketplace.assisted_pickup_slots SET remaining_capacity=0 WHERE id=%s",slot),
 ("UPDATE marketplace.assisted_pickup_slots SET opens_at=clock_timestamp()-interval '1 day',closes_at=clock_timestamp()-interval '1 minute' WHERE id=%s",slot),
 ]:
  with db.transaction(force_rollback=True):
   db.execute(sql,(arg,));assert read()==[],sql
 with db.transaction(force_rollback=True):
  db.execute('INSERT INTO gramsetu_slot_reader_private.revocations VALUES(%s,%s,%s)',(pid,buyer,sid));deny()
 with db.transaction(force_rollback=True):
  db.execute("INSERT INTO gramsetu_test_private.profile_revocations(profile_id) VALUES(%s)",(pid,));deny()
 assert before_counts()==initial and read()==got
 print('PASS exact signed TEST slots: canonical 0155 actual projection, dual-reviewed session, wrong actor/role/PIN/scope/slot/session/MAC/expiry, recalled/closed/full/expired slot, session/profile revocation denied; no canonical stock/orders/ledger writes')
source=review_dir/'increment-0233/native_preview.py'
orig=source.read_bytes();assert hashlib.sha256(orig).hexdigest()=='5b9813c8c47d83191f8e38072fc18c013ba127ff09381a6748ff5aea954b83c5'
# Add an independently signed lane to synthetic manifest; preserve original
# fixture logic and original 0233 lane. Include reviewer in lane only to test
# mandatory current buyer role guard rather than stop at actor allowlist.
marker="        ph=insert_profile(manifest)\n"
insert="        manifest['lanes']['gs_test_commercial_slot_reader']=dict(key_id='qa-slot-reader-key',transport_review_sha256=dig('slot transport'),role_review_sha256=dig('slot role'),allowlist_sha256=val('SELECT gramsetu_actor_private.effective_allowlist_sha(%s)',('gs_test_commercial_slot_reader',)),key_sha256=sha256(bytes.fromhex('77'*32)).hexdigest(),actors=[str(buyer),str(sign_v)])\n"
assert orig.decode().count(marker)==1
patched=orig.decode().replace(marker,insert+marker)
marker2="        assert review(action='APPLY',handle=bx['handle'],quote_hash=bx['quoteHash'])['selected']==bx\n"
assert patched.count(marker2)==1
patched=patched.replace(marker2,marker2+"        hook(db,pid,ph,buyer,other,sign_v,manifest,ak,a['scope'],b['scope'],slot,a['lot'],initial,before_counts)\n")
namespace={'hook':hook};exec(compile(patched,str(source),'exec'),namespace)
db=DB()
try:
 namespace['exercise_preview'](db)
 assert db.execute('SELECT count(*) FROM gramsetu_test_private.profiles').fetchone()[0]==0
 assert db.execute('SELECT count(*) FROM gramsetu_slot_reader_private.admissions').fetchone()[0]==0
 assert db.execute('SELECT count(*) FROM marketplace.orders').fetchone()[0]==0
finally:db.close()
