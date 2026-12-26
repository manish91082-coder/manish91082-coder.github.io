"""Independent same-running disposable enrollment review. Only exact preallocated
actors, policy/artifact bytes, known forms and assigned transitions; no browser
issuer, no real identity/email, no broad grant. Existing native role RPCs."""
import hashlib,json,time
from contextlib import contextmanager
from pathlib import Path
from uuid import UUID,uuid4
P=Path(__file__).resolve().parent.parent
APP,VER,OPS='gs_ops_applicant_rpc','gs_ops_verifier_rpc','gs_ops_activator_rpc'
SHAPES=json.loads((P/'0210-operational-external-routes.json').read_text())
SHAPES.update({
 'submit_city_commercial_delivery_enrollment':dict(lanes=[APP],resource_kind='enrollment_policy',resource_key='p_policy_id',params=[['p_policy_id','uuid'],['p_terms_sha256','text'],['p_privacy_sha256','text'],['p_payload','jsonb'],['p_consent','jsonb'],['p_request_id','uuid'],['p_confirmed','boolean']]),
 'read_my_city_commercial_delivery_status':dict(lanes=[APP],resource_kind='self_list',resource_key=None,params=[]),
 'approve_my_city_commercial_delivery_assignment':dict(lanes=[OPS],resource_kind='assignment',resource_key='p_assignment',params=[['p_assignment','uuid'],['p_request_id','uuid'],['p_confirmed','boolean']])})
ROUTES={'read_city_commercial_enrollment_policy','submit_city_commercial_enrollment','read_my_city_commercial_enrollments','read_my_city_commercial_actor_activations','list_my_city_commercial_membership_documents','issue_my_city_commercial_membership_document','read_my_city_commercial_membership_document','activate_my_city_commercial_buyer','list_my_city_commercial_enrollment_review_work','act_my_city_commercial_enrollment_review','submit_city_commercial_delivery_enrollment','read_my_city_commercial_delivery_status','approve_my_city_commercial_delivery_assignment'}
ROLES={'BUYER','PRODUCER','SELLER','FRANCHISE','DISTRIBUTOR','DELIVERY'}
NOTICE='GRAMSETU-REGISTRATION-PRIVACY-1.0'
CONSENT={'privacy_notice_version':NOTICE,'application_processing':True,'accuracy_declaration':True,'approval_boundary_acknowledged':True}
def canon(x):return json.dumps(x,sort_keys=True,separators=(',',':'),ensure_ascii=False,default=str)
def digest(x):return hashlib.sha256(x.encode()).hexdigest()
def lane(role):return VER if role=='VERIFIER' else OPS if role=='OPS' else APP
def form(role):
 if role=='BUYER':return None
 kind={'PRODUCER':'SHG','SELLER':'SELLER','FRANCHISE':'FRANCHISE_OPERATOR','DISTRIBUTOR':'LOCAL_PARTNER','DELIVERY':'LOCAL_PARTNER'}[role]
 return {'application_type':'PARTNER' if role=='DISTRIBUTOR' else role,'schema_version':'gramsetu-registration/1.2','client_state':'SUBMITTED','organisation':{'organisation_type':kind,'public_name':'QA synthetic '+role},'applicant':{'representative_name':'QA synthetic'},'operating_site':{'site_name':'QA synthetic site '+role,'village':'QA synthetic village','state':'Madhya Pradesh','district':'Ujjain','pincode':'456001'},'profile':{'producer_type':'SHG','activity_types':['MADE','PACKED']} if role=='PRODUCER' else {'partner_type':role} if role in ('DISTRIBUTOR','DELIVERY') else {},'evidence':{'upload_status':'NOT_ENABLED_PRIVATE_EVIDENCE_REQUIRED'},'consent':{'notice_version':NOTICE,'application_processing':True,'accuracy_declaration':True,'approval_boundary_acknowledged':True}}
class EnrollmentStage:
 def __init__(self,db,meta,profile,profile_sha,review_context,active,guard,registry,admin):
  self.db=db;self.m=meta;self.profile=profile;self.ps=profile_sha;self.ctx=review_context;self.active=active;self.guard=guard;self.registry=registry;self.admin=admin
  self.actors=meta['enrollmentActors'];self.roles={v:k for k,v in self.actors.items()};self.policies=meta['enrollmentPolicies'];self.docs=meta['enrollmentDocuments']
  assert set(self.actors)==ROLES|{'VERIFIER','OPS','OUTSIDER'} and len(self.roles)==9 and self.actors['OPS']==meta['ops']
  assert all(self.actors[r] not in (meta['buyer'],meta['seller'],meta['counter'],meta['finance']) for r in ROLES)
  expected={APP:'cdae86597d01fac52d1177499a64cb43be8a8dbff6cbe1ecf0a2722aebc4f76b',VER:'14442927ed3bc2f6c1ac58bdf23cced2017dce1cfdb4d483885320864ab19072',OPS:'048ac9b96eef45c741ff4329cd2037d1d68fee68282b60373dbaf2bca83840e0'}
  assert all(profile['lanes'][l]['allowlist_sha256']==v for l,v in expected.items()),'canonical enrollment complete ACL drift'
  self.setup=False;self.proofs={};self.assignments={};self.manifests={};self.revoked=False
 def val(self,q,*a):return self.db.execute(q,a).fetchone()[0]
 def accepts(self,route):return route in ROUTES|{'enrollment_setup','enrollment_prepare','enrollment_site','enrollment_revoke'}
 def eid(self,role):
  r=self.db.execute('SELECT id FROM marketplace.city_commercial_enrollments WHERE applicant_id=%s AND policy_id=%s',UUID(self.actors[role]),UUID(self.policies[role]['id'])).rows
  assert len(r)<=1
  return r[0][0] if r else None
 def typ(self,route,args):
  info=SHAPES[route];assert isinstance(args,dict) and set(args)=={k for k,t in info['params']}
  out={}
  for k,t in info['params']:
   v=args[k]
   if t=='uuid':assert isinstance(v,str) and str(UUID(v))==v;v=UUID(v)
   elif t=='integer':assert type(v)==int and v==30
   elif t=='text':assert isinstance(v,str) and len(v)<=128
   elif t=='boolean':assert v is True
   elif t=='jsonb':assert v is None or isinstance(v,dict)
   else:raise AssertionError('unreviewed typed enrollment')
   out[k]=v
  return out
 def intent(self,actor,route,args):
  info=SHAPES[route];l=lane(self.roles[actor]);assert l in info['lanes'];typed=self.typ(route,args);rid=info['resource_key']
  return dict(profileSha=self.ps,actor=actor,sessionSha=digest('current-'+actor),lane=l,operation=route,resourceKind=info['resource_kind'],resourceId=args[rid] if rid else None,argsSha=digest(canon(typed)),offerScopeId=str(self.ctx['scope'])),typed
 @contextmanager
 def idle_guard(self):
  # Atomic check under owner DB guard; release immediately while native lane active.
  deadline=time.monotonic()+12
  while True:
   self.guard.acquire()
   if self.active() is None:break
   self.guard.release()
   if time.monotonic()>=deadline:raise AssertionError('native fixture lease busy')
   time.sleep(.03)
  try:
   self.admin();yield
  finally:self.guard.release()
 def stage(self,actor,route,args):
  assert actor in self.roles and isinstance(args,dict);role=self.roles[actor]
  if route in ROUTES:
   intent,typed=self.intent(actor,route,args);key=canon(intent)
   # Exact immutable prior-reviewed read/submit replay remains native current check.
   if key in self.registry:return {'approved':True}
  with self.idle_guard():
   if route=='enrollment_setup':
    assert role=='VERIFIER' and args=={} and not self.setup
    # Commerce is already complete; only then switch disposable current policies.
    assert self.val("SELECT count(*) FROM marketplace.commercial_refund_journal")>=1
    assert all(self.eid(r) is None for r in ROLES)
    self.db.execute('UPDATE marketplace.city_commercial_enrollment_policies SET enabled=false WHERE enabled AND revoked_at IS NULL')
    for r,u in self.actors.items():
     if r not in ROLES:continue
     p=self.policies[r];assert digest(p['terms'])==p['termsSha'] and digest(p['privacy'])==p['privacySha'] and p['privacyVersion']==NOTICE
     self.db.execute("INSERT INTO marketplace.city_commercial_enrollment_policies(id,role,terms_version,terms_sha256,privacy_version,privacy_sha256,business_approval_sha256,effective_at,enabled) VALUES(%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),true)",UUID(p['id']),r,p['termsVersion'],p['termsSha'],NOTICE,p['privacySha'],digest(r+' local independent policy'))
     for d in self.docs[r]:
      assert digest(d['text'])==d['sha256']
      self.db.execute("INSERT INTO marketplace.city_commercial_membership_document_policies(id,enrollment_policy_id,kind,template_version,template_sha256,business_approval_sha256,enabled,effective_at,expires_at) VALUES(%s,%s,%s,%s,%s,%s,true,clock_timestamp(),clock_timestamp()+interval '1 day')",UUID(d['id']),UUID(p['id']),d['kind'],d['templateVersion'],d['sha256'],digest(r+d['kind']+' review'))
    self.setup=True;return {'approved':True}
   assert self.setup
   if route in ('enrollment_prepare','enrollment_site','enrollment_revoke'):
    assert set(args)=={'role'} and args['role'] in ROLES;r=args['role'];u=UUID(self.actors[r]);eid=self.eid(r);assert eid
    if route=='enrollment_prepare':
     assert role=='VERIFIER' and r not in self.proofs
     self.proofs[r]=self.val("INSERT INTO marketplace.city_commercial_identity_proofs(enrollment_id,verified_user_id,identity_manifest_sha256,private_identity_reference,verified_at,expires_at) VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",eid,u,digest(r+' synthetic identity'),uuid4())
     if r!='BUYER':
      intake=self.val('SELECT intake_id FROM marketplace.city_commercial_enrollments WHERE id=%s',eid)
      for event,decision in [('STARTED_REVIEW','REVIEW_STARTED'),('APPROVED_IN_PRINCIPLE','PRELIMINARY_REVIEW_PASSED')]:
       self.ctx['ops_rpc'](UUID(actor),VER,'review_registration',dict(p_registration_intake_id=intake,p_event_type=event,p_decision_code=decision,p_idempotency_key=uuid4(),p_event_payload={}),session_sha=digest('current-'+actor))
      mf=self.val("INSERT INTO marketplace.city_commercial_evidence_manifests(enrollment_id,manifest_sha256,private_storage_reference,expires_at) VALUES(%s,%s,%s,clock_timestamp()+interval '1 day') RETURNING id",eid,digest(r+' synthetic manifest'),uuid4())
      ass=self.val("INSERT INTO marketplace.city_commercial_enrollment_review_assignments(enrollment_id,evidence_manifest_id,reviewer_id,operations_id,private_review_evidence_sha256,expires_at) VALUES(%s,%s,%s,%s,%s,clock_timestamp()+interval '1 day') RETURNING id",eid,mf,UUID(self.actors['VERIFIER']),UUID(self.actors['OPS']),digest(r+' independent review'))
      self.manifests[r]=mf;self.assignments[r]=ass
     return {'approved':True,'assignment':str(self.assignments[r]) if r in self.assignments else None}
    if route=='enrollment_site':
     assert role=='VERIFIER' and r in self.assignments
     mf=self.manifests[r];self.val("INSERT INTO marketplace.city_commercial_activation_site_reviews(enrollment_id,evidence_manifest_id,verifier_id,site_evidence_sha256,site_name,state,district,village,pincode,verified_at,expires_at) VALUES(%s,%s,%s,%s,%s,'Madhya Pradesh','Ujjain','QA synthetic village','456001',clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",eid,mf,UUID(actor),digest(r+' synthetic site'),'QA synthetic site '+r)
     if r=='DELIVERY':self.val("INSERT INTO marketplace.city_commercial_delivery_transport_reviews(enrollment_id,evidence_manifest_id,verifier_id,transport_mode,safety_training_evidence_sha256,applicable_document_review_sha256,motor_document_evidence_sha256,private_transport_reference,max_load_grams,max_daily_deliveries,max_route_km,verified_at,expires_at) VALUES(%s,%s,%s,'MOTOR_TWO_WHEELER',%s,%s,%s,%s,5000,10,15,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",eid,mf,UUID(actor),digest('synthetic safety'),digest('synthetic docs'),digest('synthetic motor'),uuid4())
     return {'approved':True}
    assert role=='OPS' and r=='DELIVERY' and r in self.proofs and not self.revoked
    self.db.execute('UPDATE marketplace.city_commercial_identity_proofs SET revoked_at=clock_timestamp() WHERE id=%s',self.proofs[r]);self.revoked=True;return {'approved':True}
   assert route in ROUTES;kw={};allowed=False
   if role in ROLES:
    p=self.policies[role];pid=UUID(p['id']);eid=self.eid(role)
    if route=='read_city_commercial_enrollment_policy':allowed=args=={'p_role':role};kw={'role':role,'policy':pid}
    elif route in ('read_my_city_commercial_enrollments','read_my_city_commercial_actor_activations','list_my_city_commercial_membership_documents'):allowed=args=={}
    elif route=='read_my_city_commercial_delivery_status':allowed=role=='DELIVERY' and args=={};kw={'role':role}
    elif route==('submit_city_commercial_delivery_enrollment' if role=='DELIVERY' else 'submit_city_commercial_enrollment'):
     expected={'p_policy_id':p['id'],'p_terms_sha256':p['termsSha'],'p_privacy_sha256':p['privacySha'],'p_payload':form(role),'p_consent':CONSENT,'p_request_id':args.get('p_request_id'),'p_confirmed':True}
     if role!='DELIVERY':expected['p_role']=role
     allowed=args==expected and eid is None;kw={'role':role,'policy':pid}
    elif route=='activate_my_city_commercial_buyer':allowed=role=='BUYER' and role in self.proofs and args['p_enrollment_id']==str(eid);kw={'role':role}
    elif route=='issue_my_city_commercial_membership_document':
     d=next((d for d in self.docs[role] if d['id']==args['p_document_policy_id']),None)
     allowed=d is not None and eid is not None and args['p_enrollment_id']==str(eid);kw={'role':role,'policy':pid,'aux':UUID(d['id'])} if d else {}
    elif route=='read_my_city_commercial_membership_document':
     allowed=self.val('SELECT count(*) FROM marketplace.city_commercial_membership_documents WHERE id=%s AND owner_user_id=%s',typed['p_document_id'],UUID(actor))==1
   elif role=='OUTSIDER':
    allowed=route in ('read_my_city_commercial_enrollments','list_my_city_commercial_membership_documents') and args=={} or route=='read_my_city_commercial_membership_document' and self.val('SELECT count(*) FROM marketplace.city_commercial_membership_documents d WHERE d.id=%s AND d.owner_user_id=ANY(%s::uuid[])',typed['p_document_id'],'{'+','.join(self.actors[r] for r in ROLES)+'}')==1
   elif role in ('VERIFIER','OPS'):
    if route=='list_my_city_commercial_enrollment_review_work':allowed=args=={'p_limit':30}
    elif route=='act_my_city_commercial_enrollment_review':
     r=next((r for r,v in self.assignments.items() if str(v)==args['p_assignment']),None)
     allowed=r is not None and args['p_action'] in (('ATTEST',) if role=='VERIFIER' else ('BIND_PENDING','ACTIVATE') if r!='DELIVERY' else ('BIND_PENDING',))
    elif route=='approve_my_city_commercial_delivery_assignment':allowed=role=='OPS' and str(self.assignments.get('DELIVERY'))==args['p_assignment'];kw={'role':'DELIVERY'}
   assert allowed,'unreviewed enrollment grant'
   gid=self.ctx['grant'](UUID(actor),intent['lane'],route,typed,**kw)
   sc,until=self.db.execute('SELECT scope_sha256,floor(extract(epoch from valid_until)*1000)::bigint FROM gramsetu_ops_private.operation_grants WHERE id=%s',gid).fetchone()
   self.registry[key]={**intent,'grantId':str(gid),'scopeSha256':sc,'validUntilMs':until}
   print('PASS staged exact enrollment grant '+route,flush=True,file=__import__('sys').stderr)
   return {'approved':True}
 def verify_final(self):
  assert self.setup and self.revoked and set(self.proofs)==ROLES and len(self.assignments)==5
  with self.idle_guard():
   for role in ROLES:
    eid=self.eid(role);assert eid
    docs=self.db.execute('SELECT d.id,p.kind FROM marketplace.city_commercial_membership_documents d JOIN marketplace.city_commercial_membership_document_policies p ON p.id=d.document_policy_id WHERE d.enrollment_id=%s AND d.owner_user_id=%s',eid,UUID(self.actors[role])).rows;assert len(docs)==3
    for doc,kind in docs:
     args={'p_document_id':doc};v=self.ctx['ops_rpc'](UUID(self.actors[role]),APP,'read_my_city_commercial_membership_document',args,session_sha=digest('current-'+self.actors[role]))
     assert v['status']==('ACCEPTANCE_RECEIPT' if kind=='AGREEMENT_RECEIPT' else 'INACTIVE' if role=='DELIVERY' else 'CURRENT_GRAMSETU_ROLE') and v['official_government_credential'] is False and v['digital_signature'] is False
     assert self.ctx['ops_rpc'](UUID(self.actors['OUTSIDER']),APP,'read_my_city_commercial_membership_document',args,session_sha=digest('current-'+self.actors['OUTSIDER'])) is None
  assert self.val('SELECT count(*) FROM marketplace.city_commercial_delivery_admissions WHERE enrollment_id=%s',self.eid('DELIVERY'))==1
  print('PASS actual same-host six independent enrollments, 18 owner-bound documents, scoped delivery admission and revoked identity',flush=True,file=__import__('sys').stderr)
