from pathlib import Path
from uuid import UUID,uuid4
from hashlib import sha256
import subprocess,json
from review_local_errors import DBError
from catalogue_stage import JoinedCatalogueStage
def exercise(n):
    db,val,admin,rpc,grant,digest=[n[k] for k in ('db','val','admin','rpc','grant','digest')]
    apps=n['applicants'];roles=n['roles'];out,ver,ops=(n[k] for k in ('outsider','verifier','ops'))
    APP,VER,OPS=(n[k] for k in ('APP','VER','OPS'));current=n['current_sessions']
    h=lambda x:sha256(x.encode()).hexdigest()
    notice='GRAMSETU-REGISTRATION-PRIVACY-1.0'
    consent={'privacy_notice_version':notice,'application_processing':True,'accuracy_declaration':True,'approval_boundary_acknowledged':True}
    policies={};docs={};artifacts={};enrollment_artifacts={};document_artifacts={}
    forms={}
    for role,u in apps.items():
        t='केवल काल्पनिक परीक्षण: ग्रामसेतु '+role+' की स्वीकृत शर्तें। वास्तविक बिक्री, माल या भुगतान सक्रिय नहीं।'
        p='केवल काल्पनिक परीक्षण: निजता सूचना। निजी पहचान या बैंक विवरण न दें।'
        policy=val("INSERT INTO marketplace.city_commercial_enrollment_policies(role,terms_version,terms_sha256,privacy_version,privacy_sha256,business_approval_sha256,effective_at,enabled) VALUES(%s,'QA-ENROLLMENT-1',%s,%s,%s,%s,clock_timestamp(),true) RETURNING id",role,h(t),notice,h(p),digest(role+' approval'))
        policies[role]=(policy,h(t),h(p));artifacts[h(t)]=(role,t);artifacts[(role,h(p))]=(role,p)
        enrollment_artifacts[str(policy)]={'role':role,'termsVersion':'QA-ENROLLMENT-1','privacyVersion':notice,'termsSha':h(t),'privacySha':h(p)}
        if role!='BUYER':
            kind={'PRODUCER':'SHG','SELLER':'SELLER','FRANCHISE':'FRANCHISE_OPERATOR','DISTRIBUTOR':'LOCAL_PARTNER','DELIVERY':'LOCAL_PARTNER'}[role]
            forms[role]={'application_type':'PARTNER' if role=='DISTRIBUTOR' else role,'schema_version':'gramsetu-registration/1.2','client_state':'SUBMITTED','organisation':{'organisation_type':kind,'public_name':'QA synthetic '+role},'applicant':{'representative_name':'QA synthetic'},'operating_site':{'site_name':'QA synthetic site '+role,'village':'QA synthetic village','state':'Madhya Pradesh','district':'Ujjain','pincode':'456001'},'profile':{'producer_type':'SHG','activity_types':['MADE','PACKED']} if role=='PRODUCER' else {'partner_type':role} if role in ('DISTRIBUTOR','DELIVERY') else {},'evidence':{'upload_status':'NOT_ENABLED_PRIVATE_EVIDENCE_REQUIRED'},'consent':{'notice_version':notice,'application_processing':True,'accuracy_declaration':True,'approval_boundary_acknowledged':True}}
        for k in ('AGREEMENT_RECEIPT','ROLE_CARD','MEMBERSHIP_CERTIFICATE'):
            text='केवल काल्पनिक परीक्षण · ग्रामसेतु '+role+' '+k+'। सरकारी प्रमाणपत्र, लाइसेंस या डिजिटल हस्ताक्षर नहीं।'
            did=val("INSERT INTO marketplace.city_commercial_membership_document_policies(enrollment_policy_id,kind,template_version,template_sha256,business_approval_sha256,enabled,effective_at,expires_at) VALUES(%s,%s,'QA-ENROLLMENT-DOC-1',%s,%s,true,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",policy,k,h(text),digest(role+k+' approved'))
            docs[(role,k)]=did;artifacts[h(text)]=(role,text)
            document_artifacts[str(did)]={'templateVersion':'QA-ENROLLMENT-DOC-1','sha256':h(text)}
    actors={**apps,'OUTSIDER':out,'VERIFIER':ver,'OPS':ops}
    actor_roles={str(v):k for k,v in actors.items()}
    # Independent fixture mapping; generation is not browser-controlled.
    sessions={role:{'actor':str(u),'session':str(uuid4()),'generation':1} for role,u in actors.items()}
    for obj in sessions.values():current[obj['actor']]=obj['session']+'|'+str(obj['generation'])
    cfg={'sourceSha':'c13e0adec6e2424a416834f6f28167cd5285134e','actors':{k:str(v) for k,v in actors.items()},'sessions':sessions,'enrollmentArtifacts':enrollment_artifacts,'documentArtifacts':document_artifacts}
    proc=subprocess.Popen(['node',str(Path(__file__).with_name('browser.cjs'))],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
    def send(x):proc.stdin.write(json.dumps(x,default=str)+'\n');proc.stdin.flush()
    send(cfg);eids={};proofs={};assignments={};manifests={};docids={};counts={}
    catalogue=JoinedCatalogueStage(n,actors,eids,docids)
    def bind(who,method,args,**kw):
        u=actors[who];lane=VER if who=='VERIFIER' else OPS if who=='OPS' else APP
        return rpc(u,lane,method,args,**kw)
    try:
        while True:
            line=proc.stdout.readline();assert line,'signed enrollment native child EOF'
            req=json.loads(line);op=req['op'];a=req.get('args',{})
            if op=='done':break
            if op=='catalogue_setup':
                assert a=={};send({'op':op,'status':200,'value':catalogue.setup()});continue
            if op in ('catalogue_evidence','catalogue_stock'):
                assert a=={};send({'op':op,'status':200,'value':catalogue.evidence() if op=='catalogue_evidence' else catalogue.stock()});continue
            if op=='fixture':
                role=a['role'];stage=a['stage'];assert role in apps
                u=apps[role];eid=eids[role];admin()
                if stage=='PREPARE':
                    assert role not in proofs
                    proofs[role]=val("INSERT INTO marketplace.city_commercial_identity_proofs(enrollment_id,verified_user_id,identity_manifest_sha256,private_identity_reference,verified_at,expires_at) VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",eid,u,digest(role+' identity'),uuid4())
                    if role!='BUYER':
                        intake=val("SELECT intake_id FROM marketplace.city_commercial_enrollments WHERE id=%s",eid)
                        for event,decision in [('STARTED_REVIEW','REVIEW_STARTED'),('APPROVED_IN_PRINCIPLE','PRELIMINARY_REVIEW_PASSED')]:
                            bind('VERIFIER','review_registration',dict(p_registration_intake_id=intake,p_event_type=event,p_decision_code=decision,p_idempotency_key=uuid4(),p_event_payload={}))
                        mf=val("INSERT INTO marketplace.city_commercial_evidence_manifests(enrollment_id,manifest_sha256,private_storage_reference,expires_at) VALUES(%s,%s,%s,clock_timestamp()+interval '1 day') RETURNING id",eid,digest(role+' manifest'),uuid4())
                        ass=val("INSERT INTO marketplace.city_commercial_enrollment_review_assignments(enrollment_id,evidence_manifest_id,reviewer_id,operations_id,private_review_evidence_sha256,expires_at) VALUES(%s,%s,%s,%s,%s,clock_timestamp()+interval '1 day') RETURNING id",eid,mf,ver,ops,digest(role+' independent review'))
                        assignments[role]=ass;manifests[role]=mf
                elif stage=='SITE':
                        assert role in assignments and role in manifests
                        mf=manifests[role]
                        val("INSERT INTO marketplace.city_commercial_activation_site_reviews(enrollment_id,evidence_manifest_id,verifier_id,site_evidence_sha256,site_name,state,district,village,pincode,verified_at,expires_at) VALUES(%s,%s,%s,%s,%s,'Madhya Pradesh','Ujjain','QA synthetic village','456001',clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",eid,mf,ver,digest(role+' site'),'QA synthetic site '+role)
                        if role=='DELIVERY':
                            val("INSERT INTO marketplace.city_commercial_delivery_transport_reviews(enrollment_id,evidence_manifest_id,verifier_id,transport_mode,safety_training_evidence_sha256,applicable_document_review_sha256,motor_document_evidence_sha256,private_transport_reference,max_load_grams,max_daily_deliveries,max_route_km,verified_at,expires_at) VALUES(%s,%s,%s,'MOTOR_TWO_WHEELER',%s,%s,%s,%s,5000,10,15,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",eid,mf,ver,digest('safety'),digest('docs'),digest('motor'),uuid4())
                elif stage=='REVOKE':
                    db.execute("UPDATE marketplace.city_commercial_identity_proofs SET revoked_at=clock_timestamp() WHERE id=%s",(proofs[role],))
                else:raise AssertionError('fixture action')
                send({'op':op,'status':200,'value':str(assignments[role]) if role in assignments else True});continue
            role=actor_roles[a['actor']];ses=sessions[role]
            if a.get('session')!=ses['session'] or a.get('generation')!=ses['generation']:
                send({'op':op,'status':403,'value':None});continue
            if op=='catalogue_artifact':
                result=catalogue.artifact(role,a.get('kind'),a.get('payload'));send({'op':op,'status':200 if result is not None else 403,'value':result});continue
            if op=='artifact':
                sha=a['sha'];artifact=artifacts.get(sha) or artifacts.get((role,sha))
                allowed=artifact is not None and artifact[0]==role
                send({'op':op,'status':200 if allowed else 403,'value':artifact[1] if allowed else None});continue
            assert op=='rpc'
            method=a['method'];args=a['payload'];kw={};counts[method]=counts.get(method,0)+1
            if catalogue.accepts(method,role):
                result=catalogue.call(role,method,args);send({'op':op,'status':result[0],'value':result[1]});continue
            allowed=False
            if role in apps:
                policy,t,p=policies[role]
                if method=='read_city_commercial_enrollment_policy':allowed=args=={'p_role':role};kw={'role':role,'policy':policy}
                elif method in ('read_my_city_commercial_enrollments','read_my_city_commercial_actor_activations','list_my_city_commercial_membership_documents'):allowed=args=={}
                elif method=='read_my_city_commercial_delivery_status':allowed=role=='DELIVERY' and args=={};kw={'role':'DELIVERY'}
                elif method==('submit_city_commercial_delivery_enrollment' if role=='DELIVERY' else 'submit_city_commercial_enrollment'):
                    expected={'p_policy_id':str(policy),'p_terms_sha256':t,'p_privacy_sha256':p,'p_payload':forms.get(role),'p_consent':consent,'p_request_id':args.get('p_request_id'),'p_confirmed':True}
                    if role!='DELIVERY':expected['p_role']=role
                    allowed=args==expected and role not in eids;kw={'role':role,'policy':policy}
                elif method=='activate_my_city_commercial_buyer':allowed=role=='BUYER' and args.get('p_enrollment_id')==str(eids.get(role)) and args.get('p_confirmed') is True;kw={'role':role}
                elif method=='issue_my_city_commercial_membership_document':
                    match=next((k for (r,k),v in docs.items() if r==role and str(v)==args.get('p_document_policy_id')),None)
                    allowed=bool(match and args.get('p_enrollment_id')==str(eids.get(role)) and args.get('p_confirmed') is True)
                    if allowed:kw={'role':role,'policy':policy,'aux':docs[(role,match)]}
                elif method=='read_my_city_commercial_membership_document':allowed=set(args)=={'p_document_id'}
            elif role=='OUTSIDER':allowed=method in ('read_my_city_commercial_enrollments','list_my_city_commercial_membership_documents') and args=={} or method=='read_my_city_commercial_membership_document' and set(args)=={'p_document_id'}
            elif role in ('VERIFIER','OPS'):
                if method=='list_my_city_commercial_enrollment_review_work':allowed=args=={'p_limit':30}
                elif method=='act_my_city_commercial_enrollment_review':
                    r=next((r for r,v in assignments.items() if str(v)==args.get('p_assignment')),None)
                    allowed=bool(r and args.get('p_confirmed') is True and args.get('p_action') in (('ATTEST',) if role=='VERIFIER' else ('BIND_PENDING','ACTIVATE') if r!='DELIVERY' else ('BIND_PENDING',)))
                elif method=='approve_my_city_commercial_delivery_assignment':
                    allowed=role=='OPS' and str(assignments.get('DELIVERY'))==args.get('p_assignment') and args.get('p_confirmed') is True;kw={'role':'DELIVERY'}
            if not allowed:
                send({'op':op,'status':403,'value':None});continue
            try:
                value=bind(role,method,args,**kw)
                if method.startswith('submit_city_commercial_'):
                    eid=UUID(str(value));assert bind(role,method,args,**kw)==eid;eids[role]=eid;print('PASS actual signed browser enrollment '+role,flush=True)
                if method=='issue_my_city_commercial_membership_document':
                    docids[(role,match)]=UUID(str(value))
                if method=='approve_my_city_commercial_delivery_assignment':assert value['home_delivery_active'] is False
                send({'op':op,'status':200,'value':value})
            except DBError as err:
                print('native denied '+role+' '+method+' '+err.sqlstate,flush=True)
                send({'op':op,'status':403,'value':None})
        assert proc.wait(timeout=20)==0
    finally:
        if proc.poll() is None:proc.kill();proc.wait(timeout=10)
    assert len(eids)==6 and len(docids)==18
    catalogue.verify_final()
    for (role,k),doc in docids.items():
        assert bind('OUTSIDER','read_my_city_commercial_membership_document',{'p_document_id':doc}) is None
        v=bind(role,'read_my_city_commercial_membership_document',{'p_document_id':doc})
        assert v['status']==('ACCEPTANCE_RECEIPT' if k=='AGREEMENT_RECEIPT' else 'INACTIVE' if role=='DELIVERY' else 'CURRENT_GRAMSETU_ROLE')
        assert v['official_government_credential'] is False and v['digital_signature'] is False
    assert val('SELECT count(*) FROM marketplace.orders')==0 and val('SELECT count(*) FROM marketplace.payments')==0
    assert val('SELECT count(*) FROM marketplace.city_commercial_membership_documents')==18
    assert val('SELECT count(*) FROM marketplace.city_commercial_delivery_admissions')==1
    assert val('SELECT gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled()') is False
    from commerce_stage import exercise as commerce
    commerce(n,catalogue,actors,eids)
    print('PASS actual native six enrollments, eighteen scoped docs, outsider denied, DELIVERY revoke, joined commerce subsequent, '+str(counts))
