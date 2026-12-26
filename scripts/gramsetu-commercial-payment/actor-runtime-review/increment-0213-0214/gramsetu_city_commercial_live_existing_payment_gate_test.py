"""Canonical last-unit accepted PAYMENT START; live gate remains closed in disposable DB."""
from review_local_errors import DBError
from uuid import uuid4
from hashlib import sha256

def exercise_city_commercial_live_existing_payment_gate(db,f):
 def run(s,*a):return db.execute(s,a)
 def one(s,*a):return run(s,*a).fetchone()[0]
 def trusted():run('RESET ROLE')
 def actor(uid):trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));run('SET LOCAL ROLE authenticated')
 def deny(code,s,*a):
  with db.transaction(force_rollback=True):
   try:run(s,*a)
   except DBError as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
   else:raise AssertionError('unexpected payment/new order allowed')
 o,scope,buyer,other,slot,account,merchant=(f[k] for k in ('order','scope','buyer','other','slot','account','merchant'))
 trusted();authorize='SELECT marketplace.commercial_gateway_authorize(%s,%s,%s)';claim='SELECT marketplace.commercial_gateway_claim_intent(%s,%s,%s,%s)'
 assert one('SELECT marketplace.city_commercial_order_payment_eligible(%s)',o) is True
 actor(other);deny('55000','SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)',scope,slot);trusted()
 assert one(authorize,account,'test','START')['allowed'] is True
 assert one(authorize,account,'live','START')['allowed'] is False
 with db.transaction(force_rollback=True):
  run('UPDATE marketplace.commercial_merchant_accounts SET sales_enabled=false WHERE id=%s',merchant)
  assert one(authorize,account,'test','START')['allowed'] is False
  assert one(authorize,account,'test','VERIFY')['allowed'] is True
  deny('42501',claim,buyer,o,account,'test')
 # Actual installed function readback separates cap admission from existing-order
 # preflight; do not simulate production by disabling disposable live guards.
 src=one("SELECT pg_get_functiondef('marketplace.commercial_gateway_authorize(text,text,text)'::regprocedure)")
 assert 'city_commercial_live_launch_scope_current(b.offer_scope_id,false,NULL,NULL)' in src
 assert 's.sales_enabled' in src and "lock_commercial_merchant_scope_current(b.merchant_scope_id,b.seller_organisation_id,'live',true)" in src and 'lock_city_commercial_public_offer_disclosure(b.offer_scope_id) IS NOT NULL' in src
 assert 'city_commercial_live_launch_scope_current(b.offer_scope_id,true,NULL,NULL)' not in src
 bind=one("SELECT pg_get_functiondef('marketplace.bind_city_commercial_live_launch_order()'::regprocedure)")
 assert 'city_commercial_live_launch_scope_current(NEW.offer_scope_id,true,NEW.quantity,NEW.amount_minor)' in bind
 existing=one("SELECT pg_get_functiondef('marketplace.city_commercial_order_payment_eligible(uuid)'::regprocedure)")
 assert 'city_commercial_live_launch_order_current(p_order_id)' in existing and 'lock_city_commercial_public_offer_disclosure(c.offer_scope_id)' in existing
 # Exact private record fields needed for signed host fingerprint; draft never active.
 tech=uuid4();run('INSERT INTO neon_auth."user"(id) VALUES(%s)',tech);run("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'SUPER_ADMIN')",tech)
 ops=one("SELECT user_id FROM marketplace.platform_roles WHERE platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL LIMIT 1")
 digest=lambda x:sha256(('QA 0194 '+x).encode()).hexdigest()
 rid=one("""INSERT INTO marketplace.city_commercial_live_launch_releases(source_sha,deployment_provider,deployment_id,hostname,backend_binding_sha256,database_name,neon_project_id,neon_branch_id,provider_account_id,merchant_account_id,evidence_sha256,scope_evidence_sha256,technical_review_sha256,operations_review_sha256,private_release_evidence_reference,technical_reviewer_id,operations_approver_id,approved_at,valid_until,max_orders,max_total_minor) VALUES(%s,'VERCEL',%s,'qa-0194.example.invalid',%s,current_database(),'qa-project','br-qa-test',%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 hour',1,3000) RETURNING id""",'a'*40,'dpl_QA'+uuid4().hex,digest('backend'),account,merchant,digest('packet'),digest('scope'),digest('tech'),digest('ops'),uuid4(),tech,ops)
 actor(buyer);deny('42501','SELECT gramsetu_live_launch_runtime.read_release(%s)',rid);trusted();run('SET LOCAL ROLE gramsetu_live_launch_evidence_runtime');e=one('SELECT gramsetu_live_launch_runtime.read_release(%s)',rid);trusted()
 assert e['current'] is False and e['merchant_account_id']==str(merchant) and e['technical_reviewer_id']==str(tech) and e['operations_approver_id']==str(ops) and e['technical_review_sha256']==digest('tech') and e['operations_review_sha256']==digest('ops') and e['approved_at']
 assert one(claim,buyer,o,account,'test')['state']=='CLAIMED'
 assert one('SELECT count(*) FROM marketplace.commercial_payment_intents WHERE order_id=%s',o)==1
 print('PASS 0194 canonical accepted last-unit TEST payment still starts, next quote denied, merchant sale disabled blocks START/claim but VERIFY preserved, live launch blocked; exact SQL readback separates new admission cap from existing payment and retains disclosure/merchant/current release checks')
