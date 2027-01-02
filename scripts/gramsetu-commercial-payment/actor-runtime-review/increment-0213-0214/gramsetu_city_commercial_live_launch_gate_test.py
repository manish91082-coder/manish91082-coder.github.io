"""0193 exact live gate negative tests; no live activation or real evidence."""
from hashlib import sha256
from uuid import uuid4
from review_local_errors import DBError

def exercise_city_commercial_live_launch_gate(db,f):
 def run(s,*a):return db.execute(s,a)
 def one(s,*a):return run(s,*a).fetchone()[0]
 def trusted():run('RESET ROLE')
 def actor(uid):trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));run('SET LOCAL ROLE authenticated')
 def deny(code,s,*a):
  with db.transaction(force_rollback=True):
   try:run(s,*a)
   except DBError as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
   else:raise AssertionError('unexpected live launch permission')
 def digest(s):return sha256(('SYNTHETIC RELEASE TEST '+s).encode()).hexdigest()
 o,retail,scope,scope_r,buyer,other,verifier,ops,merchant,account=(f[k] for k in ('order','retail_order','scope','retail_scope','buyer','other','verifier','ops','merchant','account'))
 trusted();none=uuid4();read='SELECT marketplace.city_commercial_live_launch_gate_evidence(%s)';gate='SELECT marketplace.city_commercial_live_launch_scope_current(%s,true,1,3000)';meta='SELECT marketplace.city_commercial_live_launch_metadata_current(%s)';assert one(read,none)['current'] is False;assert one(gate,scope) is False
 # Existing exact test flow remains eligible, both independent and title-owned.
 assert one('SELECT marketplace.city_commercial_order_payment_eligible(%s)',o) is True
 assert one('SELECT marketplace.city_commercial_order_payment_eligible(%s)',retail) is True
 assert one('SELECT marketplace.commercial_gateway_authorize(%s,%s,%s)',account,'test','START')['allowed'] is True
 assert one('SELECT marketplace.commercial_gateway_authorize(%s,%s,%s)',account,'live','START')['allowed'] is False
 assert one('SELECT marketplace.city_commercial_live_launch_order_current(%s)',o) is True
 tech=uuid4();run('INSERT INTO neon_auth."user"(id) VALUES(%s)',tech);run("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'SUPER_ADMIN')",tech)
 # A test merchant cannot become a live merchant: structural draft release only.
 insert="""INSERT INTO marketplace.city_commercial_live_launch_releases(source_sha,deployment_provider,deployment_id,hostname,backend_binding_sha256,database_name,neon_project_id,neon_branch_id,provider_account_id,merchant_account_id,evidence_sha256,scope_evidence_sha256,technical_review_sha256,operations_review_sha256,private_release_evidence_reference,technical_reviewer_id,operations_approver_id,approved_at,valid_until,max_orders,max_total_minor) VALUES(%s,%s,%s,%s,%s,current_database(),'qa-project','br-qa-test',%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 hour',5,15000) RETURNING id"""
 rid=one(insert,'a'*40,'VERCEL','dpl_QA'+uuid4().hex,'qa-closed.example.invalid',digest('backend'),account,merchant,digest('packet'),digest('scope packet'),digest('tech'),digest('ops'),uuid4(),tech,ops)
 e=one(read,rid);assert e['current'] is False and e['release_id']==str(rid) and e['mode']=='live' and e['service']=='PICKUP' and e['payment_method']=='ONLINE' and e['source_sha']=='a'*40 and e['scope_evidence_sha256']==digest('scope packet')
 assert one(meta,rid) is False # draft, not active, wrong merchant mode
 deny('42501',"UPDATE marketplace.city_commercial_live_launch_releases SET activated_at=clock_timestamp() WHERE id=%s",rid)
 deny('55000',"UPDATE marketplace.city_commercial_live_launch_releases SET source_sha=%s WHERE id=%s",'b'*40,rid)
 # Provider-specific candidate identity: exact cfw UUID allowed structurally, crossed/loose IDs denied.
 cfw=one(insert,'d'*40,'CLOUDFLARE_WORKERS','cfw_'+str(uuid4()),'qa-worker.example.invalid',digest('worker backend'),account,merchant,digest('worker packet'),digest('worker scope'),digest('worker tech'),digest('worker ops'),uuid4(),tech,ops)
 assert one(read,cfw)['deployment_provider']=='CLOUDFLARE_WORKERS' and one(read,cfw)['current'] is False
 deny('23514',insert,'e'*40,'VERCEL','cfw_'+str(uuid4()),'qa-invalid.example.invalid',digest('bad backend'),account,merchant,digest('bad packet'),digest('bad scope'),digest('bad tech'),digest('bad ops'),uuid4(),tech,ops)
 deny('23514',insert,'f'*40,'CLOUDFLARE_WORKERS','dpl_BAD','qa-invalid2.example.invalid',digest('bad2 backend'),account,merchant,digest('bad2 packet'),digest('bad2 scope'),digest('bad2 tech'),digest('bad2 ops'),uuid4(),tech,ops)
 # Existing TEST offer cannot be enrolled in the live scope, even by trusted fixture.
 deny('55000',"""INSERT INTO marketplace.city_commercial_live_launch_offer_scopes(release_id,offer_scope_id,seller_organisation_id,merchant_scope_id,pickup_approval_id,pincode,category_class,max_quantity,max_orders,daily_limit,max_order_amount_minor,scope_evidence_sha256) SELECT %s,c.offer_scope_id,c.seller_organisation_id,c.merchant_scope_id,c.pickup_approval_id,s.pincode,s.category_class,1,1,1,3000,%s FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.city_commercial_offer_scopes s ON s.id=c.offer_scope_id WHERE c.order_id=%s""",rid,digest('scope'),o)
 # No browser role access to release details or direct gate.
 actor(buyer);deny('42501',read,rid);deny('42501','SELECT gramsetu_live_launch_runtime.read_release(%s)',rid);trusted();run('SET LOCAL ROLE gramsetu_live_launch_evidence_runtime');assert one('SELECT gramsetu_live_launch_runtime.read_release(%s)',rid)['current'] is False;deny('42501','SELECT count(*) FROM marketplace.city_commercial_live_launch_releases');trusted()
 # Revocation is irreversible and evidence remains non-current.
 run('UPDATE marketplace.city_commercial_live_launch_releases SET revoked_at=clock_timestamp() WHERE id=%s',rid);assert one(read,rid)['current'] is False and one(read,rid)['revoked_at'] is not None
 deny('55000','UPDATE marketplace.city_commercial_live_launch_releases SET revoked_at=NULL WHERE id=%s',rid)
 expired_sql=insert.replace("clock_timestamp(),clock_timestamp()+interval '1 hour'","clock_timestamp()-interval '2 hours',clock_timestamp()-interval '1 hour'")
 exp=one(expired_sql,'c'*40,'VERCEL','dpl_QA'+uuid4().hex,'qa-expired.example.invalid',digest('backend2'),account,merchant,digest('packet2'),digest('scope2'),digest('tech2'),digest('ops2'),uuid4(),tech,ops)
 assert one(read,exp)['current'] is False and one(meta,exp) is False
 # Mock expiry/revocation is not a live authorization. Canonical TEST gateway remains runnable with no live binding.
 assert one('SELECT marketplace.city_commercial_order_payment_eligible(%s)',o) is True
 assert one('SELECT marketplace.commercial_gateway_claim_intent(%s,%s,%s,%s)',buyer,o,account,'test')['state']=='CLAIMED'
 assert one('SELECT count(*) FROM marketplace.city_commercial_live_launch_orders')==0
 print('PASS 0193 live launch default-empty, absent/draft/expired/revoked evidence blocked, exact immutable build/scope, disposable live activation denial, private NOLOGIN evidence readback only; canonical TEST independent/title order and payment claim unchanged')
