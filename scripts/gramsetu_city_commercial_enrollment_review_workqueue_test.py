"""Actual disposable canonical review/bind/activate, assigned staff only."""
from uuid import uuid4,UUID
from psycopg.types.json import Jsonb
import psycopg
from gramsetu_city_commercial_fixture import city_commercial_fixture

def exercise_city_commercial_enrollment_review_workqueue(db):
 def v(sql,args=()):return db.execute(sql,args).fetchone()[0]
 def actor(u=None):
  db.execute("RESET ROLE");db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(u) if u else '',))
  if u:db.execute("SET LOCAL ROLE authenticated")
 def deny(sql,args):
  with db.transaction(force_rollback=True):
   try:v(sql,args)
   except psycopg.Error:pass
   else:raise AssertionError("unexpected allowed")
 with city_commercial_fixture(db) as f:
  applicant=uuid4();foreign_verifier=uuid4();foreign_ops=uuid4()
  for u in [applicant,foreign_verifier,foreign_ops]:db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s)',(u,))
  db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'VERIFIER'),(%s,'OPERATIONS_ADMIN')",(foreign_verifier,foreign_ops))
  policy=db.execute("SELECT id,terms_sha256,privacy_sha256,privacy_version FROM marketplace.city_commercial_enrollment_policies WHERE id=%s",(f['seller_policy'],)).fetchone()
  payload=v("SELECT intake_payload FROM marketplace.registration_intakes WHERE id=%s",(f['seller_intake'],))
  consent={"privacy_notice_version":policy[3],"application_processing":True,"accuracy_declaration":True,"approval_boundary_acknowledged":True}
  actor(applicant);eid=v("SELECT marketplace.submit_city_commercial_enrollment('SELLER',%s,%s,%s,%s,%s,%s,true)",(*policy[:3],Jsonb(payload),Jsonb(consent),uuid4()));actor()
  manifest=v("INSERT INTO marketplace.city_commercial_evidence_manifests(enrollment_id,manifest_sha256,private_storage_reference,expires_at) VALUES(%s,repeat('a',64),%s,clock_timestamp()+interval '1 day') RETURNING id",(eid,uuid4()))
  q="SELECT marketplace.list_my_city_commercial_enrollment_review_work(30)"
  action="SELECT marketplace.act_my_city_commercial_enrollment_review(%s,%s,%s,true)"
  actor(f['verifier']);assert v(q)==[];actor()
  aid=v("INSERT INTO marketplace.city_commercial_enrollment_review_assignments(enrollment_id,evidence_manifest_id,reviewer_id,operations_id,private_review_evidence_sha256,expires_at) VALUES(%s,%s,%s,%s,repeat('b',64),clock_timestamp()+interval '1 day') RETURNING id",(eid,manifest,f['verifier'],f['ops']))
  for u in (applicant,foreign_verifier,foreign_ops,f['buyer_user']):
   actor(u);assert v(q)==[];deny(action,(aid,uuid4(),'ATTEST'));deny("SELECT count(*) FROM marketplace.city_commercial_enrollment_review_assignments",())
  actor(f['ops']);assert not v(q)[0]['can_bind'];deny(action,(aid,uuid4(),'ATTEST'))
  actor(f['verifier']);row=v(q)[0];assert row['can_attest'] and not row['can_bind'];assert not set(row)&{'manifest_sha256','private_storage_reference','applicant_id','identity_manifest_sha256','private_review_evidence_sha256'}
  deny(action,(aid,uuid4(),'BIND_PENDING'));req=uuid4();assert v(action,(aid,req,'ATTEST'))['status']=='ATTESTED';assert v(action,(aid,req,'ATTEST'))['status']=='ATTESTED'
  actor(f['ops']);assert v(q)[0]['can_bind'];req=uuid4();assert v(action,(aid,req,'BIND_PENDING'))['status']=='PENDING_ROLE';assert v(action,(aid,req,'BIND_PENDING'))['status']=='PENDING_ROLE';assert not v(q)[0]['can_activate'];deny(action,(aid,uuid4(),'ACTIVATE'))
  actor()
  db.execute("INSERT INTO marketplace.city_commercial_identity_proofs(enrollment_id,verified_user_id,identity_manifest_sha256,private_identity_reference,verified_at,expires_at) VALUES(%s,%s,repeat('c',64),%s,clock_timestamp(),clock_timestamp()+interval '1 day')",(eid,applicant,uuid4()))
  site=payload["operating_site"]
  db.execute("INSERT INTO marketplace.city_commercial_activation_site_reviews(enrollment_id,evidence_manifest_id,verifier_id,site_evidence_sha256,site_name,state,district,village,pincode,verified_at,expires_at) VALUES(%s,%s,%s,repeat('d',64),%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day')",(eid,manifest,f['verifier'],site['site_name'],site['state'],site['district'],site['village'],site['pincode']))
  actor(f['ops']);assert v(q)[0]['can_activate'];req=uuid4();assert v(action,(aid,req,'ACTIVATE'))=={'assignment_id':str(aid),'enrollment_id':str(eid),'action':'ACTIVATE','status':'VERIFIED_CAPABILITY','sale_ready':False};assert v(action,(aid,req,'ACTIVATE'))['status']=='VERIFIED_CAPABILITY';assert v(q)[0]['capability_current'];actor()
  assert v("SELECT count(*) FROM marketplace.inventory_lots")==0 and v("SELECT count(*) FROM marketplace.orders")==0 and v("SELECT count(*) FROM marketplace.payments")==0
  db.execute("UPDATE marketplace.city_commercial_enrollment_review_assignments SET revoked_at=clock_timestamp() WHERE id=%s",(aid,));actor(f['ops']);assert v(q)==[];deny(action,(aid,req,'ACTIVATE'));actor()
 print("PASS exact assigned reviewer/Ops, trusted evidence, pending and active canonical seller, replay, foreign/revoked denial, no stock/orders/payments")
