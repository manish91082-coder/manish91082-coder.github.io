"""Disposable-only exact current public projection and grievance receipt regression."""
from uuid import uuid4
from review_local_errors import DBError

def exercise_city_commercial_public_disclosure(db,f,scope,expected_price=2500):
 def v(sql,params=()):return db.execute(sql,params).fetchone()[0]
 def role(user=None,anonymous=False):
  db.execute("RESET ROLE");db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(user) if user else '',))
  if user:db.execute("SET LOCAL ROLE authenticated")
  elif anonymous:db.execute("SET LOCAL ROLE anonymous")
 def deny(sql,args=()):
  with db.transaction(force_rollback=True):
   try:v(sql,args)
   except DBError:pass
   else:raise AssertionError("unexpected permission")
 with db.transaction(force_rollback=True):
  role(anonymous=True);assert v("SELECT marketplace.read_city_commercial_public_entity()") is None
  assert v("SELECT marketplace.read_city_commercial_public_offer_disclosure(%s)",(scope,)) is None
  deny("SELECT count(*) FROM marketplace.city_commercial_public_entities");role()
  officer=uuid4();db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s)',(officer,));db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'SUPPORT')",(officer,))
  e=v("""INSERT INTO marketplace.city_commercial_public_entities(mode,legal_name,headquarters,branches_public_text,website,customer_care_email,customer_care_landline,customer_care_mobile,grievance_officer_user_id,grievance_name,grievance_designation,grievance_email,grievance_landline,grievance_mobile,ranking_explanation,dark_pattern_audit_certificate_sha256,dark_pattern_audit_valid_until,nch_partnership_evidence_sha256,public_release_evidence_sha256,verified_by,approved_by,verified_at,approved_at,valid_until)
  VALUES('test','QA legal entity','QA public premises','QA none other','https://qa.invalid','public@qa.invalid','000000','000001',%s,'QA officer','QA grievance officer','grievance@qa.invalid','000002','000003','QA relevance only',repeat('a',64),clock_timestamp()+interval '1 day',repeat('b',64),repeat('c',64),%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id""",(officer,f['verifier'],f['ops']))
  d=v("""INSERT INTO marketplace.city_commercial_public_offer_disclosures(offer_scope_id,entity_id,seller_id,seller_legal_name,seller_registered,seller_geographic_address,seller_branches_public_text,seller_website_public_text,seller_email,seller_customer_care,seller_grievance_name,seller_grievance_designation,seller_grievance_contact,public_business_registration_review,country_of_origin,return_refund_exchange_text,warranty_guarantee_text,delivery_shipment_text,return_shipping_cost_text,payment_methods_security_fees_text,cancellation_chargeback_text,payment_provider_public_contact,best_before_or_use_before_text,other_mandatory_notices_text,terms_sha256,public_release_evidence_sha256,verified_by,approved_by,verified_at,approved_at,valid_until)
  SELECT id,%s,%s,'QA public seller',true,'QA business premises','QA none other','QA no website','public-seller@qa.invalid','000004','QA seller officer','QA officer','000005','QA reviewed not applicable','India','QA return terms','QA warranty terms','QA pickup terms','QA reviewed cost','QA sandbox only','QA cancellation','QA provider contact','QA nonfood reviewed','QA notices',terms_sha256,repeat('d',64),%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day' FROM marketplace.city_commercial_offer_scopes WHERE id=%s RETURNING id""",(e,f['seller_org'],f['verifier'],f['ops'],scope))
  from gramsetu_city_commercial_live_receipt_readback_test import exercise_city_commercial_live_receipt_readback
  with db.transaction(force_rollback=True):
   exercise_city_commercial_live_receipt_readback(db,f,scope,d)
  role()
  role(anonymous=True);entity=v("SELECT marketplace.read_city_commercial_public_entity()");assert entity['legal_name']=='QA legal entity' and not set(entity)&{'grievance_officer_user_id','nch_partnership_evidence_sha256','verified_by','id'}
  offer=v("SELECT marketplace.read_city_commercial_public_offer_disclosure(%s)",(scope,));assert offer['seller_legal_name']=='QA public seller' and offer['country_of_origin']=='India' and offer['unit_price_minor']==expected_price and not set(offer)&{'seller_id','entity_id','public_release_evidence_sha256','verified_by','terms_sha256'}
  assert v("SELECT marketplace.read_city_commercial_public_offer_disclosure(%s)",(uuid4(),)) is None
  deny("SELECT count(*) FROM marketplace.city_commercial_public_offer_disclosures");role()
  # Revocation independently denies public projection without rewriting prior offer or other rows.
  with db.transaction(force_rollback=True):
   db.execute("UPDATE marketplace.city_commercial_public_offer_disclosures SET revoked_at=clock_timestamp() WHERE id=%s",(d,));role(anonymous=True);assert v("SELECT marketplace.read_city_commercial_public_offer_disclosure(%s)",(scope,)) is None;role()
  with db.transaction(force_rollback=True):
   db.execute("UPDATE marketplace.city_commercial_public_entities SET revoked_at=clock_timestamp() WHERE id=%s",(e,));role(anonymous=True);assert v("SELECT marketplace.read_city_commercial_public_entity()") is None and v("SELECT marketplace.read_city_commercial_public_offer_disclosure(%s)",(scope,)) is None;role()
  db.execute("INSERT INTO marketplace.city_commercial_support_policies(mode,enabled,approval_sha256,effective_at) VALUES('test',true,repeat('e',64),clock_timestamp())")
  role(f['buyer_user']);ticket=v("SELECT marketplace.open_my_city_commercial_support(%s,NULL,'ACCOUNT','QA private original complaint',true)",(uuid4(),))
  read="SELECT marketplace.read_my_city_commercial_complaint_copy(%s)"
  receipt=v(read,(ticket,));assert receipt['complaint']=='QA private original complaint' and receipt['officer_acknowledged_at'] is None
  role(f['other_user']);assert v(read,(ticket,)) is None;deny("SELECT marketplace.acknowledge_city_commercial_grievance(%s,%s,true)",(ticket,uuid4()))
  role(f['ops']);v("SELECT marketplace.act_my_city_commercial_support(%s,%s,0,'ASSIGN',NULL,%s,true)",(ticket,uuid4(),officer))
  role(officer);request=uuid4();ack="SELECT marketplace.acknowledge_city_commercial_grievance(%s,%s,true)"
  assert v(ack,(ticket,request))==ticket and v(ack,(ticket,request))==ticket;assert v(read,(ticket,)) is None;deny(ack,(ticket,uuid4()))
  role(f['buyer_user']);assert v(read,(ticket,))['officer_acknowledged_at'] is not None;role()
 print("PASS current public entity/offer, explicit independent grievance acknowledgment, owner-only original complaint and revocation")
