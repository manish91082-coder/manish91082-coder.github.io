"""LOCAL disposable 0206 six typed wrapper proof + actual canonical test business path.
No hosted calls, real release, real Auth accounts, QA transport key or funds.
Only one outer synthetic transaction, with explicit local-only gate substitutions.
All fixture state and overrides rolled back. Cross-transaction replay is NOT proven here."""
import os,sys,json,subprocess,time,hmac,hashlib,secrets
from pathlib import Path
from uuid import UUID,uuid4,uuid5
from decimal import Decimal
from contextlib import contextmanager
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
class DB:
 def __init__(self):
  self.p=subprocess.Popen(['node',str(D/'0210-local-db-adapter.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True);assert json.loads(self.p.stdout.readline())=={'ready':True}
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
A,V,O='gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc'
keys={lane:secrets.token_bytes(32) for lane in [A,V,O]}
contract=json.loads((D/'0209-operational-first-tranche.json').read_text())
digest=lambda x:hashlib.sha256(x.encode()).hexdigest()
jsoncanon=lambda args:json.dumps(args,sort_keys=True,separators=(',',':'),ensure_ascii=False,default=str)
buyer,applicant,verifier,ops,independent_v,independent_o,outsider=[uuid4() for _ in range(7)]
def grant(user,lane,route,args,role=None,policy=None,aux=None):
 info=contract[route];kind=info['resource_kind'];rid=args.get(info['resource_key']) if info['resource_key'] else None
 row=dict(id=str(uuid4()),lane=lane,actor_user_id=str(user),operation=route,resource_kind=kind,resource_id=rid,aux_id=aux,application_role=role,policy_id=policy,approved_args_sha256=digest(jsoncanon(args)),scope_sha256='a'*64,review_evidence_sha256=digest('synthetic local review'),independent_reviewer_id=str(independent_v),independent_approver_id=str(independent_o),valid_from=datetime.now(timezone.utc).isoformat(),valid_until=(datetime.now(timezone.utc)+timedelta(minutes=4)).isoformat(),revoked_at=None)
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
  parts=['GS-OPS-ACTOR-v1',c['deployment_id'],c['project'],c['branch'],c['database'],str(gid),c['lane'],c['key_id'],c['transport_review_sha256'],c['role_review_sha256'],c['allowlist_sha256'],c['scope_sha256'],c['xid'],str(c['pid']),sid,str(claim),route,kind,str(rid) if rid else '-',argsha,str(expiry)]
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
try:
 assert val('SELECT current_database()')=='gramsetu_stock_test_918273645abc';assert val('SELECT gramsetu_ops_private.reviewed_wiring()') is False
 tables=['city_commercial_enrollments','city_commercial_actor_activations','city_commercial_membership_documents','orders','payments','inventory_lots','city_commercial_live_launch_releases']
 before=[val('SELECT count(*) FROM marketplace.'+t) for t in tables];assert before==[0]*len(tables)
 db.execute('BEGIN')
 # Only closed local fixture admission gates altered, HMAC/ACL/scope and canonical bodies remain exact.
 sqlreplace('gramsetu_ops_private.reviewed_wiring()','SELECT false','SELECT true')
 sqlreplace('gramsetu_ops_private.current_lane()', "current_database()~*'test|synthetic|qa|sandbox|disposable'", "current_database()<>'gramsetu_stock_test_918273645abc'")
 sqlreplace('gramsetu_ops_private.current_lane()', 'b.database_name<>current_database()', "b.database_name<>'gramsetu_fixture'")
 for u in [buyer,applicant,verifier,ops,independent_v,independent_o,outsider]:db.execute('INSERT INTO neon_auth."user"(id,"emailVerified") VALUES(%s,true)',(u,))
 for u,l in [(verifier,'VERIFIER'),(ops,'OPERATIONS_ADMIN'),(independent_v,'VERIFIER'),(independent_o,'OPERATIONS_ADMIN')]:db.execute('INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,%s)',(u,l))
 for i,l in enumerate([A,V,O]):
  allow=val('SELECT gramsetu_ops_private.effective_allowlist_sha(%s)',l)
  db.execute("""INSERT INTO gramsetu_ops_private.lane_binding(lane,project_id,branch_id,database_name,deployment_id,key_id,key_material,transport_review_sha256,role_review_sha256,allowlist_sha256,valid_from,valid_until) VALUES(%s,'synthetic-local','br-localfixture','gramsetu_fixture','dpl_LOCALONLY',%s,decode(%s,'hex'),%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '10 min')""",(l,'localkey'+str(i),keys[l].hex(),digest('local transport'),digest(l),allow))
 notice='GRAMSETU-REGISTRATION-PRIVACY-1.0';consent={'privacy_notice_version':notice,'application_processing':True,'accuracy_declaration':True,'approval_boundary_acknowledged':True}
 policies={}
 for role in ['BUYER','SELLER']:
  terms,privacy=digest(role+' terms'),digest(role+' privacy')
  pid=val("""INSERT INTO marketplace.city_commercial_enrollment_policies(role,terms_version,terms_sha256,privacy_version,privacy_sha256,business_approval_sha256,effective_at,enabled) VALUES(%s,'QA-LOCAL-0210',%s,%s,%s,%s,clock_timestamp(),true) RETURNING id""",role,terms,notice,privacy,digest(role+' approval'))
  policies[role]=(pid,terms,privacy)
 def submit_args(role,payload):
  p,t,h=policies[role];return dict(p_role=role,p_policy_id=p,p_terms_sha256=t,p_privacy_sha256=h,p_payload=payload,p_consent=consent,p_request_id=uuid4(),p_confirmed=True)
 def identity(eid,u):return val("""INSERT INTO marketplace.city_commercial_identity_proofs(enrollment_id,verified_user_id,identity_manifest_sha256,private_identity_reference,verified_at,expires_at) VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id""",eid,u,digest(str(eid)),uuid4())
 bp=policies['BUYER'][0]
 pol=rpc(buyer,A,'read_city_commercial_enrollment_policy',{'p_role':'BUYER'},role='BUYER',policy=bp);assert pol['terms_sha256']==policies['BUYER'][1]
 bargs=submit_args('BUYER',None)
 rpc(buyer,A,'submit_city_commercial_enrollment',bargs,role='BUYER',policy=bp,override={**bargs,'p_request_id':uuid4()},error=('42501',))
 rpc(buyer,A,'submit_city_commercial_enrollment',bargs,role='BUYER',policy=bp,claim_actor=outsider,error=('42501',))
 rpc(buyer,A,'submit_city_commercial_enrollment',bargs,role='BUYER',policy=bp,expire=True,error=('42501',))
 rpc(buyer,A,'submit_city_commercial_enrollment',bargs,role='BUYER',policy=bp,do_rollback=True)
 assert val('SELECT count(*) FROM marketplace.city_commercial_enrollments')==0
 be=rpc(buyer,A,'submit_city_commercial_enrollment',bargs,role='BUYER',policy=bp)
 assert rpc(buyer,A,'submit_city_commercial_enrollment',bargs,role='BUYER',policy=bp)==be
 assert len(rpc(buyer,A,'read_my_city_commercial_enrollments',{}))==1
 assert rpc(outsider,A,'read_my_city_commercial_enrollments',{})==[]
 act=dict(p_enrollment_id=be,p_request_id=uuid4(),p_confirmed=True)
 rpc(buyer,A,'activate_my_city_commercial_buyer',act,role='BUYER',error=('55000',))
 identity(be,buyer)
 assert rpc(buyer,A,'activate_my_city_commercial_buyer',act,role='BUYER')
 assert rpc(buyer,A,'read_my_city_commercial_actor_activations',{})[0]['capability_current']
 def template(role,kind):return val("""INSERT INTO marketplace.city_commercial_membership_document_policies(enrollment_policy_id,kind,template_version,template_sha256,business_approval_sha256,enabled,effective_at,expires_at) VALUES(%s,%s,'QA-LOCAL-0210',%s,%s,true,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id""",policies[role][0],kind,digest(kind),digest(kind+' approval'))
 def issue(u,eid,policy):
  return rpc(u,A,'issue_my_city_commercial_membership_document',dict(p_enrollment_id=eid,p_document_policy_id=policy,p_request_id=uuid4(),p_confirmed=True),aux=policy)
 bd=issue(buyer,be,template('BUYER','MEMBERSHIP_CERTIFICATE'))
 assert rpc(buyer,A,'read_my_city_commercial_membership_document',{'p_document_id':bd})['status']=='CURRENT_GRAMSETU_ROLE'
 assert rpc(outsider,A,'read_my_city_commercial_membership_document',{'p_document_id':bd}) is None
 assert len(rpc(buyer,A,'list_my_city_commercial_membership_documents',{}))==1
 print('PASS native exact buyer policy/submit/replay/rollback/verified activation/private certificate/outsider/mismatch/expiry')
 payload={'application_type':'SELLER','schema_version':'gramsetu-registration/1.2','client_state':'SUBMITTED','organisation':{'organisation_type':'SELLER','public_name':'Synthetic QA Seller'},'applicant':{'representative_name':'Synthetic QA only'},'operating_site':{'site_name':'Synthetic QA site','village':'Synthetic QA village','state':'Madhya Pradesh','district':'Ujjain','pincode':'456001'},'profile':{},'evidence':{'upload_status':'NOT_ENABLED_PRIVATE_EVIDENCE_REQUIRED'},'consent':{'notice_version':notice,'application_processing':True,'accuracy_declaration':True,'approval_boundary_acknowledged':True}}
 se=rpc(applicant,A,'submit_city_commercial_enrollment',submit_args('SELLER',payload),role='SELLER',policy=policies['SELLER'][0])
 intake=rpc(applicant,A,'read_my_city_commercial_enrollments',{})[0]['intake_id']
 for event,decision in [('STARTED_REVIEW','REVIEW_STARTED'),('APPROVED_IN_PRINCIPLE','PRELIMINARY_REVIEW_PASSED')]:
  rpc(verifier,V,'review_registration',dict(p_registration_intake_id=intake,p_event_type=event,p_decision_code=decision,p_idempotency_key=uuid4(),p_event_payload={}))
 proof=digest('seller local evidence');mf=val("""INSERT INTO marketplace.city_commercial_evidence_manifests(enrollment_id,manifest_sha256,private_storage_reference,expires_at) VALUES(%s,%s,%s,clock_timestamp()+interval '1 day') RETURNING id""",se,proof,uuid4())
 aid=val("""INSERT INTO marketplace.city_commercial_enrollment_review_assignments(enrollment_id,evidence_manifest_id,reviewer_id,operations_id,private_review_evidence_sha256,expires_at) VALUES(%s,%s,%s,%s,%s,clock_timestamp()+interval '1 day') RETURNING id""",se,mf,verifier,ops,digest('local private review'))
 # Three revoked direct methods are denied even with pre-0210 exact grant rows.
 for lane,user,route,args in [(V,verifier,'attest_city_commercial_business_role',dict(p_enrollment_id=se,p_manifest_sha256=proof,p_request_id=uuid4(),p_confirmed=True)),(O,ops,'bind_city_commercial_pending_role',dict(p_enrollment_id=se,p_request_id=uuid4(),p_confirmed=True)),(O,ops,'activate_city_commercial_business_role',dict(p_enrollment_id=se,p_request_id=uuid4(),p_confirmed=True))]:
  info=contract[route];assert not val('SELECT has_function_privilege(%s,%s,%s)',lane,info['signature'],'EXECUTE')
  rpc(user,lane,route,args,error=('42501',))
 # Exact grant for forged assignment still cannot access canonical workqueue assignment.
 rpc(verifier,V,'act_my_city_commercial_enrollment_review',dict(p_assignment=uuid4(),p_request_id=uuid4(),p_action='ATTEST',p_confirmed=True),error=('42501','55000','P0002'))
 print('PASS three direct staff methods ACL + signed grant admission denied, forged assignment denied')
 assert rpc(verifier,V,'list_my_city_commercial_enrollment_review_work',{'p_limit':30})[0]['can_attest']
 rpc(verifier,V,'act_my_city_commercial_enrollment_review',dict(p_assignment=aid,p_request_id=uuid4(),p_action='BIND_PENDING',p_confirmed=True),error=('42501',))
 assert rpc(verifier,V,'act_my_city_commercial_enrollment_review',dict(p_assignment=aid,p_request_id=uuid4(),p_action='ATTEST',p_confirmed=True))['status']=='ATTESTED'
 assert rpc(ops,O,'act_my_city_commercial_enrollment_review',dict(p_assignment=aid,p_request_id=uuid4(),p_action='BIND_PENDING',p_confirmed=True))['status']=='PENDING_ROLE'
 identity(se,applicant)
 val("""INSERT INTO marketplace.city_commercial_activation_site_reviews(enrollment_id,evidence_manifest_id,verifier_id,site_evidence_sha256,site_name,state,district,village,pincode,verified_at,expires_at) VALUES(%s,%s,%s,%s,'Synthetic QA site','Madhya Pradesh','Ujjain','Synthetic QA village','456001',clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id""",se,mf,verifier,digest('local site'))
 assert rpc(ops,O,'act_my_city_commercial_enrollment_review',dict(p_assignment=aid,p_request_id=uuid4(),p_action='ACTIVATE',p_confirmed=True))['status']=='VERIFIED_CAPABILITY'
 sd=issue(applicant,se,template('SELLER','ROLE_CARD'))
 assert rpc(applicant,A,'read_my_city_commercial_membership_document',{'p_document_id':sd})['status']=='CURRENT_GRAMSETU_ROLE'
 assert rpc(buyer,A,'read_my_city_commercial_membership_document',{'p_document_id':sd}) is None
 # Stored grant revocation, wrong lane and independent reviewer expiry all fail closed.
 grantread=grant(buyer,A,'read_my_city_commercial_enrollments',{})
 db.execute('UPDATE gramsetu_ops_private.operation_grants SET revoked_at=clock_timestamp() WHERE id=%s',(grantread,))
 rpc(buyer,A,'read_my_city_commercial_enrollments',{},gid=grantread,error=('42501',))
 mismatch=grant(verifier,V,'list_my_city_commercial_enrollment_review_work',{'p_limit':30})
 rpc(verifier,O,'list_my_city_commercial_enrollment_review_work',{'p_limit':30},gid=mismatch,error=('P0002','42501'))
 db.execute('SAVEPOINT revoke_independent')
 db.execute("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='VERIFIER'",(independent_v,))
 rpc(buyer,A,'read_my_city_commercial_enrollments',{},error=('42501',))
 db.execute('ROLLBACK TO SAVEPOINT revoke_independent');db.execute('RELEASE SAVEPOINT revoke_independent')
 db.execute("UPDATE marketplace.city_commercial_enrollment_review_assignments SET revoked_at=clock_timestamp() WHERE id=%s",(aid,))
 rpc(ops,O,'act_my_city_commercial_enrollment_review',dict(p_assignment=aid,p_request_id=uuid4(),p_action='ACTIVATE',p_confirmed=True),error=('42501','55000'))
 assert rpc(ops,O,'list_my_city_commercial_enrollment_review_work',{'p_limit':30})==[]
 print('PASS stored grant revocation, wrong lane, independent reviewer revoked and assignment revoked')
 print('PASS native exact seller submit/independent verifier review+assignment/Ops bind+activation/private role card/outsider')
 assert [val('SELECT count(*) FROM marketplace.'+t) for t in tables[-4:]]==[0]*4
 admin();db.execute('ROLLBACK');assert val('SELECT gramsetu_ops_private.reviewed_wiring()') is False;assert [val('SELECT count(*) FROM marketplace.'+t) for t in tables]==before
 assert val('SELECT count(*) FROM gramsetu_ops_private.operation_grants')==0
 print('PASS outer rollback: no actual enrollment, actors, docs, order, payment, inventory, release or ephemeral grants remain')
finally:
 db.close()
