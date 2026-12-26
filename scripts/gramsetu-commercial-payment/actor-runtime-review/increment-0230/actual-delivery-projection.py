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
contract.update({'read_my_city_commercial_enrollments':{'resource_kind':'self_list','resource_key':None},'list_my_reviewed_packet_actions':{'resource_kind':'self_list','resource_key':None},'resolve_my_reviewed_packet_action':{'resource_kind':'reviewed_packet_action','resource_key':'p_handle'}})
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

VER='gs_ops_verifier_rpc';OPS='gs_ops_activator_rpc';keys={l:secrets.token_bytes(32) for l in (APP,VER,OPS)}
contract.update({'list_my_city_commercial_enrollment_review_work':{'resource_kind':'assigned_list','resource_key':None},
'submit_city_commercial_delivery_enrollment':{'resource_kind':'enrollment_policy','resource_key':'p_policy_id'},'read_my_city_commercial_delivery_status':{'resource_kind':'self_list','resource_key':None},'approve_my_city_commercial_delivery_assignment':{'resource_kind':'assignment','resource_key':'p_assignment'},'act_my_city_commercial_enrollment_review':{'resource_kind':'assignment','resource_key':'p_assignment'},'issue_my_city_commercial_membership_document':{'resource_kind':'enrollment_document_policy','resource_key':'p_enrollment_id'},'read_my_city_commercial_membership_document':{'resource_kind':'document','resource_key':'p_document_id'},'list_my_city_commercial_membership_documents':{'resource_kind':'self_list','resource_key':None}})
try:
 assert val('SELECT current_database()')=='gramsetu_stock_test_918273645abc'
 db.execute('BEGIN ISOLATION LEVEL READ COMMITTED')
 foreign_staff=uuid4()
 for u in (applicant,outsider,verifier,ops,independent_v,independent_o,foreign_staff):db.execute('INSERT INTO neon_auth."user"(id,"emailVerified",email) VALUES(%s,true,%s)',(u,'qa-'+str(u)+'@example.test'))
 for u,l in ((verifier,'VERIFIER'),(ops,'OPERATIONS_ADMIN'),(independent_v,'VERIFIER'),(independent_o,'OPERATIONS_ADMIN'),(foreign_staff,'VERIFIER')):db.execute('INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,%s)',(u,l))
 actors={APP:[applicant,outsider],VER:[verifier,foreign_staff],OPS:[ops]};offer_id,slot_id,merchant_id=uuid4(),uuid4(),uuid4();account='acc_QAPROFILE'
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
 profile_sha=insert_profile(manifest)
 for l in [APP,VER,OPS]:
  pin=lane_pins[l];db.execute("""INSERT INTO gramsetu_ops_private.lane_binding(lane,project_id,branch_id,database_name,deployment_id,key_id,key_material,transport_review_sha256,role_review_sha256,allowlist_sha256,valid_from,valid_until) VALUES(%s,%s,%s,%s,%s,%s,decode(%s,'hex'),%s,%s,%s,to_timestamp(%s),to_timestamp(%s))""",(l,manifest['project'],manifest['branch'],manifest['database'],manifest['deployment_id'],pin['key_id'],keys[l].hex(),pin['transport_review_sha256'],pin['role_review_sha256'],pin['allowlist_sha256'],now,until))

 notice='GRAMSETU-REGISTRATION-PRIVACY-1.0';terms=digest('terms');privacy=digest('privacy')
 policy=val("INSERT INTO marketplace.city_commercial_enrollment_policies(role,terms_version,terms_sha256,privacy_version,privacy_sha256,business_approval_sha256,effective_at,enabled) VALUES('DELIVERY','QA-DELIVERY-1',%s,%s,%s,%s,clock_timestamp(),true) RETURNING id",terms,notice,privacy,digest('approval'))
 form={'application_type':'DELIVERY','schema_version':'gramsetu-registration/1.2','client_state':'SUBMITTED','organisation':{'organisation_type':'LOCAL_PARTNER','public_name':'QA delivery partner'},'applicant':{'representative_name':'QA synthetic driver'},'operating_site':{'site_name':'QA delivery base','village':'QA village','state':'Madhya Pradesh','district':'Ujjain','pincode':'456001'},'profile':{'partner_type':'DELIVERY'},'evidence':{'upload_status':'NOT_ENABLED_PRIVATE_EVIDENCE_REQUIRED'},'consent':{'notice_version':notice,'application_processing':True,'accuracy_declaration':True,'approval_boundary_acknowledged':True}}
 consent={'privacy_notice_version':notice,'application_processing':True,'accuracy_declaration':True,'approval_boundary_acknowledged':True}
 args=dict(p_policy_id=policy,p_terms_sha256=terms,p_privacy_sha256=privacy,p_payload=form,p_consent=consent,p_request_id=uuid4(),p_confirmed=True)
 submit='submit_city_commercial_delivery_enrollment';read='read_my_city_commercial_delivery_status';issue='issue_my_city_commercial_membership_document';docread='read_my_city_commercial_membership_document';approve='approve_my_city_commercial_delivery_assignment';act='act_my_city_commercial_enrollment_review'
 assert rpc(applicant,APP,submit,args,role='DELIVERY',policy=policy,expire=True,error=('42501',)) is None
 rpc(applicant,APP,submit,args,role='BUYER',policy=policy,error=('42501',))
 rpc(applicant,APP,submit,args,role='DELIVERY',policy=policy,override={**args,'p_terms_sha256':digest('wrong')},error=('42501',))
 eid=rpc(applicant,APP,submit,args,role='DELIVERY',policy=policy);assert rpc(applicant,APP,submit,args,role='DELIVERY',policy=policy)==eid
 assert rpc(applicant,APP,read,{},role='DELIVERY')[0]['admission_id'] is None
 assert rpc(outsider,APP,read,{},role='DELIVERY')==[]
 docs={kind:val("INSERT INTO marketplace.city_commercial_membership_document_policies(enrollment_policy_id,kind,template_version,template_sha256,business_approval_sha256,enabled,effective_at,expires_at) VALUES(%s,%s,'QA-DELIVERY-DOC-1',%s,%s,true,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",policy,kind,digest(kind+' template'),digest(kind+' approval')) for kind in ('AGREEMENT_RECEIPT','ROLE_CARD','MEMBERSHIP_CERTIFICATE')}
 def issueargs(k):return dict(p_enrollment_id=eid,p_document_policy_id=docs[k],p_request_id=uuid4(),p_confirmed=True)
 agreement=rpc(applicant,APP,issue,issueargs('AGREEMENT_RECEIPT'),role='DELIVERY',policy=policy,aux=docs['AGREEMENT_RECEIPT']); assert rpc(applicant,APP,docread,{'p_document_id':agreement})['status']=='ACCEPTANCE_RECEIPT'
 rpc(applicant,APP,issue,issueargs('ROLE_CARD'),role='DELIVERY',policy=policy,aux=docs['ROLE_CARD'],error=('55000',))
 manifest_id=val("INSERT INTO marketplace.city_commercial_evidence_manifests(enrollment_id,manifest_sha256,private_storage_reference,expires_at) VALUES(%s,%s,%s,clock_timestamp()+interval '1 day') RETURNING id",eid,digest('manifest'),uuid4())
 val("INSERT INTO marketplace.city_commercial_identity_proofs(enrollment_id,verified_user_id,identity_manifest_sha256,private_identity_reference,verified_at,expires_at) VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",eid,applicant,digest('identity'),uuid4())
 ass=val("INSERT INTO marketplace.city_commercial_enrollment_review_assignments(enrollment_id,evidence_manifest_id,reviewer_id,operations_id,private_review_evidence_sha256,expires_at) VALUES(%s,%s,%s,%s,%s,clock_timestamp()+interval '1 day') RETURNING id",eid,manifest_id,verifier,ops,digest('review'))
 r=lambda action:dict(p_assignment=ass,p_request_id=uuid4(),p_action=action,p_confirmed=True)
 rpc(verifier,VER,act,r('ATTEST'));rpc(ops,OPS,act,r('BIND_PENDING'))
 val("INSERT INTO marketplace.city_commercial_activation_site_reviews(enrollment_id,evidence_manifest_id,verifier_id,site_evidence_sha256,site_name,state,district,village,pincode,verified_at,expires_at) VALUES(%s,%s,%s,%s,'QA delivery base','Madhya Pradesh','Ujjain','QA village','456001',clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",eid,manifest_id,verifier,digest('site'))
 work='list_my_city_commercial_enrollment_review_work';wargs={'p_limit':30}
 def view(user,lane):return next(x for x in rpc(user,lane,work,wargs) if x['assignment_id']==str(ass))
 before=view(ops,OPS);assert before['role']=='DELIVERY' and not before['transport_ready'] and not before['admission_recorded'] and not before['admission_current'] and not before['can_approve_delivery'] and not before['can_activate'] and not before['home_delivery_active']
 assert rpc(foreign_staff,VER,work,wargs)==[]
 rpc(ops,OPS,work,wargs,expire=True,error=('42501',))
 rpc(applicant,APP,work,wargs,error=('42501',))
 ap=dict(p_assignment=ass,p_request_id=uuid4(),p_confirmed=True)
 rpc(ops,OPS,approve,ap,role='DELIVERY',error=('55000',));rpc(verifier,VER,approve,ap,role='DELIVERY',error=('42501',));rpc(ops,OPS,approve,{**ap,'p_assignment':uuid4()},role='DELIVERY',error=('42501',))
 vehicle=val("INSERT INTO marketplace.city_commercial_delivery_transport_reviews(enrollment_id,evidence_manifest_id,verifier_id,transport_mode,safety_training_evidence_sha256,applicable_document_review_sha256,motor_document_evidence_sha256,private_transport_reference,max_load_grams,max_daily_deliveries,max_route_km,verified_at,expires_at) VALUES(%s,%s,%s,'MOTOR_TWO_WHEELER',%s,%s,%s,%s,5000,10,15,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",eid,manifest_id,verifier,digest('safety'),digest('docs'),digest('motor docs'),uuid4())
 ready=view(ops,OPS);assert ready['transport_ready'] and ready['can_approve_delivery'] and not ready['admission_recorded'] and not ready['can_activate']
 reviewer_view=view(verifier,VER);assert reviewer_view['transport_ready'] and not reviewer_view['can_approve_delivery']
 assert not ({'private_review_evidence_sha256','private_transport_reference','transport_review_id','evidence_manifest_id','identity_proof_id'} & set(ready))
 result=rpc(ops,OPS,approve,ap,role='DELIVERY');assert result['home_delivery_active'] is False
 assert result==rpc(ops,OPS,approve,ap,role='DELIVERY')
 for kind in ('ROLE_CARD','MEMBERSHIP_CERTIFICATE'):
  doc=rpc(applicant,APP,issue,issueargs(kind),role='DELIVERY',policy=policy,aux=docs[kind]);m=rpc(applicant,APP,docread,{'p_document_id':doc});assert m['role']=='DELIVERY' and m['status']=='CURRENT_GRAMSETU_ROLE' and not m['official_government_credential'];assert rpc(outsider,APP,docread,{'p_document_id':doc}) is None
 assert rpc(applicant,APP,read,{},role='DELIVERY')[0]['admission_current'] is True
 for user,lane in [(verifier,VER),(ops,OPS)]:
  current=view(user,lane);assert current['admission_recorded'] and current['admission_current'] and current['activation_recorded'] and current['capability_current'] and not current['can_activate'] and not current['can_approve_delivery'] and not current['home_delivery_active']
 admin();db.execute('UPDATE marketplace.city_commercial_delivery_transport_reviews SET revoked_at=clock_timestamp() WHERE id=%s',(vehicle,))
 revoked=view(ops,OPS);assert revoked['admission_recorded'] and not revoked['admission_current'] and not revoked['capability_current'] and not revoked['transport_ready'] and not revoked['can_approve_delivery']
 admin();db.execute('UPDATE marketplace.city_commercial_enrollment_review_assignments SET revoked_at=clock_timestamp() WHERE id=%s',(ass,))
 assert rpc(ops,OPS,work,wargs)==[] and rpc(verifier,VER,work,wargs)==[]
 # Historical expired assignment must not expose prior current or stale admission state.
 val("INSERT INTO marketplace.city_commercial_enrollment_review_assignments(enrollment_id,evidence_manifest_id,reviewer_id,operations_id,private_review_evidence_sha256,assigned_at,expires_at) VALUES(%s,%s,%s,%s,%s,clock_timestamp()-interval '2 day',clock_timestamp()-interval '1 day') RETURNING id",eid,manifest_id,verifier,ops,digest('expired assignment'))
 assert rpc(ops,OPS,work,wargs)==[] and rpc(verifier,VER,work,wargs)==[]
 print('PASS 0230 native signed TEST assigned delivery preflight/readback: prior transport absent, Ops exact ready, verifier view-only, admission current, revoked transport disables approval/current, revoked/expired assignment hidden, foreign staff and applicant denied/excluded; no private evidence or home activation')
 print('PASS signed TEST typed delivery applicant replay, independent assigned verifier+Ops, admission only after exact transport/site/identity, private agreement/card/certificate, foreign/expired/wrong scope denials; no home activation')
 admin();db.execute('ROLLBACK');assert val('SELECT count(*) FROM marketplace.city_commercial_delivery_admissions')==0;print('PASS all fixture state rolled back')
finally:db.close()
