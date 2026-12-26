"""LOCAL disposable 0206 six typed wrapper proof + actual canonical test business path.
No hosted calls, real release, real Auth accounts, QA transport key or funds.
Only one outer synthetic transaction, with exact signed TEST profile and no gate overrides.
All fixture state and overrides rolled back. Separate tests prove cross-transaction replay."""
import os,sys,json,subprocess,time,hmac,hashlib,secrets
from pathlib import Path
from uuid import UUID,uuid4,uuid5
from decimal import Decimal
from datetime import datetime,timedelta,timezone
from contextlib import contextmanager
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/'increment-0223'))
from review_local_errors import DBError,Jsonb
from authentic_actors import qa_commercial_actors,qa_text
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
  self.p=subprocess.Popen(['node',str(D.parent/'0210-local-db-adapter.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True);assert json.loads(self.p.stdout.readline())=={'ready':True}
  self.actor=None;self.seq=0
 def execute(self,sql,args=(),*more):
  if more:args=(args,*more)
  elif not isinstance(args,(tuple,list)):args=(args,)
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
allowed_fixture={'submit_city_commercial_enrollment','activate_my_city_commercial_buyer','read_my_city_commercial_enrollments','review_registration','attest_city_commercial_business_role','bind_city_commercial_pending_role','activate_city_commercial_business_role','dispatch_city_inventory_custody','receive_city_inventory_custody','list_city_commercial_pickup_offers'}
run=uuid4();release=uuid4();db=DB()
def val(q,*a):return db.execute(q,a).fetchone()[0]
def admin():db.execute('SET SESSION AUTHORIZATION postgres');db.select_admin();assert val('SELECT session_user')=='postgres' and val('SELECT current_user')=='postgres'
def reset_proof():
 for k in ('actor','session_sha','route','resource_kind','resource','args_sha','expiry','proof'):
  db.execute("SELECT set_config(%s,'',true)",('gramsetu.live_'+k,))
live_keys={r:secrets.token_bytes(32) for r in ('gs_live_customer_rpc','gs_live_seller_rpc')}
method_info={'list_my_city_commercial_orders':('scoped_list',None),'read_my_city_commercial_pickup_quote':('offer','p_scope'),'submit_my_city_commercial_pickup':('offer','p_scope'),'read_my_city_commercial_cancel':('order','p_order'),'request_my_city_commercial_cancel':('order','p_order'),'accept_city_commercial_pickup_order':('order','p_order_id')}
def actor_rpc(user,lane,name,args,expect_error=None,rollback=False,session_sha=None):
 admin();reset_proof();db.execute('SAVEPOINT wrapped_rpc')
 try:
  db.execute('SET SESSION AUTHORIZATION '+lane)
  c=val('SELECT gramsetu_actor_runtime.challenge()');assert c['test_profile_sha256']==profile_sha
  # Compatible v2 exact UTF-8 sorted JSON primitive args, UUID->str; arrays order.
  payload=json.dumps(args,sort_keys=True,separators=(',',':'),ensure_ascii=False,default=str)
  digest=hashlib.sha256(payload.encode()).hexdigest();kind,resource_key=method_info[name];rid=str(args[resource_key]) if resource_key else None
  session_sha=session_sha or hashlib.sha256(('local genuine fixture identity '+str(user)).encode()).hexdigest();expiry=int(time.time())+15
  parts=['GS-TEST-CORE-ACTOR-v1',profile_sha,c['deployment_id'],c['project'],c['branch'],c['database'],c['release_id'],c['lane'],c['key_id'],c['transport_review_sha256'],c['role_review_sha256'],c['allowlist_sha256'],c['xid'],str(c['pid']),session_sha,str(user),name,kind,rid or '-',digest,str(expiry)]
  proof=hmac.new(live_keys[lane],'|'.join(parts).encode(),hashlib.sha256).hexdigest()
  bound=val('SELECT gramsetu_actor_runtime.bind_actor(%s,%s,%s,%s,%s::uuid,%s,%s,%s)',user,session_sha,name,kind,rid,digest,expiry,proof)
  assert bound==user
  vals=[Jsonb(a) if isinstance(a,(dict,list)) else a for a in args.values()]
  result=val('SELECT gramsetu_actor_runtime.'+name+'('+','.join(k+' => %s' for k in args)+')',*vals)
  assert val('SELECT gramsetu_actor_runtime.confirm_actor()')==user
  if expect_error:raise AssertionError('expected denial '+name)
  admin()
  if rollback:db.execute('ROLLBACK TO SAVEPOINT wrapped_rpc')
  db.execute('RELEASE SAVEPOINT wrapped_rpc');admin();reset_proof()
  return result
 except DBError as e:
  db.execute('ROLLBACK TO SAVEPOINT wrapped_rpc');db.execute('RELEASE SAVEPOINT wrapped_rpc');admin();reset_proof()
  if not expect_error:raise
  assert e.sqlstate in expect_error,(name,e.sqlstate,str(e))
  return None

def reset():
 for k in ['grant','actor','session_sha','route','kind','resource','args_sha','expiry','proof']:
  db.execute("SELECT set_config(%s,'',true)",('gramsetu.ops_'+k,))
A,V,O='gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc'
CS,CP,CV,CO,R,I,DSP,RCV=['gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc']
AB,AS,AC,AW,AO=['gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc','gs_ops_aftercare_support_rpc','gs_ops_aftercare_assign_rpc']
ops_keys={lane:secrets.token_bytes(32) for lane in [A,V,O,CS,CP,CV,CO,R,I,DSP,RCV,AB,AS,AC,AW,AO]}
contract=json.loads((D.parent/'0210-operational-external-routes.json').read_text())
contract.update(json.loads((D.parent/'0212-external-route-manifest.json').read_text()))
aftercare_manifest=json.loads((D.parent/'increment-0223/0223-route-manifest.json').read_text());contract.update(aftercare_manifest)
contract.update({'list_my_reviewed_packet_actions':{'resource_kind':'self_list','resource_key':None},'resolve_my_reviewed_packet_action':{'resource_kind':'reviewed_packet_action','resource_key':'p_handle'}})
digest=lambda x:hashlib.sha256(x.encode()).hexdigest()
jsoncanon=lambda args:json.dumps(args,sort_keys=True,separators=(',',':'),ensure_ascii=False,default=str)
buyer,applicant,verifier,ops,independent_v,independent_o,outsider=[uuid4() for _ in range(7)]
def grant(user,lane,route,args,role=None,policy=None,aux=None,evidence=None):
 info=contract[route];kind=info['resource_kind'];rid=args.get(info['resource_key']) if info['resource_key'] else None
 row=dict(id=str(uuid4()),lane=lane,actor_user_id=str(user),operation=route,resource_kind=kind,resource_id=rid,aux_id=aux,application_role=role,policy_id=policy,approved_args_sha256=digest(jsoncanon(args)),scope_sha256='a'*64,review_evidence_sha256=evidence or digest('synthetic local review'),independent_reviewer_id=str(independent_v),independent_approver_id=str(independent_o),valid_from=datetime.now(timezone.utc).isoformat(),valid_until=(datetime.now(timezone.utc)+timedelta(minutes=4)).isoformat(),revoked_at=None)
 return val("""WITH g AS (SELECT jsonb_populate_record(NULL::gramsetu_ops_private.operation_grants,%s::jsonb) r),h AS (SELECT jsonb_populate_record(r,jsonb_build_object('scope_sha256',gramsetu_ops_private.grant_scope_sha(r))) r FROM g) INSERT INTO gramsetu_ops_private.operation_grants SELECT (r).* FROM h RETURNING id""",Jsonb(row))
def ops_rpc(user,lane,route,args,role=None,policy=None,aux=None,error=None,override=None,do_rollback=False,gid=None,claim_actor=None,expire=False,session_sha=None):
 admin();reset();db.execute('SAVEPOINT op')
 try:
  if gid is None:gid=grant(user,lane,route,args,role,policy,aux)
  db.execute('SET SESSION AUTHORIZATION '+lane)
  c=val("SELECT gramsetu_ops_runtime.challenge(%s)",gid);assert c["test_profile_sha256"]==profile_sha
  call_args=args if override is None else override
  info=contract[route];kind=info['resource_kind'];rid=call_args.get(info['resource_key']) if info['resource_key'] else None
  argsha=digest(jsoncanon(call_args));sid=session_sha or digest('local verified synthetic subject '+str(user));claim=claim_actor or user;expiry=int(time.time())+18 if not expire else int(time.time())-1
  parts=['GS-OPS-TEST-ACTOR-v1',profile_sha,c['deployment_id'],c['project'],c['branch'],c['database'],str(gid),c['lane'],c['key_id'],c['transport_review_sha256'],c['role_review_sha256'],c['allowlist_sha256'],c['scope_sha256'],c['xid'],str(c['pid']),sid,str(claim),route,kind,str(rid) if rid else '-',argsha,str(expiry)]
  mac=hmac.new(ops_keys[lane],'|'.join(parts).encode(),hashlib.sha256).hexdigest()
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

# Actual 0223 typed TEST aftercare wrappers; no raw legacy actor dispatch.
AFTERCARE=set(aftercare_manifest)
issuer_key=secrets.token_bytes(32);issuer_state={}
def issue_return(user,args,sid,*,packet=None,override_sha=None,wrong_mac=False,expired=False,wrong_host=False,error=False):
 admin();db.execute('SAVEPOINT issuer_call')
 try:
  db.execute('SET SESSION AUTHORIZATION gs_test_ops_grant_issuer')
  ch=val('SELECT gramsetu_return_issue_runtime.challenge()')
  assert ch['profile_sha256']==profile_sha
  expiry=int(time.time())+(0 if expired else 15);a_sha=override_sha or digest(jsoncanon(args));packet=packet or issuer_state['packet']
  parts=['GS-TEST-RETURN-ISSUER-v1',profile_sha,ch['profile_id'],ch['deployment_id'],ch['project'],ch['branch'],ch['database'],ch['lane'],ch['key_id'],ch['allowlist_sha256'],ch['xid'],str(ch['pid']),sid,str(user),str(packet),str(args['p_return_id']),a_sha,str(expiry)]
  if wrong_host:parts[3]='dpl_WRONGHOST'
  mac='a'*64 if wrong_mac else hmac.new(issuer_key,'|'.join(parts).encode(),hashlib.sha256).hexdigest()
  v=val('SELECT gramsetu_return_issue_runtime.issue_return(%s,%s,%s,%s,%s,%s,%s)',packet,user,sid,args['p_return_id'],a_sha,expiry,mac)
  assert not error
  admin();db.execute('RELEASE SAVEPOINT issuer_call');return v
 except DBError as e:
  db.execute('ROLLBACK TO SAVEPOINT issuer_call');db.execute('RELEASE SAVEPOINT issuer_call');admin()
  if not error:raise
  print('EXPECTED_ISSUER_DENIAL',str(e),file=sys.stderr,flush=True);assert e.sqlstate in ('42501','P0002'),e;return None
def typed_aftercare(user,stage,sid):
 name,ln,args=stage['name'],stage['dbLane'],stage['args']
 assert name in AFTERCARE and ln in aftercare_manifest[name]['lanes']
 if name=='request_my_city_commercial_return' and not stage.get('expect'):
  # Actual native one-shot issuer, packet independently signed before action.
  assert issuer_state['args']==args
  for kwargs in ({'wrong_mac':True},{'expired':True},{'wrong_host':True},{'override_sha':'c'*64}):assert issue_return(user,args,sid,error=True,**kwargs) is None
  assert issue_return(ids['other_user'],args,sid,error=True) is None
  assert issue_return(user,{**args,'p_return_id':uuid4()},sid,error=True) is None
  db.execute('SAVEPOINT revoked_before');db.execute('INSERT INTO gramsetu_return_issue_private.revocations(packet_id) VALUES(%s)',issuer_state['packet'])
  assert issue_return(user,args,sid,error=True) is None;db.execute('ROLLBACK TO SAVEPOINT revoked_before');db.execute('RELEASE SAVEPOINT revoked_before')
  first=issue_return(user,args,sid);assert first['status']=='ISSUED' and first['requestId']==str(args['p_return_id'])
  second=issue_return(user,args,sid);assert second=={**first,'status':'ALREADY_ISSUED'}
  assert issue_return(user,args,digest('new session'),error=True) is None
  gid=UUID(first['grantId']);assert gid==issuer_state['grant']
  assert val('SELECT count(*) FROM gramsetu_return_issue_private.receipts WHERE grant_id=%s',gid)==1
  assert val('SELECT scope_sha256 FROM gramsetu_ops_private.operation_grants WHERE id=%s',gid)==first['scopeSha256']
  db.execute('SAVEPOINT revoked_after');db.execute('INSERT INTO gramsetu_return_issue_private.revocations(packet_id) VALUES(%s)',issuer_state['packet'])
  assert val('SELECT revoked_at IS NOT NULL FROM gramsetu_ops_private.operation_grants WHERE id=%s',gid)
  assert ops_rpc(user,ln,name,args,gid=gid,error=('42501',),session_sha=sid) is None
  db.execute('ROLLBACK TO SAVEPOINT revoked_after');db.execute('RELEASE SAVEPOINT revoked_after')
  v=ops_rpc(user,ln,name,args,gid=gid,session_sha=sid)
  assert ops_rpc(user,ln,name,args,gid=gid,session_sha=sid)==v
  assert val('SELECT count(*) FROM marketplace.returns WHERE id=%s',UUID(str(v)))==1
  # Retire issuer packet/grant, same return remains readable by permitted actor.
  db.execute('INSERT INTO gramsetu_return_issue_private.revocations(packet_id) VALUES(%s)',issuer_state['packet'])
  assert issue_return(user,args,sid,error=True) is None
  print('PASS actual 0231 one signed packet/one grant/one canonical same-order return, exact nonce replay and changed/foreign/expired/wrong-host/revoked denial',file=sys.stderr)
  return v
 gid=grant(user,ln,name,args,policy=scope,evidence=stage.get('reviewEvidence'))
 v=ops_rpc(user,ln,name,args,gid=gid,error=stage.get('expect'),session_sha=sid)
 return {'denied':True} if stage.get('expect') else v
def worker(role,query,*args):
 assert role in ['gramsetu_commercial_payment_runtime','gramsetu_commercial_refund_worker']
 admin();db.execute('SAVEPOINT worker_scope')
 try:
  db.execute('SET SESSION AUTHORIZATION '+role)
  v=val(query,*args)
  admin();db.execute('RELEASE SAVEPOINT worker_scope');return v
 except BaseException:
  db.execute('ROLLBACK TO SAVEPOINT worker_scope');db.execute('RELEASE SAVEPOINT worker_scope');admin();raise
discovery_state={}
def discovery_stage(user,stage,sid):
 admin();db.execute('SAVEPOINT discovery')
 try:
  db.execute('SET SESSION AUTHORIZATION gs_refund_status_discovery')
  ch=val('SELECT gramsetu_refund_discovery_runtime.challenge()');assert ch['test_profile_sha256']==profile_sha
  role='OWNER' if stage['name'].startswith('owner-') else 'FINANCE_STATUS';action='READ' if stage['name'].endswith('-read') else 'LIST'
  a=stage['args'];expiry=int(time.time())+15
  fields=['GS-REFUND-TEST-DISCOVERY-v1',profile_sha,ch['deploymentId'],ch['project'],ch['branch'],ch['database'],ch['sourceSha'],ch['hostname'],ch['backendBindingSha256'],ch['releaseId'] or '-',ch['testOfferScopeId'] or '-',ch['mode'],ch['accountId'],ch['merchantId'],ch['lane'],ch['keyId'],ch['transportReviewSha256'],ch['roleReviewSha256'],ch['allowlistSha256'],ch['xid'],str(ch['pid']),sid,str(user),role,action,str(a['offset']),a.get('handle','-'),str(expiry)]
  mac=hmac.new(discovery_state['key'],'|'.join(fields).encode(),'sha256').hexdigest()
  if action=='LIST':v=val('SELECT gramsetu_refund_discovery_runtime.list_status(%s,%s,%s,%s,%s,%s)',user,sid,role,a['offset'],expiry,mac)
  else:v=val('SELECT gramsetu_refund_discovery_runtime.read_status(%s,%s,%s,%s,%s,%s,%s)',user,sid,role,a['offset'],a['handle'],expiry,mac)
  assert not stage['expect'];assert v['authorized'] and v['userId']==str(user) and v['sessionSha256']==sid
  admin();db.execute('RELEASE SAVEPOINT discovery');return v['result']
 except DBError as e:
  assert e.sqlstate=='42501'
  db.execute('ROLLBACK TO SAVEPOINT discovery');db.execute('RELEASE SAVEPOINT discovery');admin()
  assert stage['expect'];return {'denied':True}
payment_role='gs_payment_buyer_preflight';pay_key=secrets.token_bytes(32)
def payment_proof(user,order,op,sid,expect_denied=False):
 admin();db.execute('SAVEPOINT proof_scope')
 try:
  db.execute('SET SESSION AUTHORIZATION '+payment_role)
  ch=val('SELECT gramsetu_payment_buyer_runtime.challenge()');assert ch['test_profile_sha256']==profile_sha
  expiry=int(time.time())+15
  fields=['GS-PAYMENT-TEST-BUYER-v1',profile_sha,ch['deploymentId'],ch['project'],ch['branch'],ch['database'],ch['sourceSha'],ch['hostname'],ch['backendBindingSha256'],ch['releaseId'] or '-',ch['testOfferScopeId'] or '-',ch['mode'],ch['accountId'],ch['merchantId'],ch['lane'],ch['keyId'],ch['transportReviewSha256'],ch['roleReviewSha256'],ch['allowlistSha256'],ch['xid'],str(ch['pid']),sid,str(user),str(order),op,str(expiry)]
  mac=hmac.new(pay_key,'|'.join(fields).encode(),'sha256').hexdigest()
  proof=val('SELECT gramsetu_payment_buyer_runtime.authorize(%s,%s,%s,%s,%s,%s,%s,%s)',user,sid,order,op,'test',account,expiry,mac)
  assert not expect_denied and proof=={'authorized':True,'provider':'RAZORPAY','mode':'test','accountId':account,'userId':str(user),'sessionSha256':sid,'orderId':str(order),'operation':op}
  admin();db.execute('RELEASE SAVEPOINT proof_scope');return proof
 except DBError as e:
  db.execute('ROLLBACK TO SAVEPOINT proof_scope');db.execute('RELEASE SAVEPOINT proof_scope');admin()
  if not expect_denied:raise
  assert e.sqlstate=='42501';return {'denied':True}
mock_pay={}
def payment_stage(user,name,args,sid):
 order=UUID(str(args['orderId']));assert order==mock_pay['order']
 op={'session':'START','checkout':'VERIFY','status':'STATUS'}[name]
 proof=payment_proof(user,order,op,sid,expect_denied=bool(mock_pay.get('expectDenied')))
 if proof.get('denied'):return proof
 role='gramsetu_commercial_payment_runtime'
 if name=='session':
  assert user==mock_pay['buyer'];b=worker(role,'SELECT gramsetu_payment_runtime.claim_intent(%s,%s,%s,%s)',user,order,account,'test')
  assert b['state']=='CLAIMED'
  pid,cl=UUID(b['paymentId']),UUID(b['claimId']);mock_pay.update(pid=pid,claim=cl)
  worker(role,'SELECT gramsetu_payment_runtime.complete_intent(%s,%s,%s,%s,%s,%s,%s)',pid,cl,account,'test',mock_pay['providerOrder'],'created','gs_'+hashlib.sha256(str(pid).encode()).hexdigest()[:36])
  return {'testOnly':True,'state':'OPEN','orderId':str(order),'providerOrderId':mock_pay['providerOrder'],'amountMinor':3000}
 if name=='checkout':
  assert user==mock_pay['buyer'] and args['providerOrderId']==mock_pay['providerOrder'] and args['providerPaymentId']==mock_pay['providerPayment'] and args['signature']==mock_pay['signature']
  # Synthetic evidence comes only from private fixture adapter, not browser-supplied amount or provider status.
  e={'providerPaymentId':mock_pay['providerPayment'],'providerOrderId':mock_pay['providerOrder'],'amountMinor':3000,'currency':'INR','providerState':'captured','captured':True,'amountRefundedMinor':0,'captureCandidate':False}
  result=worker(role,'SELECT gramsetu_payment_runtime.record_evidence(%s,%s,%s,%s,%s,%s,%s,%s)',account,'test','PAYMENT_FETCH','evt_'+uuid4().hex,digest('capture'),mock_pay['pid'],order,Jsonb(e))
  assert result['result']=='COMMITTED'
  return {'testOnly':True,'state':'CAPTURED','orderId':str(order)}
 if name=='status':
  status=worker(role,'SELECT gramsetu_payment_runtime.buyer_status(%s,%s,%s,%s)',user,order,account,'test')
  return {'testOnly':True,'orderId':str(order),'status':status}
 raise AssertionError('unexpected operation')

try:
 assert val('SELECT current_database()')=='gramsetu_stock_test_918273645abc'
 tables=('orders','payments','commercial_payment_intents','city_commercial_live_launch_releases','city_commercial_offer_scopes','city_commercial_enrollments','city_commercial_actor_activations','city_commercial_membership_documents','inventory_lots','inventory_movements','commercial_capture_journal','commercial_refund_journal','returns','return_receipts','refunds','support_tickets','city_commercial_customer_receipts','stock_reservations','city_commercial_catalogue_submissions','city_commercial_catalogue_publications','city_commercial_inbound_receipts','city_commercial_inbound_inspections','inventory_transfer_receipts')
 before=[val('SELECT count(*) FROM marketplace.'+t) for t in tables]
 assert before==[0]*len(tables)
 db.execute('BEGIN ISOLATION LEVEL READ COMMITTED');assert val("SELECT current_setting('transaction_isolation')")=='read committed'
 db.execute('ALTER TABLE neon_auth."user" ADD COLUMN IF NOT EXISTS email text');db.execute('ALTER TABLE neon_auth."user" ADD COLUMN IF NOT EXISTS "emailVerified" boolean')
 ids={r:uuid4() for r in ('buyer_user','other_user','producer_user','seller_user','franchise_user','verifier','ops','receiver_user')}
 for r,u in ids.items():db.execute('INSERT INTO neon_auth."user"(id,email,"emailVerified") VALUES(%s,%s,true)',(u,'0206-local-'+r+'@example.invalid'))
 ctx=qa_commercial_actors(db,ids,run,{},dict(enrollmentArtifacts={},offerArtifacts={},supplyArtifacts={}));f=ctx.__enter__();admin()
 staff1,staff2,finance=[uuid4() for _ in range(3)]
 for u,r in [(staff1,'SUPPORT'),(staff2,'SUPPORT'),(finance,'FINANCE')]:
  db.execute('INSERT INTO neon_auth."user"(id,"emailVerified") VALUES(%s,true)',u)
  db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,%s)",u,r)
 db.execute("INSERT INTO marketplace.city_commercial_support_policies(mode,enabled,approval_sha256,effective_at) VALUES('test',true,%s,clock_timestamp())",digest('support approved'))
 for u in [buyer,applicant,verifier,ops,independent_v,independent_o,outsider]:db.execute('INSERT INTO neon_auth."user"(id,"emailVerified") VALUES(%s,true)',(u,))
 for u,l in [(verifier,'VERIFIER'),(ops,'OPERATIONS_ADMIN'),(independent_v,'VERIFIER'),(independent_o,'OPERATIONS_ADMIN')]:db.execute('INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,%s)',(u,l))
 # One exact independent dual-signed TEST profile; future offer/slot/merchant
 # identifiers preallocated and subsequently inserted by the same fixture.
 pre_scope,pre_slot,pre_merchant=uuid4(),uuid4(),uuid4()
 pre_account='acc_QACONNECTED'+run.hex[:12]
 profile_id=uuid4()
 refund_read_key,refund_discovery_key=secrets.token_bytes(32),secrets.token_bytes(32)
 private_lanes={'gs_payment_buyer_preflight':('gramsetu_payment_buyer_private',pay_key),'gs_refund_status_read':('gramsetu_refund_read_private',refund_read_key),'gs_refund_status_discovery':('gramsetu_refund_discovery_private',refund_discovery_key)}
 lane_actor={A:[buyer,applicant,outsider],V:[verifier],O:[ops],CS:[applicant],CP:[ids['producer_user']],CV:[verifier],CO:[ops],R:[applicant],I:[verifier],DSP:[applicant],RCV:[ids['receiver_user']],AB:[buyer,ids['other_user'],staff1,staff2],AS:[applicant,ids['other_user']],AC:[ids['franchise_user'],applicant],AW:[staff1,staff2],AO:[ops],'gs_live_customer_rpc':[buyer,ids['other_user']],'gs_live_seller_rpc':[applicant],'gs_ops_packet_issuer':[],'gs_test_ops_grant_issuer':[buyer],'gs_payment_buyer_preflight':[buyer,ids['other_user']],'gs_refund_status_read':[buyer,finance,ids['other_user']],'gs_refund_status_discovery':[buyer,finance,ids['other_user']]}
 for actor in set([*ids.values(),buyer,applicant,verifier,ops,independent_v,independent_o,outsider,staff1,staff2,finance]):
  db.execute('UPDATE neon_auth."user" SET email=%s,"emailVerified"=true WHERE id=%s','qa-'+str(actor)+'@example.invalid',actor)
 all_keys={**ops_keys,**live_keys,**{l:k for l,(_,k) in private_lanes.items()},'gs_ops_packet_issuer':secrets.token_bytes(32),'gs_test_ops_grant_issuer':issuer_key}
 time.sleep(1.1);now=int(time.time());until=now+1800
 auth_ids=[uuid4(),uuid4()];auth_keys=[secrets.token_bytes(32),secrets.token_bytes(32)]
 for kid,key,u,l in zip(auth_ids,auth_keys,[independent_v,independent_o],['VERIFIER','OPERATIONS_ADMIN']):
  db.execute("INSERT INTO gramsetu_test_private.authority_keys VALUES(%s,%s,%s,decode(%s,'hex'),to_timestamp(%s),to_timestamp(%s))",kid,u,l,key.hex(),now,until+60)
 pins={l:{'key_id':'localkey'+str(i),'transport_review_sha256':digest('local transport '+l),'role_review_sha256':digest(l),'allowlist_sha256':val('SELECT gramsetu_actor_private.effective_allowlist_sha(%s)',l),'key_sha256':hashlib.sha256(all_keys[l]).hexdigest(),'actors':[str(x) for x in actors]} for i,(l,actors) in enumerate(lane_actor.items())}
 profile={'mode':'test','profile_id':str(profile_id),'project':'synthetic-local','branch':'br-localfixture','database':val('SELECT current_database()'),'hostname':'ep-local-native.c-5.ap-southeast-1.aws.neon.tech','origin':'https://gs-native-review.invalid','auth_issuer':'https://ep-local-native.neonauth.c-5.ap-southeast-1.aws.neon.tech','auth_audience':'https://ep-local-native.neonauth.c-5.ap-southeast-1.aws.neon.tech','auth_base':'https://ep-local-native.neonauth.c-5.ap-southeast-1.aws.neon.tech/gramsetu_stock_test_918273645abc/auth','source_sha':'7b8e179e8fdbce47b08e1633dc6b1db4e3424154','archive_sha256':os.environ['GS_LOCAL_ARCHIVE_SHA256'],'deployment_id':'dpl_LOCALV9','backend_binding_sha256':digest('local backend'),'offer_scope_id':str(pre_scope),'pickup_slot_id':str(pre_slot),'merchant_account_id':str(pre_merchant),'provider_account_id':pre_account,'max_quantity':1,'valid_from':now,'valid_until':until,'lanes':pins}
 profile_sha=digest(jsoncanon(profile));message='GS-TEST-PROFILE-v1|'+profile_sha+'|'+str(auth_ids[0])+'|'+str(auth_ids[1]);mac=[hmac.new(k,message.encode(),hashlib.sha256).hexdigest() for k in auth_keys]
 db.execute('INSERT INTO gramsetu_test_private.profiles VALUES(%s,%s,%s,%s,%s,%s,%s)',profile_id,Jsonb(profile),profile_sha,*auth_ids,*mac)
 db.execute("INSERT INTO gramsetu_return_issue_private.keys VALUES(%s,decode(%s,'hex'))",profile_id,issuer_key.hex())
 for lane,key in live_keys.items():db.execute("INSERT INTO gramsetu_test_private.core_keys VALUES(%s,%s,decode(%s,'hex'))",profile_id,lane,key.hex())
 for lane,key in ops_keys.items():
  p=pins[lane];db.execute("INSERT INTO gramsetu_ops_private.lane_binding(lane,project_id,branch_id,database_name,deployment_id,key_id,key_material,transport_review_sha256,role_review_sha256,allowlist_sha256,valid_from,valid_until) VALUES(%s,%s,%s,%s,%s,%s,decode(%s,'hex'),%s,%s,%s,to_timestamp(%s),to_timestamp(%s))",lane,profile['project'],profile['branch'],profile['database'],profile['deployment_id'],p['key_id'],key.hex(),p['transport_review_sha256'],p['role_review_sha256'],p['allowlist_sha256'],now,until)
 def bind_private(lane):
  schema,key=private_lanes[lane];p=pins[lane]
  db.execute("INSERT INTO "+schema+".binding(lane,project_id,branch_id,database_name,deployment_id,source_sha,hostname,backend_binding_sha256,mode,test_offer_scope_id,provider_account_id,merchant_account_id,key_id,key_material,transport_review_sha256,role_review_sha256,allowlist_sha256,reviewer_id,approver_id,valid_from,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,'test',%s,%s,%s,%s,decode(%s,'hex'),%s,%s,%s,%s,%s,to_timestamp(%s),to_timestamp(%s))",lane,profile['project'],profile['branch'],profile['database'],profile['deployment_id'],profile['source_sha'],'gs-native-review.invalid',profile['backend_binding_sha256'],pre_scope,pre_account,pre_merchant,p['key_id'],key.hex(),p['transport_review_sha256'],p['role_review_sha256'],p['allowlist_sha256'],independent_v,independent_o,now,until)
 notice='GRAMSETU-REGISTRATION-PRIVACY-1.0';consent={'privacy_notice_version':notice,'application_processing':True,'accuracy_declaration':True,'approval_boundary_acknowledged':True}
 policies={}
 for role in ['BUYER','SELLER']:
  row=db.execute("SELECT id,terms_sha256,privacy_sha256 FROM marketplace.city_commercial_enrollment_policies WHERE role=%s AND enabled", (role,)).fetchone()
  assert row is not None
  policies[role]=row
 def submit_args(role,payload):
  p,t,h=policies[role];return dict(p_role=role,p_policy_id=p,p_terms_sha256=t,p_privacy_sha256=h,p_payload=payload,p_consent=consent,p_request_id=uuid4(),p_confirmed=True)
 def identity(eid,u):return val("""INSERT INTO marketplace.city_commercial_identity_proofs(enrollment_id,verified_user_id,identity_manifest_sha256,private_identity_reference,verified_at,expires_at) VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id""",eid,u,digest(str(eid)),uuid4())
 # Deterministic finite local-only fixture scenarios. Actor-facing operations
 # arrive only after the browser server authenticates and verifies exact stage.

 def setup_checkout(scope_id,slot_id,dest,source,merchant_id,account_id,pickup_id,sell_member,count_member):
  global scope,slot,lot,merchant,account,approval,seller_member,counter_member,result
  scope,slot,lot,merchant,account,approval,seller_member,counter_member=map_assign=(scope_id,slot_id,dest,merchant_id,account_id,pickup_id,sell_member,count_member)
  result={'source_lot':str(source)}
  assert val("SELECT gramsetu_payment_buyer_private.reviewed_wiring()") is False
  assert val("SELECT rolcanlogin FROM pg_roles WHERE rolname=%s",payment_role) is False
  acl=val("SELECT gramsetu_actor_private.effective_allowlist_sha(%s)",payment_role)
  assert acl=='950a532962ad0769d65557cf2992dde8b8605aa5f06f23372401659a825b1cd6'
  bind_private(payment_role)
 def doc_template(role,kind):
  return val("""INSERT INTO marketplace.city_commercial_membership_document_policies(enrollment_policy_id,kind,template_version,template_sha256,business_approval_sha256,enabled,effective_at,expires_at) VALUES(%s,%s,'QA-LOCAL-0210',%s,%s,true,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id""",policies[role][0],kind,digest(kind),digest(kind+' approval'))
 def opstage(user,lane,route,args,role=None,policy=None,aux=None,expect=None):
  return dict(lane='ops',actor=str(user),dbLane=lane,name=route,args=args,role=role,policy=policy,aux=aux,expect=expect)
 def corestage(user,lane,route,args,expect=None):return dict(lane='core',actor=str(user),dbLane=lane,name=route,args=args,expect=expect)

 def issue(gid,source):
  admin();db.execute('SAVEPOINT issuer')
  try:
   db.execute('SET SESSION AUTHORIZATION gs_ops_packet_issuer')
   handle=val('SELECT gramsetu_ops_private.issue_reviewed_packet_action(%s,%s)',gid,source)
   admin();db.execute('RELEASE SAVEPOINT issuer');return handle
  except BaseException:
   db.execute('ROLLBACK TO SAVEPOINT issuer');db.execute('RELEASE SAVEPOINT issuer');admin();raise
 packet_scopes={}
 packet_results={}
 def create_packet(user,lane,operation,args,source,policy=None,aux=None,evidence=None):
  gid=grant(user,lane,operation,args,policy=policy,aux=aux,evidence=evidence)
  handle=issue(gid,source);assert issue(gid,source)==handle
  packet_scopes[str(handle)]={'actor':user,'lane':lane,'operation':operation,'args':args,'gid':gid}
  return handle
 def packet_action(user,stage,sid):
  assert set(stage['args'])=={'p_handle','p_confirmed'} and stage['args']['p_confirmed'] is True
  h=str(stage['args']['p_handle']);binding=packet_scopes[h];assert user==binding['actor'] and stage['dbLane']==binding['lane']
  # Exact independent typed resolver proof; raw args never returned to HTTP.
  resolution=ops_rpc(user,binding['lane'],'resolve_my_reviewed_packet_action',{'p_handle':UUID(h)},session_sha=sid)
  if resolution=={'status':'ALREADY_APPLIED'}:return {'status':'ALREADY_APPLIED'}
  assert set(resolution)=={'status','grant_id','operation','args'} and resolution['status']=='PENDING'
  assert resolution['grant_id']==str(binding['gid']) and resolution['operation']==binding['operation'] and resolution['args']==json.loads(jsoncanon(binding['args']))
  # Canonical mutation separate exact grant proof, same actor/lane/session; DB
  # scope/packet rows remain locked in outer disposable transaction.
  result=ops_rpc(user,binding['lane'],binding['operation'],binding['args'],gid=binding['gid'],session_sha=sid)
  packet_results[h]=result
  assert ops_rpc(user,binding['lane'],'resolve_my_reviewed_packet_action',{'p_handle':UUID(h)},session_sha=sid)=={'status':'ALREADY_APPLIED'}
  return {'status':'APPLIED'}
 def packet_stage(user,lane,handle):return dict(lane='packet',actor=str(user),dbLane=lane,name='packet-action',args={'p_handle':handle,'p_confirmed':True})
 def scenarios():
  bp=policies['BUYER'][0]
  v=yield opstage(buyer,A,'read_city_commercial_enrollment_policy',{'p_role':'BUYER'},'BUYER',bp)
  assert v['terms_sha256']==policies['BUYER'][1]
  be=yield opstage(buyer,A,'submit_city_commercial_enrollment',submit_args('BUYER',None),'BUYER',bp)
  assert be;identity(UUID(str(be)),buyer)
  yield opstage(buyer,A,'activate_my_city_commercial_buyer',dict(p_enrollment_id=be,p_request_id=uuid4(),p_confirmed=True),'BUYER')
  p=doc_template('BUYER','MEMBERSHIP_CERTIFICATE')
  bd=yield opstage(buyer,A,'issue_my_city_commercial_membership_document',dict(p_enrollment_id=be,p_document_policy_id=p,p_request_id=uuid4(),p_confirmed=True),aux=p)
  v=yield opstage(buyer,A,'read_my_city_commercial_membership_document',{'p_document_id':bd})
  assert v['status']=='CURRENT_GRAMSETU_ROLE'
  v=yield opstage(outsider,A,'read_my_city_commercial_membership_document',{'p_document_id':bd})
  assert v is None
  payload={'application_type':'SELLER','schema_version':'gramsetu-registration/1.2','client_state':'SUBMITTED','organisation':{'organisation_type':'SELLER','public_name':'Synthetic QA Seller'},'applicant':{'representative_name':'Synthetic QA only'},'operating_site':{'site_name':'Synthetic QA site','village':'Synthetic QA village','state':'Madhya Pradesh','district':'Ujjain','pincode':'456001'},'profile':{},'evidence':{'upload_status':'NOT_ENABLED_PRIVATE_EVIDENCE_REQUIRED'},'consent':{'notice_version':notice,'application_processing':True,'accuracy_declaration':True,'approval_boundary_acknowledged':True}}
  se=yield opstage(applicant,A,'submit_city_commercial_enrollment',submit_args('SELLER',payload),'SELLER',policies['SELLER'][0])
  v=yield opstage(applicant,A,'read_my_city_commercial_enrollments',{})
  intake=v[0]['intake_id']
  for event,decision in [('STARTED_REVIEW','REVIEW_STARTED'),('APPROVED_IN_PRINCIPLE','PRELIMINARY_REVIEW_PASSED')]:
   yield opstage(verifier,V,'review_registration',dict(p_registration_intake_id=intake,p_event_type=event,p_decision_code=decision,p_idempotency_key=uuid4(),p_event_payload={}))
  mf=val("""INSERT INTO marketplace.city_commercial_evidence_manifests(enrollment_id,manifest_sha256,private_storage_reference,expires_at) VALUES(%s,%s,%s,clock_timestamp()+interval '1 day') RETURNING id""",se,digest('seller local evidence'),uuid4())
  aid=val("""INSERT INTO marketplace.city_commercial_enrollment_review_assignments(enrollment_id,evidence_manifest_id,reviewer_id,operations_id,private_review_evidence_sha256,expires_at) VALUES(%s,%s,%s,%s,%s,clock_timestamp()+interval '1 day') RETURNING id""",se,mf,verifier,ops,digest('local private review'))
  v=yield opstage(verifier,V,'list_my_city_commercial_enrollment_review_work',{'p_limit':30})
  assert v[0]['can_attest']
  v=yield opstage(verifier,V,'act_my_city_commercial_enrollment_review',dict(p_assignment=aid,p_request_id=uuid4(),p_action='ATTEST',p_confirmed=True))
  assert v['status']=='ATTESTED'
  v=yield opstage(ops,O,'act_my_city_commercial_enrollment_review',dict(p_assignment=aid,p_request_id=uuid4(),p_action='BIND_PENDING',p_confirmed=True))
  assert v['status']=='PENDING_ROLE';identity(UUID(str(se)),applicant)
  val("""INSERT INTO marketplace.city_commercial_activation_site_reviews(enrollment_id,evidence_manifest_id,verifier_id,site_evidence_sha256,site_name,state,district,village,pincode,verified_at,expires_at) VALUES(%s,%s,%s,%s,'Synthetic QA site','Madhya Pradesh','Ujjain','Synthetic QA village','456001',clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id""",se,mf,verifier,digest('local site'))
  v=yield opstage(ops,O,'act_my_city_commercial_enrollment_review',dict(p_assignment=aid,p_request_id=uuid4(),p_action='ACTIVATE',p_confirmed=True))
  assert v['status']=='VERIFIED_CAPABILITY'
  dp=doc_template('SELLER','ROLE_CARD')
  sd=yield opstage(applicant,A,'issue_my_city_commercial_membership_document',dict(p_enrollment_id=se,p_document_policy_id=dp,p_request_id=uuid4(),p_confirmed=True),aux=dp)
  v=yield opstage(applicant,A,'read_my_city_commercial_membership_document',{'p_document_id':sd})
  assert v['status']=='CURRENT_GRAMSETU_ROLE'
  v=yield opstage(buyer,A,'read_my_city_commercial_membership_document',{'p_document_id':sd})
  assert v is None

  # Same actual typed seller application supplies this exact SKU; same buyer
  # activated above purchases it. Producer and franchise preseeded eligible
  # local fixture partners, not real people. No manually inserted sellable lot.
  seller_org,loc=db.execute("SELECT organisation_id,inventory_location_id FROM marketplace.city_commercial_actor_activations WHERE actor_user_id=%s AND role='SELLER'",applicant).fetchone()
  producer_org,site=f['producer_org'],f['producer_site'];su,pu=applicant,ids['producer_user']
  seller_mem=val("SELECT id FROM marketplace.organisation_members WHERE organisation_id=%s AND user_id=%s AND membership_status='ACTIVE'",seller_org,su)
  family=val("INSERT INTO marketplace.catalogue_families(family_name,category_code,category_group,record_class) VALUES('QA connected Ujjain art','ART','handicraft','OWNER_SUPPLIED_PROFILE') RETURNING id")
  draft=uuid4();terms=digest('local supply terms')
  policy=val("INSERT INTO marketplace.city_commercial_catalogue_policies(mode,category_code,approval_sha256,supply_terms_sha256,required_compliance_types,effective_at,expires_at,enabled) VALUES('test','ART',%s,%s,ARRAY['QA_ART'],clock_timestamp(),clock_timestamp()+interval '1 day',true) RETURNING id",digest('approval'),terms)
  db.execute("INSERT INTO marketplace.listing_draft_site_access(location_id,user_id,capability) VALUES(%s,%s,'AUTHOR'),(%s,%s,'REVIEWER')",loc,su,loc,verifier)
  v=yield opstage(su,CS,'read_city_commercial_catalogue_policy',{'p_category':'ART'},policy=policy);assert v['supply_terms_sha256']==terms
  context=yield opstage(su,CS,'read_my_city_commercial_catalogue_context',{'p_category':'ART','p_search':'QA','p_limit':20});assert context['policy']['policy_id']==str(policy)
  submit=dict(p_draft=draft,p_policy=policy,p_location=loc,p_family=family,p_producer_site=site,p_name='QA connected Ujjain woven item',p_variant='blue',p_quantity=1,p_unit='piece',p_materials='QA cotton',p_activity='MADE',p_price_minor=2500,p_confirmed=True)
  v=yield opstage(su,CS,'submit_city_commercial_catalogue_draft',submit,policy=policy,aux=loc);assert str(v)==str(draft)
  v=yield opstage(su,CS,'list_my_city_commercial_catalogue_work',{'p_limit':30});assert v[0]['sale_ready'] is False
  v=yield opstage(pu,CP,'confirm_city_commercial_catalogue_producer',dict(p_draft=draft,p_request=uuid4(),p_confirmed=True),policy=policy);assert str(v)==str(draft)
  m=val("INSERT INTO marketplace.city_commercial_catalogue_evidence_manifests(draft_id,private_evidence_reference,manifest_sha256,origin_private_object_key,origin_sha256,media_object_key,media_sha256,media_rights_basis,rights_evidence_sha256,compliance_evidence,expires_at) VALUES(%s,%s,%s,%s,%s,%s,%s,'QA synthetic rights',%s,%s,clock_timestamp()+interval '1 day') RETURNING id",draft,uuid4(),digest('manifest'),'private/qa/origin',digest('origin'),'public/qa/media',digest('media'),digest('rights'),Jsonb({'QA_ART':digest('compliance')}))
  ev=yield opstage(verifier,CV,'read_city_commercial_catalogue_review_evidence',{'p_draft':draft,'p_manifest':m},aux=m);assert ev['manifest_id']==str(m) and 'private_evidence_reference' not in ev
  v=yield opstage(verifier,CV,'review_city_commercial_catalogue',dict(p_draft=draft,p_manifest=m,p_request=uuid4(),p_confirmed=True),aux=m);assert str(v)==str(draft)
  pub=yield opstage(ops,CO,'publish_city_commercial_catalogue',dict(p_draft=draft,p_request=uuid4(),p_confirmed=True));assert pub['sale_ready'] is False
  sku,listing,supply=map(UUID,[pub['sku_id'],pub['listing_id'],pub['source_link_id']])
  assert val('SELECT count(*) FROM marketplace.inventory_lots WHERE product_sku_id=%s',sku)==0
  assert val('SELECT organisation_id FROM marketplace.seller_listings WHERE id=%s',listing)==seller_org
  db.execute("INSERT INTO marketplace.fulfilment_handling_policies(product_sku_id,handling_class,requires_lot_expiry,verification_status) VALUES(%s,'AMBIENT',false,'VERIFIED')",sku)
  receipt,shipment,inspection=uuid4(),uuid4(),uuid4()
  packet_sql="INSERT INTO marketplace.city_commercial_inbound_packets(id,receipt_id,listing_id,location_id,shipment_ref,actor_id,approved_by,mode,operation,counted,accepted,evidence_sha256,evidence_reference,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,'test',%s,%s,%s,%s,%s,clock_timestamp()+interval '1 hour')"
  rec=dict(p_listing=listing,p_location=loc,p_receipt=receipt,p_shipment_ref=shipment,p_quantity=4,p_confirmed=True)
  recv_evidence=digest('receive reviewed bytes')
  db.execute(packet_sql,receipt,receipt,listing,loc,shipment,su,independent_o,'RECEIVE',4,None,recv_evidence,uuid4())
  handle=create_packet(su,R,'receive_city_commercial_source_inventory',rec,receipt,policy=loc,aux=listing,evidence=recv_evidence)
  assert ops_rpc(outsider,R,'list_my_reviewed_packet_actions',{'p_limit':20},error=('42501',)) is None
  ops_rpc(outsider,R,'resolve_my_reviewed_packet_action',{'p_handle':handle},error=('42501','P0002'))
  # Browser list safe projection with only opaque handle and display fields.
  rows=yield opstage(su,R,'list_my_reviewed_packet_actions',{'p_limit':20});assert len(rows)==1 and rows[0]['action_handle']==str(handle)
  v=yield packet_stage(su,R,handle);assert v=={'status':'APPLIED'}
  rows=yield opstage(su,R,'list_my_reviewed_packet_actions',{'p_limit':20});assert any(x['action_handle']==str(handle) and x['status']=='ALREADY_APPLIED' for x in rows)
  qlot=UUID(packet_results[str(handle)]['quarantine_lot_id']);assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',qlot)==0
  v=yield packet_stage(su,R,handle);assert v=={'status':'ALREADY_APPLIED'}
  ins=dict(p_receipt=receipt,p_inspection=inspection,p_counted=4,p_accepted=3,p_confirmed=True)
  inspect_evidence=digest('inspect reviewed bytes')
  db.execute(packet_sql,inspection,receipt,listing,loc,shipment,verifier,independent_o,'INSPECT',4,3,inspect_evidence,uuid4())
  ih=create_packet(verifier,I,'inspect_city_commercial_source_inventory',ins,inspection,aux=inspection,evidence=inspect_evidence)
  rows=yield opstage(verifier,I,'list_my_reviewed_packet_actions',{'p_limit':20});assert rows[0]['action_handle']==str(ih)
  v=yield packet_stage(verifier,I,ih);assert v=={'status':'APPLIED'}
  rows=yield opstage(verifier,I,'list_my_reviewed_packet_actions',{'p_limit':20});assert any(x['action_handle']==str(ih) and x['status']=='ALREADY_APPLIED' for x in rows)
  insres=packet_results[str(ih)];assert insres['accepted_quantity']==3 and insres['quarantine_quantity']==1
  accepted=UUID(insres['accepted_lot_id']);assert val('SELECT marketplace.city_commercial_source_lineage_current(%s,%s,%s)',accepted,seller_org,sku)
  fs,fr,partner=f['franchise_site'],f['franchise_org'],f['franchise_partner'];receiver=ids['receiver_user']
  receiver_member=val("INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'INVENTORY_OPERATOR','ACTIVE') RETURNING id",fr,receiver)
  route_transfer=val("INSERT INTO marketplace.inventory_transfer_routes(stock_owner_id,product_sku_id,source_location_id,destination_location_id,authorisation_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",seller_org,sku,loc,fs)
  for me,direction in [(seller_mem,'DISPATCH'),(receiver_member,'RECEIVE')]:db.execute("INSERT INTO marketplace.city_inventory_custody_authorizations(route_id,organisation_member_id,direction,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",route_transfer,me,direction,digest(direction))
  transfer=uuid4();dis=dict(p_transfer_id=transfer,p_route_id=route_transfer,p_source_lot_id=accepted,p_quantity=1,p_confirmed=True)
  def custody_review(u,operation,quantity,intact,evidence):
   return val("INSERT INTO gramsetu_ops_private.custody_packet_reviews(operation,actor_id,transfer_id,route_id,source_lot_id,quantity,intact,evidence_sha256,evidence_reference,independent_reviewer_id,independent_approver_id,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp()+interval '1 hour') RETURNING id",operation,u,transfer,route_transfer,accepted,quantity,intact,evidence,uuid4(),independent_v,independent_o)
  dis_evidence=digest('approved dispatch review')
  dp=custody_review(su,'dispatch_city_inventory_custody',1,None,dis_evidence)
  dh=create_packet(su,DSP,'dispatch_city_inventory_custody',dis,dp,policy=accepted,aux=route_transfer,evidence=dis_evidence)
  rows=yield opstage(su,DSP,'list_my_reviewed_packet_actions',{'p_limit':20});assert rows[0]['action_handle']==str(dh)
  v=yield packet_stage(su,DSP,dh);assert v=={'status':'APPLIED'}
  rows=yield opstage(su,DSP,'list_my_reviewed_packet_actions',{'p_limit':20});assert any(x['action_handle']==str(dh) and x['status']=='ALREADY_APPLIED' for x in rows)
  receive=dict(p_transfer_id=transfer,p_received_quantity=1,p_received_intact=True,p_confirmed=True)
  re=digest('approved receive custody review')
  rp=custody_review(receiver,'receive_city_inventory_custody',1,True,re)
  rh=create_packet(receiver,RCV,'receive_city_inventory_custody',receive,rp,evidence=re)
  rows=yield opstage(receiver,RCV,'list_my_reviewed_packet_actions',{'p_limit':20});assert rows[0]['action_handle']==str(rh)
  v=yield packet_stage(receiver,RCV,rh);assert v=={'status':'APPLIED'} and packet_results[str(rh)]['status']=='AVAILABLE'
  rows=yield opstage(receiver,RCV,'list_my_reviewed_packet_actions',{'p_limit':20});assert any(x['action_handle']==str(rh) and x['status']=='ALREADY_APPLIED' for x in rows)
  dest=val('SELECT destination_lot_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s',transfer)
  assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',dest)==1 and val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',accepted)==2
  assert val('SELECT product_sku_id FROM marketplace.inventory_lots WHERE id=%s',dest)==sku
  assert val('SELECT marketplace.city_commercial_source_lineage_current(%s,%s,%s)',accepted,seller_org,sku)
  # Trusted synthetic offer/merchant grants, based on exact published SKU and
  # inspected transferred lot; no live policy or provider activation.
  pickup=val("INSERT INTO marketplace.partner_pickup_site_approvals(seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",seller_org,sku,fs,partner)
  area=val("INSERT INTO marketplace.service_areas(organisation_id,partner_profile_id,state,district,pincode,service_status,daily_capacity) VALUES(%s,%s,'Madhya Pradesh','Ujjain','456001','ACTIVE',10) RETURNING id",fr,partner)
  route=val("INSERT INTO marketplace.fulfilment_routes(inventory_location_id,service_area_id,route_status,distance_m,eta_minutes,is_local_route,packaging_verified) VALUES(%s,%s,'VERIFIED',100,5,true,true) RETURNING id",fs,area)
  slot_id=val("INSERT INTO marketplace.assisted_pickup_slots(id,pickup_location_id,opens_at,closes_at,capacity,remaining_capacity) VALUES(%s,%s,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 hour',1,1) RETURNING id",pre_slot,fs)
  account_id=pre_account
  merchant_id=val("INSERT INTO marketplace.commercial_merchant_accounts(id,provider,mode,provider_account_id,agreement_sha256,verified_by,approved_by,verified_at,approved_at,sales_enabled,verification_enabled) VALUES(%s,'RAZORPAY','test',%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),true,true) RETURNING id",pre_merchant,account_id,digest('merchant'),verifier,ops)
  merchant_scope=val("INSERT INTO marketplace.commercial_merchant_seller_scopes(merchant_account_id,seller_organisation_id,agreement_sha256,verified_by,approved_by,verified_at,approved_at,active) VALUES(%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),true) RETURNING id",merchant_id,seller_org,digest('merchant seller'),verifier,ops)
  offer_sha=digest('pickup offer and returns')
  scope_id=val("INSERT INTO marketplace.city_commercial_offer_scopes(id,listing_id,origin_supply_link_id,pickup_approval_id,route_id,merchant_scope_id,counter_member_id,mode,revision,category_class,pincode,terms_sha256,approval_evidence_sha256,required_compliance_types,required_accepted_types,unit_price_minor,tax_per_unit_minor,pickup_fee_minor,max_quantity,verified_by,approved_by,verified_at,approved_at,valid_until,sales_enabled,fulfilment_enabled) VALUES(%s,%s,%s,%s,%s,%s,%s,'test',1,'MP_ART_HANDLOOM','456001',%s,%s,ARRAY['QA_ART'],ARRAY['QA_ART'],2500,0,500,1,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day',false,false) RETURNING id",pre_scope,listing,supply,pickup,route,merchant_scope,f['counter_member'],offer_sha,digest('scope review'),verifier,ops)
  assert val('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',scope_id) is False
  db.execute('UPDATE marketplace.city_commercial_offer_scopes SET sales_enabled=true,fulfilment_enabled=true WHERE id=%s',scope_id)
  assert val('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',scope_id) is False
  db.execute("INSERT INTO marketplace.city_commercial_lot_evidence(lot_id,origin_supply_link_id,transfer_id,inspection_evidence_sha256,verified_by,approved_by,verified_at,approved_at) VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp())",dest,supply,transfer,digest('destination inspection'),verifier,ops)
  assert val('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',scope_id) is True
  db.execute("INSERT INTO marketplace.city_commercial_return_policies(offer_scope_id,terms_sha256,general_days,wrong_damaged_days,return_collection_fee_minor,pickup_fee_refund_rule,approval_evidence_sha256,verified_by,approved_by,verified_at,approved_at,valid_until) VALUES(%s,%s,3,7,0,'NONE',%s,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day')",scope_id,offer_sha,digest('return policy'),verifier,ops)
  setup_checkout(scope_id,slot_id,dest,accepted,merchant_id,account_id,pickup,seller_mem,f['counter_member'])
  customer,seller,other=buyer,applicant,ids['other_user']
  c,s='gs_live_customer_rpc','gs_live_seller_rpc'
  quote=yield corestage(customer,c,'read_my_city_commercial_pickup_quote',{'p_scope':scope,'p_slot':slot,'p_quantity':1})
  assert quote['mode']=='test' and quote['total_minor']==3000
  secret=secrets.token_hex(32)
  arg=dict(p_request_id=uuid4(),p_scope=scope,p_slot=slot,p_quantity=1,p_reviewed_quote=quote,p_proof_sha256=digest(secret),p_confirmed=True)
  order=yield corestage(customer,c,'submit_my_city_commercial_pickup',arg)
  assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)==0
  assert val('SELECT r.inventory_lot_id FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.stock_reservations r ON r.id=c.stock_reservation_id WHERE c.order_id=%s',order)==dest
  v=yield corestage(customer,c,'list_my_city_commercial_orders',{'p_limit':20})
  assert v[0]['order_id']==str(order)
  v=yield corestage(other,c,'list_my_city_commercial_orders',{'p_limit':20});assert v==[]
  yield corestage(seller,s,'accept_city_commercial_pickup_order',dict(p_order_id=order,p_request_id=uuid4(),p_confirmed=True))

  order=UUID(str(order))
  mock_pay.update(order=order,buyer=customer,providerOrder='order_QA'+uuid4().hex[:12],providerPayment='pay_QA'+uuid4().hex[:12],signature=digest('synthetic signature receipt only'))
  def ps(name,args,user=customer):return dict(lane='payment',actor=str(user),name=name,args=args)
  def ac(user,name,args,expect=None):
   args=dict(args); evidence=args.pop('p_evidence_sha256',None)
   if name in ('pack_city_commercial_pickup','approve_city_commercial_return'):ln=AS
   elif name in ('handover_city_commercial_pickup','receive_city_commercial_return'):ln=AC
   elif name=='list_my_city_commercial_operations_work':ln=AS if args['p_operation']=='PACK' else AC
   elif name=='list_my_city_commercial_return_work':ln={'BUYER':AB,'REVIEW':AS,'RECEIVE':AC}[args['p_operation']]
   elif name=='act_my_city_commercial_support':ln=AO if args['p_action']=='ASSIGN' else AW if args['p_action'] in ('START','WAIT_CUSTOMER','RESOLVE') else AB
   elif name=='list_city_commercial_support_assignees':ln=AO
   elif name in ('list_my_city_commercial_support','read_my_city_commercial_support_case') and user in (staff1,staff2):ln=AW
   elif name=='list_my_city_commercial_support' and user==ops:ln=AO
   else:ln=AB
   return dict(lane='aftercare',actor=str(user),dbLane=ln,name=name,args=args,expect=expect,reviewEvidence=evidence)

  # Proof rejects unrelated buyer before financial worker is called.
  mock_pay['expectDenied']=True
  v=yield ps('session',{'orderId':order},other);assert v['denied'] is True
  mock_pay['expectDenied']=False
  v=yield ps('session',{'orderId':order});assert v['state']=='OPEN'
  v=yield ps('checkout',{'orderId':order,'providerOrderId':mock_pay['providerOrder'],'providerPaymentId':mock_pay['providerPayment'],'signature':mock_pay['signature']});assert v['state']=='CAPTURED'
  v=yield ps('status',{'orderId':order});assert v['testOnly']
  pid=mock_pay['pid']
  assert val('SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=%s',pid)==1
  assert val('SELECT count(*) FROM marketplace.payments WHERE order_id=%s',order)==1
  # Independent seller and counter roles exact authorization.
  for member,operation in [(seller_member,'PACK'),(counter_member,'HANDOVER')]:
   db.execute("INSERT INTO marketplace.city_commercial_pickup_staff_authorizations(pickup_approval_id,organisation_member_id,operation,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",approval,member,operation,digest(operation))
  v=yield ac(seller,'list_my_city_commercial_operations_work',{'p_operation':'PACK','p_limit':20});assert v['mode']=='test' and any(x['order_id']==str(order) for x in v['rows'])
  pack=dict(p_order_id=order,p_request_id=uuid4(),p_evidence_sha256=digest('approved fixture pack'),p_confirmed=True)
  v=yield ac(other,'pack_city_commercial_pickup',pack,('42501',));assert v['denied']
  yield ac(seller,'pack_city_commercial_pickup',pack)
  v=yield ac(ids['franchise_user'],'list_my_city_commercial_operations_work',{'p_operation':'HANDOVER','p_limit':20});assert v['mode']=='test' and any(x['order_id']==str(order) for x in v['rows'])
  hand=dict(p_order_id=order,p_handover_id=uuid4(),p_raw_proof=secret,p_confirmed=True)
  v=yield ac(seller,'handover_city_commercial_pickup',hand,('42501',));assert v['denied']
  yield ac(ids['franchise_user'],'handover_city_commercial_pickup',hand)
  assert val('SELECT order_status FROM marketplace.orders WHERE id=%s',order)=='DELIVERED'
  v=yield ac(customer,'list_my_city_commercial_customer_receipt_orders',{'p_limit':20});assert any(x['orderId']==str(order) for x in v)
  v=yield ac(customer,'read_my_city_commercial_customer_receipt',{'p_order':order});assert v['orderId']==str(order) and v['captureMinor']==3000 and v['testOnly'] is True and v['taxInvoice'] is False and all(k not in v for k in ['providerPaymentId','paymentId','address','customerProfileId','issuerOrgId','signature','gstin']);original_receipt=v
  v=yield ac(other,'read_my_city_commercial_customer_receipt',{'p_order':order});assert v is None
  caseargs=dict(p_request_id=uuid4(),p_order_id=order,p_category='PRODUCT',p_message='QA wrong item',p_confirmed=True)
  v=yield ac(customer,'open_my_city_commercial_support',caseargs)
  case=UUID(str(v))
  v=yield ac(customer,'list_my_city_commercial_support',{'p_limit':20});assert any(x['ticket_id']==str(case) for x in v)
  v=yield ac(ops,'list_my_city_commercial_support',{'p_limit':20});assert any(x['ticket_id']==str(case) and x['can_assign'] for x in v)
  v=yield ac(ops,'list_city_commercial_support_assignees',{'p_ticket_id':case});assert any(x['assignee_id']==str(staff1) for x in v)
  for rev,who,action,msg,assignee in [(0,ops,'ASSIGN',None,staff1),(1,staff1,'START',None,None),(2,staff1,'RESOLVE','QA review',None),(3,customer,'ESCALATE','QA second review',None),(4,ops,'ASSIGN',None,staff2),(5,staff2,'START',None,None),(6,staff2,'RESOLVE','QA independent review',None),(7,customer,'CLOSE',None,None)]:
   yield ac(who,'act_my_city_commercial_support',dict(p_ticket_id=case,p_request_id=uuid4(),p_expected_revision=rev,p_action=action,p_message=msg,p_assignee_id=assignee,p_confirmed=True))
   if action=='ASSIGN':
    v=yield ac(assignee,'list_my_city_commercial_support',{'p_limit':20});assert any(x['ticket_id']==str(case) and x['is_assigned_support'] for x in v)
    v=yield ac(assignee,'read_my_city_commercial_support_case',{'p_ticket_id':case});assert v['ticket_id']==str(case)
    # A correctly authenticated assigned SUPPORT actor cannot use buyer lane to read another buyer's case.
    assert ops_rpc(assignee,AB,'read_my_city_commercial_support_case',{'p_ticket_id':case},policy=scope) is None
    # No assigned agent can see another actor's case via their support lane.
    wrong=staff2 if assignee==staff1 else staff1
    assert ops_rpc(wrong,AW,'read_my_city_commercial_support_case',{'p_ticket_id':case},policy=scope) is None
  v=yield ac(customer,'read_my_city_commercial_support_case',{'p_ticket_id':case});assert v['ticket_status']=='CLOSED'
  # Stop sales and fulfilment on this offer; accepted historical aftercare continues.
  db.execute('UPDATE marketplace.city_commercial_offer_scopes SET sales_enabled=false,fulfilment_enabled=false WHERE id=%s',scope)
  v=yield ac(customer,'list_my_city_commercial_return_work',{'p_operation':'BUYER','p_limit':20});assert any(x['order_id']==str(order) for x in v['rows'])
  ret=uuid4();request=dict(p_order_id=order,p_return_id=ret,p_quantity=1,p_reason_code='WRONG_ITEM',p_note=None,p_confirmed=True)
  v=yield ac(other,'request_my_city_commercial_return',request,('42501',));assert v['denied']
  packet_id,grant_id=uuid4(),uuid4();valid_from=datetime.now(timezone.utc);valid_until=valid_from+timedelta(minutes=4);args_sha=digest(jsoncanon(request));review_evidence=digest('independent reviewed synthetic return packet')
  rec={'packet':packet_id,'profile':profile_id,'grant':grant_id,'actor':customer,'order':order,'return':ret,'offer':scope,'args_sha':args_sha,'review_evidence_sha':review_evidence,'valid_from_us':(valid_from-datetime(1970,1,1,tzinfo=timezone.utc))//timedelta(microseconds=1),'valid_until_us':(valid_until-datetime(1970,1,1,tzinfo=timezone.utc))//timedelta(microseconds=1)}
  packet_hash=digest(jsoncanon(rec));message='GS-TEST-RETURN-PACKET-v1|'+profile_sha+'|'+packet_hash+'|'+str(auth_ids[0])+'|'+str(auth_ids[1]);mac=[hmac.new(k,message.encode(),hashlib.sha256).hexdigest() for k in auth_keys]
  db.execute("INSERT INTO gramsetu_return_issue_private.packets VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",packet_id,profile_id,grant_id,customer,order,ret,scope,args_sha,review_evidence,valid_from.isoformat(),valid_until.isoformat(),*auth_ids,*mac)
  issuer_state.update(packet=packet_id,grant=grant_id,args=request)
  yield ac(customer,'request_my_city_commercial_return',request)
  for member,operation in [(seller_member,'REVIEW'),(counter_member,'RECEIVE')]:
   db.execute("INSERT INTO marketplace.city_commercial_return_staff_authorizations(pickup_approval_id,organisation_member_id,operation,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",approval,member,operation,digest(operation))
  v=yield ac(seller,'list_my_city_commercial_return_work',{'p_operation':'REVIEW','p_limit':20});assert any(x['order_id']==str(order) for x in v['rows'])
  review=dict(p_order_id=order,p_return_id=ret,p_request_id=uuid4(),p_quantity=1,p_evidence_sha256=digest('approved fixture return review'),p_confirmed=True)
  yield ac(seller,'approve_city_commercial_return',review)
  v=yield ac(ids['franchise_user'],'list_my_city_commercial_return_work',{'p_operation':'RECEIVE','p_limit':20});assert any(x['order_id']==str(order) for x in v['rows'])
  receive=dict(p_order_id=order,p_return_id=ret,p_request_id=uuid4(),p_quantity=1,p_condition='WRONG_ITEM',p_evidence_sha256=digest('approved fixture receipt'),p_confirmed=True)
  v=yield ac(seller,'receive_city_commercial_return',receive,('42501',));assert v['denied']
  yield ac(ids['franchise_user'],'receive_city_commercial_return',receive)
  v=yield ac(customer,'read_my_city_commercial_return',{'p_return_id':ret});assert v['status']=='RECEIVED' and v['received_quantity']==1
  qlot=val('SELECT quarantine_lot_id FROM marketplace.return_receipts WHERE return_id=%s',ret)
  assert val("SELECT jsonb_build_array(lot_status,quantity_available,quantity_received) FROM marketplace.inventory_lots WHERE id=%s",qlot)==['QUARANTINE',0,1]
  assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)==0
  assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',UUID(result['source_lot']))==2
  assert val('SELECT count(*) FROM marketplace.refunds WHERE order_id=%s',order)==0
  # Independent Finance role and private refund provider worker, explicitly no browser grant.
  db.execute("INSERT INTO marketplace.city_commercial_refund_release_policies(merchant_account_id,evidence_sha256,finance_reviewer_id,ops_approver_id,approved_at,valid_until,enabled) VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day',true)",merchant,digest('refund policy'),finance,ops)
  db.execute('UPDATE marketplace.commercial_merchant_accounts SET sales_enabled=false WHERE id=%s',merchant)
  db.select_actor(finance);q=val('SELECT marketplace.quote_my_city_commercial_refund(%s)',ret)
  assert q['amountMinor']==2500 and q['pickupFeeMinor']==0
  refund=val('SELECT marketplace.approve_my_city_commercial_refund(%s,%s,%s,%s)',ret,uuid4(),2500,digest('finance approval'));admin()
  # Exact independent read-only bindings; only disposable TEST outer transaction.
  bind_private('gs_refund_status_read');bind_private('gs_refund_status_discovery')
  db.execute("INSERT INTO gramsetu_refund_read_private.staff_scope(user_id,refund_id,merchant_account_id,evidence_sha256,reviewer_id,approver_id,valid_from,valid_until) VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 hour')",finance,refund,merchant,digest('staff grant'),independent_v,independent_o)
  discovery_state.update(key=refund_discovery_key)
  def rs(actor,name,args,denied=False):
   return dict(lane='refundStatus',actor=str(actor),name=name,args=args,expect=denied)
  v=yield rs(customer,'owner-list',{'offset':0});assert len(v['rows'])==1 and v['rows'][0]['state']=='APPROVED'
  role='gramsetu_commercial_refund_worker'
  claim=worker(role,'SELECT gramsetu_refund_runtime.claim(%s,%s,%s)',refund,account,'test');assert claim['state']=='CLAIMED' and claim['amountMinor']==2500
  provider_ref='rfnd_QA'+uuid4().hex[:12];receipt='gr_'+hashlib.sha256(str(refund).encode()).hexdigest()[:36]
  worker(role,'SELECT gramsetu_refund_runtime.mark_review(%s,%s,%s,%s,%s)',refund,UUID(claim['claimId']),account,'test',provider_ref)
  bind=worker(role,'SELECT gramsetu_refund_runtime.bind(%s,%s,%s,%s,%s,%s,%s)',refund,UUID(claim['claimId']),account,'test',provider_ref,2500,receipt);assert bind['state']=='BOUND'
  e={'providerPaymentId':mock_pay['providerPayment'],'providerOrderId':mock_pay['providerOrder'],'amountMinor':3000,'currency':'INR','providerState':'captured','captured':True,'amountRefundedMinor':2500,'captureCandidate':False,'providerRefundId':provider_ref,'refundId':str(refund),'refundMinor':2500,'refundCurrency':'INR','refundState':'processed','refundCandidate':True}
  event='refund_'+uuid4().hex;proof=digest('mock provider refund evidence')
  assert worker(role,'SELECT gramsetu_refund_runtime.record_evidence(%s,%s,%s,%s,%s,%s)',refund,account,'test',event,proof,Jsonb(e))['result']=='COMMITTED'
  assert worker(role,'SELECT gramsetu_refund_runtime.record_evidence(%s,%s,%s,%s,%s,%s)',refund,account,'test',event,proof,Jsonb(e))['result']=='DUPLICATE'
  assert worker(role,'SELECT gramsetu_refund_runtime.finalize(%s,%s,%s)',refund,account,'test') is True
  assert val('SELECT count(*) FROM marketplace.refunds WHERE order_id=%s',order)==1 and val('SELECT amount_minor FROM marketplace.commercial_refund_journal WHERE refund_id=%s',refund)==2500
  assert val('SELECT payment_status FROM marketplace.payments WHERE id=%s',pid)=='PARTIALLY_REFUNDED' and val('SELECT return_status FROM marketplace.returns WHERE id=%s',ret)=='CLOSED'
  assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',qlot)==0
  assert val('SELECT count(*) FROM marketplace.city_commercial_live_launch_releases')==0
  assert val('SELECT amount_minor FROM marketplace.commercial_capture_journal WHERE payment_id=%s',pid)==3000
  v=yield ps('status',{'orderId':order});assert v['status']['status']=='PARTIALLY_REFUNDED'
  v=yield ac(customer,'read_my_city_commercial_customer_receipt',{'p_order':order});assert v==original_receipt
  v=yield rs(customer,'owner-list',{'offset':0});assert len(v['rows'])==1;owner=v['rows'][0];assert owner['state']=='REFUNDED' and owner['recordedRefundMinor']==2500
  assert all(str(x) not in str(v) for x in (order,customer,refund,pid))
  v=yield rs(customer,'owner-read',{'offset':0,'handle':owner['handle']});assert v==owner
  v=yield rs(other,'owner-list',{'offset':0});assert v=={'rows':[],'nextOffset':None}
  v=yield rs(other,'owner-read',{'offset':0,'handle':owner['handle']},True);assert v['denied']
  v=yield rs(finance,'finance-list',{'offset':0});assert len(v['rows'])==1;frow=v['rows'][0];assert frow['handle']!=owner['handle'] and frow['state']=='REFUNDED'
  v=yield rs(finance,'finance-read',{'offset':0,'handle':frow['handle']});assert v==frow
  v=yield rs(finance,'finance-read',{'offset':0,'handle':owner['handle']},True);assert v['denied']
  v=yield rs(customer,'finance-list',{'offset':0},True);assert v['denied']
  db.execute('UPDATE gramsetu_refund_read_private.staff_scope SET revoked_at=clock_timestamp() WHERE refund_id=%s',refund)
  v=yield rs(finance,'finance-list',{'offset':0});assert v=={'rows':[],'nextOffset':None}
  v=yield rs(finance,'finance-read',{'offset':0,'handle':frow['handle']},True);assert v['denied']
  v=yield rs(customer,'owner-read',{'offset':0,'handle':owner['handle']});assert v==owner
  stale=rs(customer,'owner-read',{'offset':0,'handle':owner['handle']},True);stale['rotateSession']=True
  v=yield stale;assert v['denied']
  ui=rs(customer,'owner-list',{'offset':0});ui['ui']='mount'
  v=yield ui;assert len(v['rows'])==1;new=v['rows'][0];assert new['handle']!=owner['handle'] and new['state']=='REFUNDED'
  ui=rs(customer,'owner-read',{'offset':0,'handle':new['handle']});ui['ui']='click'
  v=yield ui;assert v==new
  mock_pay['expectDenied']=True
  v=yield ps('session',{'orderId':order});assert v['denied']
 sequence=scenarios();stage=next(sequence);count=0
 def emit(v):print(json.dumps(v,default=str,ensure_ascii=False),flush=True)
 def stageout(s):return None if s is None else json.loads(json.dumps({k:s[k] for k in ['lane','actor','name','args','rotateSession','ui'] if k in s},default=str))
 emit({'ready':True,'profileSha':profile_sha,'profile':profile,'stage':stageout(stage),'actors':[str(x) for x in [buyer,applicant,verifier,ops,outsider,staff1,staff2,finance,*ids.values()]]})
 for line in sys.stdin:
  req=json.loads(line)
  if req.get('close') is True:break
  try:
   assert stage is not None and set(req)=={'actor','name','lane','args','sessionSha'}
   assert req['actor']==stage['actor'] and req['name']==stage['name'] and req['lane']==stage['lane'] and req['args']==stageout(stage)['args']
   assert isinstance(req['sessionSha'],str) and len(req['sessionSha'])==64
   user=UUID(req['actor'])
   if stage['lane']=='ops':v=ops_rpc(user,stage['dbLane'],stage['name'],stage['args'],stage['role'],stage['policy'],stage['aux'],session_sha=req['sessionSha'])
   elif stage['lane']=='core':v=actor_rpc(user,stage['dbLane'],stage['name'],stage['args'],session_sha=req['sessionSha'])
   elif stage['lane']=='payment':v=payment_stage(user,stage['name'],stage['args'],req['sessionSha'])
   elif stage['lane']=='packet':v=packet_action(user,stage,req['sessionSha'])
   elif stage['lane']=='refundStatus':v=discovery_stage(user,stage,req['sessionSha'])
   elif stage['lane']=='aftercare':v=typed_aftercare(user,stage,req['sessionSha'])
   else:raise AssertionError('closed')
   count+=1
   try:stage=sequence.send(v)
   except StopIteration:stage=None
   emit({'value':v,'stage':stageout(stage),'count':count})
  except BaseException as e:
   print('LOCAL_0231_DIAGNOSTIC',type(e).__name__,str(e),file=sys.stderr,flush=True);emit({'error':getattr(e,'sqlstate',None) or type(e).__name__});raise
 ctx.__exit__(None,None,None);admin();db.execute('ROLLBACK')
 assert val('SELECT gramsetu_ops_private.reviewed_aftercare_test_wiring()') is False and val('SELECT gramsetu_ops_private.reviewed_wiring()') is False and val('SELECT gramsetu_actor_private.reviewed_actor_wiring()') is False and val('SELECT gramsetu_payment_buyer_private.reviewed_wiring()') is False
 assert [val('SELECT count(*) FROM marketplace.'+t) for t in tables]==before
 assert val('SELECT count(*) FROM gramsetu_ops_private.operation_grants')==0 and val('SELECT count(*) FROM gramsetu_payment_buyer_private.binding')==0
 assert all(val('SELECT count(*) FROM gramsetu_return_issue_private.'+t)==0 for t in ('keys','packets','receipts','revocations'))
 assert val('SELECT count(*) FROM gramsetu_test_private.profiles')==0 and val('SELECT count(*) FROM gramsetu_test_private.core_keys')==0 and val('SELECT count(*) FROM gramsetu_test_private.authority_keys')==0
 assert val('SELECT count(*) FROM gramsetu_refund_discovery_private.binding')==0 and val('SELECT count(*) FROM gramsetu_refund_read_private.binding')==0 and val('SELECT count(*) FROM gramsetu_refund_read_private.staff_scope')==0
 emit({'closed':True,'count':count,'rolledBack':True})
finally:
 db.close()
