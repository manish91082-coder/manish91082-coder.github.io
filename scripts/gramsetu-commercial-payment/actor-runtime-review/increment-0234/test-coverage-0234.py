"""LOCAL disposable 0206 six typed wrapper proof + actual canonical test business path.
No hosted calls, real release, real Auth accounts, QA transport key or funds.
Only one outer synthetic transaction, with explicit local-only gate substitutions.
All fixture state and overrides rolled back. Separate tests prove cross-transaction replay."""
import os,sys,json,subprocess,time,hmac,hashlib,secrets
from pathlib import Path
from uuid import UUID,uuid4,uuid5
from decimal import Decimal
from contextlib import contextmanager
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from review_local_errors import DBError,Jsonb

D=Path(__file__).parent
class Result:
 def __init__(self,data):
  types=[f['dataTypeID'] for f in data['fields']]
  def cv(v,t):
   if v is None:return v
   if t==2950:return UUID(v)
   if t==1700:return Decimal(str(v))
   if t in (20,21,23):return int(v)
   return v
  self.rows=[tuple(cv(v,t) for v,t in zip(row,types)) for row in data['rows']]
 def fetchone(self):return self.rows[0] if self.rows else None
 def fetchall(self):return self.rows
class DB:
 def __init__(self):
  self.p=subprocess.Popen(['node',str(D.parent/'0210-local-db-adapter.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True);assert json.loads(self.p.stdout.readline())=={'ready':True}
  self.actor=None;self.seq=0
 def execute(self,sql,args=()):
  for i in range(len(args)):sql=sql.replace('%s',f'${i+1}',1)
  self.p.stdin.write(json.dumps({'sql':sql,'params':[json.dumps(a.obj,default=str) if isinstance(a,Jsonb) else a for a in args]},default=str)+'\n');self.p.stdin.flush()
  data=json.loads(self.p.stdout.readline())
  if 'code' in data:raise DBError(data['code'],data['message'])
  return Result(data)
 def select_admin(self):self.execute('RESET ROLE');self.actor=None
 def select_actor(self,u):
  self.select_admin();self.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(u),));self.execute('SET LOCAL ROLE authenticated');self.actor=u
 def next_id(self):self.seq+=1;return uuid5(run,'0206-local-actual:'+str(self.seq))
 def rpc(self,name,args):
  assert self.actor
  assert name in allowed_fixture
  vals=[Jsonb(v) if isinstance(v,(dict,list)) else v for v in args.values()]
  sql='SELECT marketplace.'+name+'('+','.join(k+' => %s' for k in args)+')'
  result=self.execute(sql,vals).fetchone()[0];return str(result) if isinstance(result,UUID) else result
 @contextmanager
 def fixture_guard(self):yield
 @contextmanager
 def transaction(self,force_rollback=False):
  self.seq+=1;n='fixture'+str(self.seq);self.execute('SAVEPOINT '+n)
  try:
   yield
   if force_rollback:self.execute('ROLLBACK TO SAVEPOINT '+n)
   self.execute('RELEASE SAVEPOINT '+n)
  except BaseException:
   self.execute('ROLLBACK TO SAVEPOINT '+n);self.execute('RELEASE SAVEPOINT '+n);raise
 def close(self):self.p.stdin.close();self.p.wait()
# All overrides in one outer rollback transaction, exact disposable DB only.
from datetime import datetime,timedelta,timezone
D=Path(__file__).parent
db=DB()
def val(q,*a):return db.execute(q,a).fetchone()[0]
def admin():db.execute('SET SESSION AUTHORIZATION postgres');db.select_admin();assert val('SELECT session_user')=='postgres'
def sqlreplace(sig,old,new):
 s=val('SELECT pg_get_functiondef(%s::regprocedure)',sig);assert s.count(old)==1,(sig,old,s.count(old));db.execute(s.replace(old,new))
def reset():
 for k in ['grant','actor','session_sha','route','kind','resource','args_sha','expiry','proof']:
  db.execute("SELECT set_config(%s,'',true)",('gramsetu.ops_'+k,))
S,P,V,O,R,I,DSP,RCV=['gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc']
APP='gs_ops_applicant_rpc';CO='gs_live_customer_rpc';SELL='gs_live_seller_rpc';ISS='gs_ops_packet_issuer';keys={lane:secrets.token_bytes(32) for lane in [S,P,V,O,R,I,DSP,RCV,APP,CO,SELL]}
contract=json.loads((D.parent/'0212-external-route-manifest.json').read_text())
contract.update({'read_my_city_commercial_enrollments':{'resource_kind':'self_list','resource_key':None},'read_my_city_commercial_actor_activations':{'resource_kind':'self_list','resource_key':None},'list_my_reviewed_packet_actions':{'resource_kind':'self_list','resource_key':None},'resolve_my_reviewed_packet_action':{'resource_kind':'reviewed_packet_action','resource_key':'p_handle'}})
digest=lambda x:hashlib.sha256(x.encode()).hexdigest()
jsoncanon=lambda args:json.dumps(args,sort_keys=True,separators=(',',':'),ensure_ascii=False,default=str)
buyer,applicant,verifier,ops,independent_v,independent_o,outsider=[uuid4() for _ in range(7)]
def grant(user,lane,route,args,role=None,policy=None,aux=None,evidence=None,valid_seconds=240):
 info=contract[route];kind=info['resource_kind'];rid=args.get(info['resource_key']) if info['resource_key'] else None
 row=dict(id=str(uuid4()),lane=lane,actor_user_id=str(user),operation=route,resource_kind=kind,resource_id=rid,aux_id=aux,application_role=role,policy_id=policy,approved_args_sha256=digest(jsoncanon(args)),scope_sha256='a'*64,review_evidence_sha256=evidence or digest('synthetic local review'),independent_reviewer_id=str(independent_v),independent_approver_id=str(independent_o),valid_from=datetime.now(timezone.utc).isoformat(),valid_until=(datetime.now(timezone.utc)+timedelta(seconds=valid_seconds)).isoformat(),revoked_at=None)
 return val("""WITH g AS (SELECT jsonb_populate_record(NULL::gramsetu_ops_private.operation_grants,%s::jsonb) r),h AS (SELECT jsonb_populate_record(r,jsonb_build_object('scope_sha256',gramsetu_ops_private.grant_scope_sha(r))) r FROM g) INSERT INTO gramsetu_ops_private.operation_grants SELECT (r).* FROM h RETURNING id""",Jsonb(row))
def rpc(user,lane,route,args,role=None,policy=None,aux=None,error=None,override=None,do_rollback=False,gid=None,claim_actor=None,expire=False):
 admin();reset();db.execute('SAVEPOINT op')
 try:
  if gid is None:gid=grant(user,lane,route,args,role,policy,aux)
  db.execute('SET SESSION AUTHORIZATION '+lane)
  c=val("SELECT gramsetu_ops_runtime.challenge(%s)",gid)
  call_args=args if override is None else override
  info=contract[route];kind=info['resource_kind'];rid=call_args.get(info['resource_key']) if info['resource_key'] else None
  argsha=digest(jsoncanon(call_args));sid=digest('local verified synthetic subject '+str(user));claim=claim_actor or user;expiry=int(time.time())+18 if not expire else int(time.time())-1
  parts=['GS-OPS-TEST-ACTOR-v1',profile_sha,c['deployment_id'],c['project'],c['branch'],c['database'],str(gid),c['lane'],c['key_id'],c['transport_review_sha256'],c['role_review_sha256'],c['allowlist_sha256'],c['scope_sha256'],c['xid'],str(c['pid']),sid,str(claim),route,kind,str(rid) if rid else '-',argsha,str(expiry)]
  mac=hmac.new(keys[lane],'|'.join(parts).encode(),hashlib.sha256).hexdigest()
  assert val('SELECT gramsetu_ops_runtime.bind_actor(%s,%s,%s,%s,%s,%s::uuid,%s,%s,%s)',gid,claim,sid,route,kind,rid,argsha,expiry,mac)==user
  result=val('SELECT gramsetu_ops_runtime.'+route+'('+','.join(k+' => %s' for k in call_args)+')',*[Jsonb(x) if isinstance(x,(dict,list)) else x for x in call_args.values()])
  assert val('SELECT gramsetu_ops_runtime.confirm_actor()')==user
  if error:raise AssertionError('unexpected allow '+route)
  admin()
  if do_rollback:db.execute('ROLLBACK TO SAVEPOINT op')
  db.execute('RELEASE SAVEPOINT op');admin();reset()
  return result
 except DBError as exc:
  db.execute('ROLLBACK TO SAVEPOINT op');db.execute('RELEASE SAVEPOINT op');admin();reset()
  if not error:raise
  assert exc.sqlstate in error,(route,exc.sqlstate,str(exc));return None
from importlib import import_module
city_commercial_fixture=import_module('0212_assigned_fixture').city_commercial_fixture
def issue(gid,source,deny=False):
 admin();db.execute('SAVEPOINT issuer')
 try:
  db.execute('SET SESSION AUTHORIZATION gs_ops_packet_issuer')
  h=val('SELECT gramsetu_ops_private.issue_reviewed_packet_action(%s,%s)',gid,source)
  if deny:raise AssertionError('issuer unexpectedly allowed')
  admin();db.execute('RELEASE SAVEPOINT issuer');return h
 except DBError as e:
  db.execute('ROLLBACK TO SAVEPOINT issuer');db.execute('RELEASE SAVEPOINT issuer');admin()
  if not deny:raise
  assert e.sqlstate in ('42501','P0002','23505'),e
def projection(u,lane,h,gid,args):
 rows=rpc(u,lane,'list_my_reviewed_packet_actions',{'p_limit':30})
 row=next(x for x in rows if x['action_handle']==str(h));assert row['status']=='PENDING'
 assert set(row)=={'action_handle','operation','label_hi','planned_quantity','accepted_quantity','site_label_hi','expires_at','status'}
 d=rpc(u,lane,'resolve_my_reviewed_packet_action',{'p_handle':h})
 assert d['status']=='PENDING' and d['grant_id']==str(gid) and d['args']==json.loads(jsoncanon(args))
 return row
def custody_review(u,route,lot,transfer,op,q,intact,hash_):
 return val("""INSERT INTO gramsetu_ops_private.custody_packet_reviews(operation,actor_id,transfer_id,route_id,source_lot_id,quantity,intact,evidence_sha256,evidence_reference,independent_reviewer_id,independent_approver_id,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp()+interval '1 hour') RETURNING id""",op,u,transfer,route,lot,q,intact,hash_,uuid4(),independent_v,independent_o)
try:
 assert val('SELECT current_database()')=='gramsetu_stock_test_918273645abc' and val('SELECT gramsetu_ops_private.reviewed_wiring()') is False
 tables=['city_commercial_catalogue_submissions','city_commercial_catalogue_publications','city_commercial_inbound_receipts','city_commercial_inbound_inspections','inventory_lots','orders','payments','city_commercial_live_launch_releases']
 before=[val('SELECT count(*) FROM marketplace.'+t) for t in tables];assert before==[0]*len(tables)
 # Exact default-closed ACL, no table privileges for runtime or issuer.
 issuer='gs_ops_packet_issuer'
 assert val("SELECT rolcanlogin FROM pg_roles WHERE rolname=%s",issuer) is False
 assert val("SELECT count(*) FROM gramsetu_ops_private.reviewed_packet_actions")==0
 q_acl="""SELECT p.oid::regprocedure::text sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT IN('pg_catalog','information_schema','pg_toast') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$' AND has_schema_privilege(%s,n.oid,'USAGE') AND has_function_privilege(%s,p.oid,'EXECUTE') ORDER BY 1"""
 acl=[r[0] for r in db.execute(q_acl,(issuer,issuer)).fetchall()];assert acl==['gramsetu_ops_private.issue_reviewed_packet_action(uuid,uuid)'],acl
 for lane in [R,I,DSP,RCV,issuer]:
  assert val("SELECT rolcanlogin FROM pg_roles WHERE rolname=%s",lane) is False
  assert not val("SELECT has_table_privilege(%s,'gramsetu_ops_private.reviewed_packet_actions','SELECT')",lane)
  assert not val("SELECT has_table_privilege(%s,'gramsetu_ops_private.custody_packet_reviews','INSERT')",lane)
  db.execute('SET SESSION AUTHORIZATION '+lane)
  try:db.execute('SELECT * FROM gramsetu_ops_private.reviewed_packet_actions')
  except DBError as e:assert e.sqlstate in ('42501','P0002')
  else:raise AssertionError('raw table grant')
  admin()
 db.execute('SET SESSION AUTHORIZATION '+issuer)
 try:val('SELECT gramsetu_ops_private.issue_reviewed_packet_action(%s,%s)',uuid4(),uuid4())
 except DBError as e:assert e.sqlstate in ('42501','P0002')
 else:raise AssertionError('closed issuer allowed')
 admin()
 print('PASS default closed NOLOGIN issuer exact sole EXECUTE and all 4 roles no raw private access')
 db.execute('BEGIN ISOLATION LEVEL READ COMMITTED')
 for u,l in [(independent_v,'VERIFIER'),(independent_o,'OPERATIONS_ADMIN')]:
  db.execute('INSERT INTO neon_auth."user"(id,"emailVerified",email) VALUES(%s,true,%s)',(u,'qa-'+str(u)+'@example.test'));db.execute('INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,%s)',(u,l))
 with city_commercial_fixture(db) as f:
  admin()
  for u in (f['buyer_user'],f['seller_user'],f['producer_user'],f['verifier'],f['ops'],f['other_user'],f['franchise_user']):db.execute('UPDATE neon_auth."user" SET "emailVerified"=true,email=%s WHERE id=%s',('qa-'+str(u)+'@example.test',u))
  seller,producer,loc,site,verifier,ops=(f[k] for k in ('seller_org','producer_org','seller_site','producer_site','verifier','ops'))
  su,pu,ou=f['seller_user'],f['producer_user'],f['other_user']
  receiver=uuid4();db.execute('INSERT INTO neon_auth."user"(id,"emailVerified",email) VALUES(%s,true,%s)',(receiver,'qa-'+str(receiver)+'@example.test'))
  applicant=f['buyer_user'];offer_id,slot_id,merchant_id=uuid4(),uuid4(),uuid4();account='acc_QAPROFILE'
  actors={S:[su],P:[pu],V:[verifier],O:[ops],R:[su],I:[verifier],DSP:[su],RCV:[receiver],APP:[applicant,su,pu,f['franchise_user']],CO:[applicant],SELL:[su],ISS:[]}
  profid=uuid4(); authority_ids=[uuid4(),uuid4()];authority_keys=[secrets.token_bytes(32),secrets.token_bytes(32)]
  time.sleep(1.1);now=int(time.time());until=now+600
  for kid,key,u,l in zip(authority_ids,authority_keys,[independent_v,independent_o],['VERIFIER','OPERATIONS_ADMIN']):
   db.execute("INSERT INTO gramsetu_test_private.authority_keys VALUES(%s,%s,%s,decode(%s,'hex'),to_timestamp(%s),to_timestamp(%s))",(kid,u,l,key.hex(),now,until+60))
  lane_pins={}
  for j,l in enumerate(actors):
   allow=val('SELECT gramsetu_actor_private.effective_allowlist_sha(%s)',l)
   lane_pins[l]={'key_id':'localkey'+str(j),'transport_review_sha256':digest('local transport'),'role_review_sha256':digest(l),'allowlist_sha256':allow,'key_sha256':hashlib.sha256(keys[l]).hexdigest() if l in keys else digest('issuer-no-hmac'),'actors':[str(x) for x in actors[l]]}
  manifest={'mode':'test','profile_id':str(profid),'project':'synthetic-local','branch':'br-localfixture','database':val('SELECT current_database()'),'hostname':'ep-localreview.c-5.ap-southeast-1.aws.neon.tech','origin':'https://protected.example.invalid','auth_issuer':'https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech','auth_audience':'https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech','auth_base':'https://ep-localreview.neonauth.c-5.ap-southeast-1.aws.neon.tech/gramsetu_stock_test_918273645abc/auth','source_sha':digest('local source')[:40],'archive_sha256':digest('local archive'),'deployment_id':'dpl_LOCALONLY','backend_binding_sha256':digest('local backend'),'offer_scope_id':str(offer_id),'pickup_slot_id':str(slot_id),'merchant_account_id':str(merchant_id),'provider_account_id':account,'max_quantity':1,'valid_from':now,'valid_until':until,'lanes':lane_pins}
  def insert_profile(m,corrupt=False):
   h=digest(jsoncanon(m));message='GS-TEST-PROFILE-v1|'+h+'|'+str(authority_ids[0])+'|'+str(authority_ids[1])
   mac=[hmac.new(k,message.encode(),hashlib.sha256).hexdigest() for k in authority_keys]
   if corrupt:mac[1]='a'*64
   db.execute('INSERT INTO gramsetu_test_private.profiles VALUES(%s,%s,%s,%s,%s,%s,%s)',(profid,Jsonb(m),h,*authority_ids,*mac));return h
  def deny_profile(m,corrupt=False):
   db.execute('SAVEPOINT badprofile')
   insert_profile(m,corrupt)
   db.execute('SET SESSION AUTHORIZATION '+CO)
   try:val('SELECT gramsetu_actor_runtime.challenge()')
   except DBError as e:assert e.sqlstate in ('42501','P0002'),e
   else:raise AssertionError('invalid TEST profile allowed')
   db.execute('ROLLBACK TO SAVEPOINT badprofile');db.execute('RELEASE SAVEPOINT badprofile');admin()
  deny_profile({**manifest,'mode':'live'})
  deny_profile({**manifest,'database':'gramsetu_stock_test_aaaaaaaaaaaa'})
  deny_profile({**manifest,'valid_from':now-60,'valid_until':now-1})
  deny_profile(manifest,True)
  profile_sha=insert_profile(manifest)
  for l in [CO,SELL]:
   db.execute("INSERT INTO gramsetu_test_private.core_keys VALUES(%s,%s,decode(%s,'hex'))",(profid,l,keys[l].hex()))
  for l in [S,P,V,O,R,I,DSP,RCV,APP]:
   pin=lane_pins[l];db.execute("""INSERT INTO gramsetu_ops_private.lane_binding(lane,project_id,branch_id,database_name,deployment_id,key_id,key_material,transport_review_sha256,role_review_sha256,allowlist_sha256,valid_from,valid_until) VALUES(%s,%s,%s,%s,%s,%s,decode(%s,'hex'),%s,%s,%s,to_timestamp(%s),to_timestamp(%s))""",(l,manifest['project'],manifest['branch'],manifest['database'],manifest['deployment_id'],pin['key_id'],keys[l].hex(),pin['transport_review_sha256'],pin['role_review_sha256'],pin['allowlist_sha256'],now,until))
  assert val('SELECT gramsetu_actor_private.reviewed_actor_wiring()') is False and val('SELECT gramsetu_ops_private.reviewed_wiring()') is False
  assert rpc(applicant,APP,'read_my_city_commercial_enrollments',{})[0]['role']=='BUYER'
  rpc(ou,APP,'read_my_city_commercial_enrollments',{},error=('42501',))
  print('PASS independently signed TEST profile: wrong database/mode/expired/tampered signature denied, exact applicant typed op, foreign actor denied; original LIVE gates false')
  family=val("INSERT INTO marketplace.catalogue_families(family_name,category_code,category_group,record_class) VALUES('QA commercial art','ART','handicraft','OWNER_SUPPLIED_PROFILE') RETURNING id")
  draft=uuid4();terms=digest('local terms')
  policy=val("""INSERT INTO marketplace.city_commercial_catalogue_policies(mode,category_code,approval_sha256,supply_terms_sha256,required_compliance_types,effective_at,expires_at,enabled) VALUES('test','ART',%s,%s,ARRAY['QA_ART'],clock_timestamp(),clock_timestamp()+interval '1 day',true) RETURNING id""",digest('approval'),terms)
  db.execute("INSERT INTO marketplace.listing_draft_site_access(location_id,user_id,capability) VALUES(%s,%s,'AUTHOR'),(%s,%s,'REVIEWER')",(loc,su,loc,verifier))
  assert rpc(su,S,'read_city_commercial_catalogue_policy',{'p_category':'ART'},policy=policy)['supply_terms_sha256']==terms
  context=rpc(su,S,'read_my_city_commercial_catalogue_context',{'p_category':'ART','p_search':'QA','p_limit':20});assert context['policy']['policy_id']==str(policy) and any(x['location_id']==str(loc) for x in context['seller_sites'])
  submit=dict(p_draft=draft,p_policy=policy,p_location=loc,p_family=family,p_producer_site=site,p_name='QA woven item',p_variant='blue',p_quantity=1,p_unit='piece',p_materials='QA cotton',p_activity='MADE',p_price_minor=2500,p_confirmed=True)
  rpc(su,S,'submit_city_commercial_catalogue_draft',submit,policy=policy,aux=loc,do_rollback=True)
  assert val('SELECT count(*) FROM marketplace.city_commercial_catalogue_submissions')==0
  rpc(ou,S,'submit_city_commercial_catalogue_draft',submit,policy=policy,aux=loc,error=('42501',))
  rpc(su,S,'submit_city_commercial_catalogue_draft',submit,policy=policy,aux=loc,override={**submit,'p_price_minor':1},error=('42501',))
  assert rpc(su,S,'submit_city_commercial_catalogue_draft',submit,policy=policy,aux=loc)==draft
  assert rpc(su,S,'submit_city_commercial_catalogue_draft',submit,policy=policy,aux=loc)==draft
  assert rpc(su,S,'list_my_city_commercial_catalogue_work',{'p_limit':30})[0]['sale_ready'] is False
  assert all(x['role']=='PRODUCER' for x in rpc(pu,APP,'read_my_city_commercial_actor_activations',{}))
  assert rpc(pu,APP,'read_my_city_commercial_actor_activations',{})[0]['capability_current'] is True
  assert all(x['role']=='SELLER' for x in rpc(su,APP,'read_my_city_commercial_actor_activations',{}))
  assert any(x['role']=='FRANCHISE' and x['capability_current'] for x in rpc(f['franchise_user'],APP,'read_my_city_commercial_actor_activations',{}))
  rpc(ou,APP,'read_my_city_commercial_actor_activations',{},error=('42501',))
  assert rpc(pu,P,'list_my_city_commercial_catalogue_work',{'p_limit':30})[0]['draft_id']==str(draft)
  assert rpc(pu,P,'read_my_city_commercial_catalogue_permissions',{'p_draft':draft})['can_producer_confirm'] is True
  rpc(ou,P,'list_my_city_commercial_catalogue_work',{'p_limit':30},error=('42501',))
  db.execute('SAVEPOINT stale_dashboard')
  db.execute("UPDATE marketplace.city_commercial_identity_proofs SET revoked_at=clock_timestamp() WHERE id=(SELECT identity_proof_id FROM marketplace.city_commercial_actor_activations WHERE actor_user_id=%s AND role='PRODUCER')",(pu,))
  assert rpc(pu,APP,'read_my_city_commercial_actor_activations',{})[0]['capability_current'] is False
  assert rpc(pu,P,'read_my_city_commercial_catalogue_permissions',{'p_draft':draft}) is None
  stale_rows=rpc(pu,P,'list_my_city_commercial_catalogue_work',{'p_limit':30})
  assert stale_rows==[],stale_rows
  print('PASS 0228 revoked producer signed current queue has zero raw records')
  db.execute('ROLLBACK TO SAVEPOINT stale_dashboard');db.execute('RELEASE SAVEPOINT stale_dashboard')
  db.execute('SAVEPOINT stale_seller_dashboard')
  db.execute("UPDATE marketplace.city_commercial_identity_proofs SET revoked_at=clock_timestamp() WHERE id=(SELECT identity_proof_id FROM marketplace.city_commercial_actor_activations WHERE actor_user_id=%s AND role='SELLER')",(su,))
  assert rpc(su,S,'list_my_city_commercial_catalogue_work',{'p_limit':30})==[]
  # Preserve the legitimate original authenticated author's historical record.
  db.select_actor(su)
  assert val('SELECT marketplace.list_my_city_commercial_catalogue_work(30)')[0]['draft_id']==str(draft)
  admin()
  db.execute('ROLLBACK TO SAVEPOINT stale_seller_dashboard');db.execute('RELEASE SAVEPOINT stale_seller_dashboard')
  assert rpc(su,S,'list_my_city_commercial_catalogue_work',{'p_limit':30})[0]['draft_id']==str(draft)
  print('PASS 0228 stale seller operational queue denied; original author historical read remains and fresh restored scope permits')

  print('PASS signed own-role activation, current producer permissions, outsider deny; stale activation shown false and current permission denied')

  assert rpc(su,S,'read_my_city_commercial_catalogue_permissions',{'p_draft':draft})['is_author']
  rpc(ou,S,'read_my_city_commercial_catalogue_permissions',{'p_draft':draft},error=('42501',))
  ca=dict(p_draft=draft,p_request=uuid4(),p_confirmed=True)
  rpc(ou,P,'confirm_city_commercial_catalogue_producer',ca,policy=policy,error=('42501',))
  assert rpc(pu,P,'confirm_city_commercial_catalogue_producer',ca,policy=policy)==draft
  assert rpc(pu,P,'confirm_city_commercial_catalogue_producer',ca,policy=policy)==draft
  m=val("""INSERT INTO marketplace.city_commercial_catalogue_evidence_manifests(draft_id,private_evidence_reference,manifest_sha256,origin_private_object_key,origin_sha256,media_object_key,media_sha256,media_rights_basis,rights_evidence_sha256,compliance_evidence,expires_at) VALUES(%s,%s,%s,%s,%s,%s,%s,'QA synthetic rights',%s,%s,clock_timestamp()+interval '1 day') RETURNING id""",draft,uuid4(),digest('manifest'),'private/qa/origin',digest('origin'),'public/qa/media',digest('media'),digest('rights'),Jsonb({'QA_ART':digest('compliance')}))
  ev=rpc(verifier,V,'read_city_commercial_catalogue_review_evidence',{'p_draft':draft,'p_manifest':m},aux=m);assert ev['manifest_id']==str(m) and 'private_evidence_reference' not in ev and 'media_object_key' not in ev
  rev=dict(p_draft=draft,p_manifest=m,p_request=uuid4(),p_confirmed=True)
  rpc(su,V,'review_city_commercial_catalogue',rev,aux=m,error=('42501',))
  assert rpc(verifier,V,'review_city_commercial_catalogue',rev,aux=m)==draft
  pub=dict(p_draft=draft,p_request=uuid4(),p_confirmed=True)
  rpc(verifier,O,'publish_city_commercial_catalogue',pub,error=('42501',))
  result=rpc(ops,O,'publish_city_commercial_catalogue',pub);assert result['sale_ready'] is False and rpc(ops,O,'publish_city_commercial_catalogue',pub)==result
  sku,listing=result['sku_id'],result['listing_id']
  print('PASS typed seller draft and exact replay/rollback, producer current terms, independent reviewer + Ops canonical publish, no sale-ready')
  db.execute("INSERT INTO marketplace.fulfilment_handling_policies(product_sku_id,handling_class,requires_lot_expiry,verification_status) VALUES(%s,'AMBIENT',false,'VERIFIED')",(sku,))
  receipt,shipment,inspection=uuid4(),uuid4(),uuid4()
  rec=dict(p_listing=listing,p_location=loc,p_receipt=receipt,p_shipment_ref=shipment,p_quantity=4,p_confirmed=True)
  rpc(su,R,'receive_city_commercial_source_inventory',rec,policy=loc,aux=listing,error=('42501',))
  packet="""INSERT INTO marketplace.city_commercial_inbound_packets(id,receipt_id,listing_id,location_id,shipment_ref,actor_id,approved_by,mode,operation,counted,accepted,evidence_sha256,evidence_reference,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,'test',%s,%s,%s,%s,%s,clock_timestamp()+interval '1 hour')"""
  db.execute(packet,(receipt,receipt,listing,loc,shipment,su,independent_o,'RECEIVE',4,None,digest('receive'),uuid4()))
  rpc(ou,R,'receive_city_commercial_source_inventory',rec,policy=loc,aux=listing,error=('42501',))
  wrong=grant(su,R,'receive_city_commercial_source_inventory',rec,policy=loc,aux=listing,evidence=digest('wrong reviewed bytes'));issue(wrong,receipt,deny=True)
  stale=grant(su,R,'receive_city_commercial_source_inventory',rec,policy=loc,aux=listing,evidence=digest('receive'),valid_seconds=.01);time.sleep(.05);issue(stale,receipt,deny=True)
  rg=grant(su,R,'receive_city_commercial_source_inventory',rec,policy=loc,aux=listing,evidence=digest('receive'))
  handle=issue(rg,receipt);assert issue(rg,receipt)==handle
  issue(rg,uuid4(),deny=True)
  projection(su,R,handle,rg,rec)
  rpc(ou,R,'list_my_reviewed_packet_actions',{'p_limit':30},error=('42501',))
  rpc(ou,R,'resolve_my_reviewed_packet_action',{'p_handle':handle},error=('42501','P0002'))
  with db.transaction(force_rollback=True):
   db.execute('UPDATE gramsetu_ops_private.operation_grants SET revoked_at=clock_timestamp() WHERE id=%s',(rg,))
   assert rpc(su,R,'list_my_reviewed_packet_actions',{'p_limit':30})==[]
   rpc(su,R,'resolve_my_reviewed_packet_action',{'p_handle':handle},error=('42501','P0002'))
  r=rpc(su,R,'receive_city_commercial_source_inventory',rec,policy=loc,aux=listing,gid=rg);assert not r['replayed']
  assert rpc(su,R,'resolve_my_reviewed_packet_action',{'p_handle':handle})=={'status':'ALREADY_APPLIED'}
  issue(rg,receipt,deny=True)
  print('PASS opaque receipt projection/issuer exact replay, foreign/unknown/revoked grant denial, completed handle no internal args')
  rpc(su,R,'receive_city_commercial_source_inventory',rec,policy=loc,aux=listing,error=('42501',))
  assert rpc(su,R,'receive_city_commercial_source_inventory',rec,policy=loc,aux=listing,gid=rg)['replayed']
  lot=r['quarantine_lot_id'];assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",lot)==0
  ins=dict(p_receipt=receipt,p_inspection=inspection,p_counted=4,p_accepted=3,p_confirmed=True)
  rpc(verifier,I,'inspect_city_commercial_source_inventory',ins,aux=inspection,error=('42501',))
  db.execute(packet,(inspection,receipt,listing,loc,shipment,verifier,independent_o,'INSPECT',4,3,digest('inspect'),uuid4()))
  ig=grant(verifier,I,'inspect_city_commercial_source_inventory',ins,aux=inspection,evidence=digest('inspect'))
  ih=issue(ig,inspection);projection(verifier,I,ih,ig,ins)
  with db.transaction(force_rollback=True):
   db.execute("INSERT INTO marketplace.city_commercial_inbound_packet_revocations(packet_id) VALUES(%s)",(receipt,))
   assert rpc(verifier,I,'list_my_reviewed_packet_actions',{'p_limit':30})==[]
   rpc(verifier,I,'resolve_my_reviewed_packet_action',{'p_handle':ih},error=('42501','P0002'))
   rpc(verifier,I,'inspect_city_commercial_source_inventory',ins,aux=inspection,gid=ig,error=('42501',))
   rpc(verifier,I,'inspect_city_commercial_source_inventory',ins,aux=inspection,error=('42501',))
  i=rpc(verifier,I,'inspect_city_commercial_source_inventory',ins,aux=inspection,gid=ig);assert i['accepted_quantity']==3 and i['quarantine_quantity']==1
  rpc(verifier,I,'inspect_city_commercial_source_inventory',ins,aux=inspection,error=('42501',))
  assert rpc(verifier,I,'inspect_city_commercial_source_inventory',ins,aux=inspection,gid=ig)['replayed']
  accepted=i['accepted_lot_id']
  assert val('SELECT marketplace.city_commercial_source_lineage_current(%s,%s,%s)',accepted,seller,sku) is True
  print('PASS typed physical inbound reviewed packet, quarantine, independent partial release, balanced lineage, replay/revocation rejection')
  fs,fr=f['franchise_site'],f['franchise_org']
  member=val("INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'INVENTORY_OPERATOR','ACTIVE') RETURNING id",fr,receiver)
  route=val("INSERT INTO marketplace.inventory_transfer_routes(stock_owner_id,product_sku_id,source_location_id,destination_location_id,authorisation_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",seller,sku,loc,fs)
  for me,direction in [(f['seller_member'],'DISPATCH'),(member,'RECEIVE')]:db.execute("INSERT INTO marketplace.city_inventory_custody_authorizations(route_id,organisation_member_id,direction,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",(route,me,direction,digest(direction)))
  work=rpc(su,DSP,'list_city_inventory_custody_work',{'p_direction':'DISPATCH','p_limit':30});assert any(x['source_lot_id']==str(accepted) for x in work)
  rpc(su,DSP,'list_city_inventory_custody_work',{'p_direction':'RECEIVE','p_limit':30},error=('42501',))
  transfer=uuid4();dis=dict(p_transfer_id=transfer,p_route_id=route,p_source_lot_id=accepted,p_quantity=1,p_confirmed=True)
  manual=val("INSERT INTO marketplace.inventory_lots(organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,lot_status) VALUES(%s,%s,%s,%s,1,1,'AVAILABLE') RETURNING id",seller,sku,loc,'QA manual untraced '+str(uuid4()))
  rpc(su,DSP,'dispatch_city_inventory_custody',{**dis,'p_source_lot_id':manual},policy=manual,aux=route,error=('42501',))
  with db.transaction(force_rollback=True):
   db.execute("INSERT INTO marketplace.city_commercial_inbound_packet_revocations(packet_id) VALUES(%s)",(inspection,))
   rpc(su,DSP,'dispatch_city_inventory_custody',dis,policy=accepted,aux=route,error=('42501',))
  print('PASS typed dispatch rejects untraced stock and revoked accepted source after exact signed grant')
  cg=grant(su,DSP,'dispatch_city_inventory_custody',dis,policy=accepted,aux=route,evidence=digest('dispatch review'))
  packet=custody_review(su,route,accepted,transfer,'dispatch_city_inventory_custody',1,None,digest('dispatch review'));dh=issue(cg,packet);projection(su,DSP,dh,cg,dis)
  with db.transaction(force_rollback=True):
   db.execute('INSERT INTO gramsetu_ops_private.custody_packet_revocations(packet_id) VALUES(%s)',(packet,))
   assert rpc(su,DSP,'list_my_reviewed_packet_actions',{'p_limit':30})==[]
   rpc(su,DSP,'resolve_my_reviewed_packet_action',{'p_handle':dh},error=('42501','P0002'))
   assert val('SELECT revoked_at IS NULL FROM gramsetu_ops_private.operation_grants WHERE id=%s',cg)
   rpc(su,DSP,'dispatch_city_inventory_custody',dis,policy=accepted,aux=route,gid=cg,error=('42501',))
   assert val('SELECT count(*) FROM marketplace.inventory_transfer_dispatches WHERE transfer_id=%s',transfer)==0
  rpc(su,DSP,'dispatch_city_inventory_custody',dis,policy=accepted,aux=route,error=('42501',))
  rpc(ou,DSP,'dispatch_city_inventory_custody',dis,policy=accepted,aux=route,gid=cg,claim_actor=ou,error=('42501',))
  assert rpc(su,DSP,'dispatch_city_inventory_custody',dis,policy=accepted,aux=route,gid=cg)['status']=='DISPATCHED'
  assert any(x['transfer_id']==str(transfer) for x in rpc(receiver,RCV,'list_city_inventory_custody_work',{'p_direction':'RECEIVE','p_limit':30}))
  rec2=dict(p_transfer_id=transfer,p_received_quantity=1,p_received_intact=True,p_confirmed=True)
  rpc(su,RCV,'receive_city_inventory_custody',rec2,error=('42501',))
  g2=grant(receiver,RCV,'receive_city_inventory_custody',rec2,evidence=digest('receive custody review'))
  p2=custody_review(receiver,route,accepted,transfer,'receive_city_inventory_custody',1,True,digest('receive custody review'));h2=issue(g2,p2);projection(receiver,RCV,h2,g2,rec2)
  rpc(su,RCV,'resolve_my_reviewed_packet_action',{'p_handle':h2},error=('42501','P0002'))
  with db.transaction(force_rollback=True):
   db.execute('INSERT INTO gramsetu_ops_private.custody_packet_revocations(packet_id) VALUES(%s)',(p2,))
   assert val('SELECT revoked_at IS NULL FROM gramsetu_ops_private.operation_grants WHERE id=%s',g2)
   rpc(receiver,RCV,'receive_city_inventory_custody',rec2,gid=g2,error=('42501',))
   assert val('SELECT count(*) FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s',transfer)==0
  rpc(receiver,RCV,'receive_city_inventory_custody',rec2,error=('42501',))
  r=rpc(receiver,RCV,'receive_city_inventory_custody',rec2,gid=g2);assert r['status']=='AVAILABLE'
  assert rpc(receiver,RCV,'resolve_my_reviewed_packet_action',{'p_handle':h2})=={'status':'ALREADY_APPLIED'}
  print('PASS atomic native custody dispatch/receipt after resolver: revoked packet denies still-current exact grant, foreign/unissued grant denied, rollback revoke restores valid action and exact same grant; no duplicate')
  dest=val('SELECT destination_lot_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s',transfer)
  assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',dest)==1 and val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',accepted)==2
  assert val('SELECT marketplace.city_commercial_source_lineage_current(%s,%s,%s)',accepted,seller,sku) is True
  assert rpc(su,S,'list_my_city_commercial_stock_dashboard',{'p_limit':20}) is not None
  print('PASS all 15 typed wrapper routes including catalogue context/permissions/evidence, custody direction and stock dashboard')
  print('PASS typed independent dispatch/receive with server-reviewed digest only, destination 1, source 2, no commercial order')
  # Core proof positive without any local gate override or LIVE release.
  def core_rpc(user,lane,name,args,kind,rid=None,error=False):
   admin()
   for k in ['actor','session_sha','route','resource_kind','resource','args_sha','expiry','proof']:db.execute("SELECT set_config(%s,'',true)",('gramsetu.live_'+k,))
   db.execute('SAVEPOINT core')
   try:
    db.execute('SET SESSION AUTHORIZATION '+lane);ch=val('SELECT gramsetu_actor_runtime.challenge()')
    assert ch['test_profile_sha256']==profile_sha
    sid=digest('synthetic local session '+str(user));ad=digest(jsoncanon(args));expire=int(time.time())+15
    parts=['GS-TEST-CORE-ACTOR-v1',profile_sha,ch['deployment_id'],ch['project'],ch['branch'],ch['database'],ch['release_id'],ch['lane'],ch['key_id'],ch['transport_review_sha256'],ch['role_review_sha256'],ch['allowlist_sha256'],ch['xid'],str(ch['pid']),sid,str(user),name,kind,str(rid) if rid else '-',ad,str(expire)]
    mac=hmac.new(keys[lane],'|'.join(parts).encode(),hashlib.sha256).hexdigest()
    assert val('SELECT gramsetu_actor_runtime.bind_actor(%s,%s,%s,%s,%s::uuid,%s,%s,%s)',user,sid,name,kind,rid,ad,expire,mac)==user
    result=val('SELECT gramsetu_actor_runtime.'+name+'('+','.join(k+' => %s' for k in args)+')',*[Jsonb(x) if isinstance(x,(dict,list)) else x for x in args.values()])
    assert val('SELECT gramsetu_actor_runtime.confirm_actor()')==user
    if error:raise AssertionError('unexpected TEST core allow')
    admin();db.execute('RELEASE SAVEPOINT core');return result
   except DBError as e:
    db.execute('ROLLBACK TO SAVEPOINT core');db.execute('RELEASE SAVEPOINT core');admin()
    if not error:raise
    assert e.sqlstate in ('42501','P0002','22023'),e
  assert core_rpc(applicant,CO,'list_my_city_commercial_orders',{'p_limit':10},'scoped_list')==[]
  core_rpc(ou,CO,'list_my_city_commercial_orders',{'p_limit':10},'scoped_list',error=True)
  core_rpc(applicant,CO,'read_my_city_commercial_pickup_quote',{'p_scope':uuid4(),'p_slot':slot_id,'p_quantity':1},'offer',uuid4(),error=True)
  print('PASS explicit signed TEST core actor proof and scope-filtered owner read, foreign actor/wrong offer denied; zero LIVE releases')
  # Exact previously signed offer/slot/merchant IDs become synthetic canonical prerequisites only
  # after same profile's verified listing + accepted/custody lot. No fake LIVE release.
  supply=result['source_link_id'] if 'source_link_id' in result else val("SELECT source_link_id FROM marketplace.city_commercial_catalogue_publications WHERE draft_id=%s",draft)
  partner=f['franchise_partner']
  pickup=val("INSERT INTO marketplace.partner_pickup_site_approvals(seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",seller,sku,fs,partner)
  area=val("INSERT INTO marketplace.service_areas(organisation_id,partner_profile_id,state,district,pincode,service_status,daily_capacity) VALUES(%s,%s,'Madhya Pradesh','Ujjain','456001','ACTIVE',10) RETURNING id",fr,partner)
  route=val("INSERT INTO marketplace.fulfilment_routes(inventory_location_id,service_area_id,route_status,distance_m,eta_minutes,is_local_route,packaging_verified) VALUES(%s,%s,'VERIFIED',100,5,true,true) RETURNING id",fs,area)
  db.execute("INSERT INTO marketplace.assisted_pickup_slots(id,pickup_location_id,opens_at,closes_at,capacity,remaining_capacity) VALUES(%s,%s,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 hour',1,1)",(slot_id,fs))
  db.execute("INSERT INTO marketplace.commercial_merchant_accounts(id,provider,mode,provider_account_id,agreement_sha256,verified_by,approved_by,verified_at,approved_at,sales_enabled,verification_enabled) VALUES(%s,'RAZORPAY','test',%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),true,true)",(merchant_id,account,digest('merchant'),verifier,ops))
  ms=val("INSERT INTO marketplace.commercial_merchant_seller_scopes(merchant_account_id,seller_organisation_id,agreement_sha256,verified_by,approved_by,verified_at,approved_at,active) VALUES(%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),true) RETURNING id",merchant_id,seller,digest('merchant seller'),verifier,ops)
  terms_hash=digest('offer and returns')
  db.execute("""INSERT INTO marketplace.city_commercial_offer_scopes(id,listing_id,origin_supply_link_id,pickup_approval_id,route_id,merchant_scope_id,counter_member_id,mode,revision,category_class,pincode,terms_sha256,approval_evidence_sha256,required_compliance_types,required_accepted_types,unit_price_minor,tax_per_unit_minor,pickup_fee_minor,max_quantity,verified_by,approved_by,verified_at,approved_at,valid_until,sales_enabled,fulfilment_enabled)
 VALUES(%s,%s,%s,%s,%s,%s,%s,'test',1,'MP_ART_HANDLOOM','456001',%s,%s,ARRAY['QA_ART'],ARRAY['QA_ART'],2500,0,500,1,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day',false,false)""",(offer_id,listing,supply,pickup,route,ms,f['counter_member'],terms_hash,digest('scope review'),verifier,ops))
  assert val('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',offer_id) is False
  db.execute('UPDATE marketplace.city_commercial_offer_scopes SET sales_enabled=true,fulfilment_enabled=true WHERE id=%s',(offer_id,))
  db.execute("INSERT INTO marketplace.city_commercial_lot_evidence(lot_id,origin_supply_link_id,transfer_id,inspection_evidence_sha256,verified_by,approved_by,verified_at,approved_at) VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp())",(dest,supply,transfer,digest('destination inspection'),verifier,ops))
  assert val('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',offer_id) is True
  # Exact current approved pickup scope, not raw active areas or producer site.
  rogue=val("INSERT INTO marketplace.service_areas(organisation_id,partner_profile_id,state,district,pincode,service_status,daily_capacity) VALUES(%s,%s,'Madhya Pradesh','Ujjain','456099','ACTIVE',100) RETURNING id",fr,partner)
  val("INSERT INTO marketplace.fulfilment_routes(inventory_location_id,service_area_id,route_status,distance_m,eta_minutes,is_local_route,packaging_verified) VALUES(%s,%s,'VERIFIED',100,5,true,true) RETURNING id",fs,rogue)
  # Separately valid same org, SKU, inspected lot, merchant and center,
  # but DIFFERENT reviewed route/PIN, outside exact signed profile offer ID.
  second_area=val("INSERT INTO marketplace.service_areas(organisation_id,partner_profile_id,state,district,pincode,service_status,daily_capacity) VALUES(%s,%s,'Madhya Pradesh','Ujjain','456002','ACTIVE',10) RETURNING id",fr,partner)
  second_route=val("INSERT INTO marketplace.fulfilment_routes(inventory_location_id,service_area_id,route_status,distance_m,eta_minutes,is_local_route,packaging_verified) VALUES(%s,%s,'VERIFIED',200,8,true,true) RETURNING id",fs,second_area)
  second_offer=uuid4()
  db.execute("INSERT INTO marketplace.city_commercial_offer_scopes(id,listing_id,origin_supply_link_id,pickup_approval_id,route_id,merchant_scope_id,counter_member_id,mode,revision,category_class,pincode,terms_sha256,approval_evidence_sha256,required_compliance_types,required_accepted_types,unit_price_minor,tax_per_unit_minor,pickup_fee_minor,max_quantity,verified_by,approved_by,verified_at,approved_at,valid_until,sales_enabled,fulfilment_enabled) SELECT %s,listing_id,origin_supply_link_id,pickup_approval_id,%s,merchant_scope_id,counter_member_id,mode,revision,category_class,'456002',terms_sha256,%s,required_compliance_types,required_accepted_types,unit_price_minor,tax_per_unit_minor,pickup_fee_minor,max_quantity,verified_by,approved_by,verified_at,approved_at,valid_until,sales_enabled,fulfilment_enabled FROM marketplace.city_commercial_offer_scopes WHERE id=%s",(second_offer,second_route,digest('independent secondary reviewed QA route'),offer_id))
  assert val('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',second_offer) is True
  assert val('SELECT marketplace.city_commercial_offer_scope_is_current(%s,false)',second_offer) is True
  assert str(second_offer)!=str(offer_id)
  def coverage(actor,role):
   rows=rpc(actor,APP,'read_my_city_commercial_actor_activations',{})
   a=next(x for x in rows if x['role']==role)
   c=a['pickup_coverage']
   assert set(c)=={'status','rows','limited','exclusive','home_delivery_active','stock_or_slot_reserved'}
   assert c['exclusive'] is False and c['home_delivery_active'] is False and c['stock_or_slot_reserved'] is False
   return c
  expected=[{'district':'Ujjain','pincode':'456001','route_status':'REVIEWED_PICKUP_ROUTE','offer_check':'CURRENT_OFFER_GATE_PASSED'}]
  assert coverage(su,'SELLER')['rows']==expected
  assert coverage(f['franchise_user'],'FRANCHISE')['rows']==expected
  assert all('pickup_coverage' not in x for x in rpc(pu,APP,'read_my_city_commercial_actor_activations',{}))
  assert all('pickup_coverage' not in x for x in rpc(applicant,APP,'read_my_city_commercial_actor_activations',{}))
  rpc(ou,APP,'read_my_city_commercial_actor_activations',{},error=('42501',))
  db.select_actor(su); assert all('pickup_coverage' not in x for x in val('SELECT marketplace.read_my_city_commercial_actor_activations()'));admin()
  print('PASS 0232 actual approved 456001 exact seller/franchise scope; rogue active 456099 route hidden; producer/buyer/foreign/legacy no coverage')
  print('PASS 0234 same-organization 456002 independently current sale and fulfilment gates true but exact profile 456001 only; no whole-coverage claim')
  db.execute('SAVEPOINT coverage_revoke')
  db.execute('UPDATE marketplace.city_commercial_offer_scopes SET sales_enabled=false,fulfilment_enabled=false,revoked_at=clock_timestamp() WHERE id=%s',(offer_id,))
  assert coverage(su,'SELLER')['rows']==[] and coverage(f['franchise_user'],'FRANCHISE')['rows']==[]
  assert val('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',second_offer) is True
  print('PASS 0234 revoked pinned offer returns zero geography while independent same-org second scope remains verified; no fallback')
  db.execute('ROLLBACK TO SAVEPOINT coverage_revoke');db.execute('RELEASE SAVEPOINT coverage_revoke')
  db.execute('SAVEPOINT coverage_stale')
  db.execute("UPDATE marketplace.city_commercial_identity_proofs SET revoked_at=clock_timestamp() WHERE id=(SELECT identity_proof_id FROM marketplace.city_commercial_actor_activations WHERE actor_user_id=%s AND role='FRANCHISE')",(f['franchise_user'],))
  c=coverage(f['franchise_user'],'FRANCHISE');assert c['status']=='CAPABILITY_REVIEW_REQUIRED' and c['rows']==[]
  assert coverage(su,'SELLER')['rows']==[]
  db.execute('ROLLBACK TO SAVEPOINT coverage_stale');db.execute('RELEASE SAVEPOINT coverage_stale')
  assert coverage(su,'SELLER')['rows']==expected
  print('PASS 0232 revoked scope and stale franchise both deny geography; restored current scope exact')

  db.execute("INSERT INTO marketplace.city_commercial_return_policies(offer_scope_id,terms_sha256,general_days,wrong_damaged_days,return_collection_fee_minor,pickup_fee_refund_rule,approval_evidence_sha256,verified_by,approved_by,verified_at,approved_at,valid_until) VALUES(%s,%s,3,7,0,'NONE',%s,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day')",(offer_id,terms_hash,digest('return policy'),verifier,ops))
  quote=core_rpc(applicant,CO,'read_my_city_commercial_pickup_quote',{'p_scope':offer_id,'p_slot':slot_id,'p_quantity':1},'offer',offer_id)
  assert quote['mode']=='test' and quote['total_minor']==3000
  req=dict(p_request_id=uuid4(),p_scope=offer_id,p_slot=slot_id,p_quantity=1,p_reviewed_quote=quote,p_proof_sha256=digest('synthetic pickup proof'),p_confirmed=True)
  order=core_rpc(applicant,CO,'submit_my_city_commercial_pickup',req,'offer',offer_id)
  assert core_rpc(applicant,CO,'submit_my_city_commercial_pickup',req,'offer',offer_id)==order
  assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',dest)==0
  co=coverage(su,'SELLER');assert co['rows']==[{**expected[0],'offer_check':'SALE_OR_STOCK_REVIEW_REQUIRED'}]
  print('PASS 0232 after stock reservation route review remains but current offer gate not passed; no stock/slot claim')

  assert val('SELECT r.inventory_lot_id FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.stock_reservations r ON r.id=c.stock_reservation_id WHERE c.order_id=%s',order)==dest
  assert core_rpc(applicant,CO,'list_my_city_commercial_orders',{'p_limit':10},'scoped_list')[0]['order_id']==str(order)
  assert core_rpc(su,SELL,'accept_city_commercial_pickup_order',dict(p_order_id=order,p_request_id=uuid4(),p_confirmed=True),'order',order)
  cancel=dict(p_order=order,p_request=uuid4(),p_reason='OTHER',p_confirmed=True)
  assert core_rpc(applicant,CO,'request_my_city_commercial_cancel',cancel,'order',order)=='CANCELLED'
  assert core_rpc(applicant,CO,'request_my_city_commercial_cancel',cancel,'order',order)=='CANCELLED'
  assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',dest)==1
  assert val('SELECT count(*) FROM marketplace.city_commercial_live_launch_releases')==0 and val('SELECT count(*) FROM marketplace.payments')==0
  print('PASS exact TEST profile core ₹30 quote, canonical same inspected/custody lot order, exact replay, separate seller accept, buyer cancel and stock restore; no payment/LIVE release')
  db.execute("INSERT INTO gramsetu_test_private.profile_revocations(profile_id) VALUES(%s)",(profid,))
  rpc(su,APP,'read_my_city_commercial_actor_activations',{},error=('42501','P0002'))
  print('PASS 0234 current signed profile revoked, own coverage read denied')
  core_rpc(applicant,CO,'list_my_city_commercial_orders',{'p_limit':10},'scoped_list',error=True)
  assert val('SELECT count(*) FROM marketplace.orders')==1 and val('SELECT count(*) FROM marketplace.payments')==0 and val('SELECT count(*) FROM marketplace.city_commercial_live_launch_releases')==0
 admin();db.execute('ROLLBACK');assert val('SELECT gramsetu_ops_private.reviewed_wiring()') is False and [val('SELECT count(*) FROM marketplace.'+t) for t in tables]==before
 print('PASS outer rollback removes all temporary records and overrides')
finally:db.close()
