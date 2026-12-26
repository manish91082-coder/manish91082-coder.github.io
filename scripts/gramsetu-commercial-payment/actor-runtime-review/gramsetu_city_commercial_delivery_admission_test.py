"""Disposable actual commercial delivery admission, no real identity/vehicle/service."""
from uuid import uuid4
from hashlib import sha256
import re
from review_local_errors import DBError,Jsonb

def exercise_city_commercial_delivery_admission(db, *, run_browser=False):
    def run(sql,*args):return db.execute(sql,args)
    def one(sql,*args):return run(sql,*args).fetchone()[0]
    def actor(uid):run('RESET ROLE');run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));run('SET LOCAL ROLE authenticated')
    def trusted():run('RESET ROLE')
    def reject(code,sql,*args):
        with db.transaction(force_rollback=True):
            try:one(sql,*args)
            except DBError as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
            else:raise AssertionError('unexpected delivery success')
    def digest(s):return sha256(('SYNTHETIC DELIVERY QA '+str(s)).encode()).hexdigest()
    assert re.fullmatch(r"gramsetu_stock_test_[0-9a-f]{12}",one("SELECT current_database()"))
    with db.transaction(force_rollback=True):
        uid,other,verifier,ops=map(str,(uuid4(),uuid4(),uuid4(),uuid4()))
        for user in (uid,other,verifier,ops):run('INSERT INTO neon_auth."user"(id) VALUES(%s)',user)
        run("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'VERIFIER'),(%s,'OPERATIONS_ADMIN')",verifier,ops)
        notice='GRAMSETU-REGISTRATION-PRIVACY-1.0';terms=digest('terms');privacy=digest('privacy');req=str(uuid4())
        policy=one("INSERT INTO marketplace.city_commercial_enrollment_policies(role,terms_version,terms_sha256,privacy_version,privacy_sha256,business_approval_sha256,effective_at,enabled) VALUES('DELIVERY',%s,%s,%s,%s,%s,clock_timestamp(),false) RETURNING id",'QA-DELIVERY-'+req[:8],terms,notice,privacy,digest('business'))
        form={'application_type':'DELIVERY','schema_version':'gramsetu-registration/1.2','client_state':'SUBMITTED','organisation':{'organisation_type':'LOCAL_PARTNER','public_name':'QA delivery partner'},'applicant':{'representative_name':'QA synthetic driver'},'operating_site':{'site_name':'QA delivery base','village':'QA village','state':'Madhya Pradesh','district':'Ujjain','pincode':'456001'},'profile':{'partner_type':'DELIVERY'},'evidence':{'upload_status':'NOT_ENABLED_PRIVATE_EVIDENCE_REQUIRED'},'consent':{'notice_version':notice,'application_processing':True,'accuracy_declaration':True,'approval_boundary_acknowledged':True}}
        consent={'privacy_notice_version':notice,'application_processing':True,'accuracy_declaration':True,'approval_boundary_acknowledged':True}
        submit='SELECT marketplace.submit_city_commercial_delivery_enrollment(%s,%s,%s,%s,%s,%s,%s)'
        admission_sql='SELECT marketplace.approve_city_commercial_delivery_admission(%s,%s,%s)'
        coverage_sql='SELECT marketplace.approve_city_commercial_delivery_coverage(%s,%s,%s)'
        read='SELECT marketplace.read_my_city_commercial_delivery_status()'
        actor(uid);assert one("SELECT marketplace.read_city_commercial_enrollment_policy('DELIVERY')") is None
        reject('55000',submit,policy,terms,privacy,Jsonb(form),Jsonb(consent),req,True)
        trusted();run('UPDATE marketplace.city_commercial_enrollment_policies SET enabled=true WHERE id=%s',policy)
        actor(uid);assert one("SELECT marketplace.read_city_commercial_enrollment_policy('DELIVERY')")['role']=='DELIVERY'
        reject('42501',submit,policy,digest('wrong'),privacy,Jsonb(form),Jsonb(consent),req,True)
        reject('22023',submit,policy,terms,privacy,Jsonb(dict(form,profile={'partner_type':'LOCAL_STORE'})),Jsonb(consent),req,True)
        reject('22023',submit,policy,terms,privacy,Jsonb(dict(form,reference_product_id={'raw':'forbidden'})),Jsonb(consent),req,True)
        eid=one(submit,policy,terms,privacy,Jsonb(form),Jsonb(consent),req,True)
        assert one(submit,policy,terms,privacy,Jsonb(form),Jsonb(consent),req,True)==eid
        reject('22023',submit,policy,terms,privacy,Jsonb(form),Jsonb(consent),uuid4(),True)
        assert one(read)[0]['home_delivery_active'] is False and one(read)[0]['admission_id'] is None
        # 0207: accepted agreement is printable even when admission pending; no
        # delivery role card/certificate until separately approved 0165 proof.
        trusted();doc_templates={}
        for kind in ('AGREEMENT_RECEIPT','ROLE_CARD','MEMBERSHIP_CERTIFICATE'):
            doc_templates[kind]=one("INSERT INTO marketplace.city_commercial_membership_document_policies(enrollment_policy_id,kind,template_version,template_sha256,business_approval_sha256,enabled,effective_at,expires_at) VALUES(%s,%s,'QA-DELIVERY-DOC-1',%s,%s,true,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",policy,kind,digest(kind+' template'),digest(kind+' approval'))
        issue_doc="SELECT marketplace.issue_my_city_commercial_membership_document(%s,%s,%s,true)"
        list_docs="SELECT marketplace.list_my_city_commercial_membership_documents()"
        read_doc="SELECT marketplace.read_my_city_commercial_membership_document(%s)"
        actor(uid);entry=one(list_docs)[0];assert entry['role']=='DELIVERY' and entry['role_current'] is False
        assert {t['kind']:t['can_issue'] for t in entry['templates']}=={'AGREEMENT_RECEIPT':True,'ROLE_CARD':False,'MEMBERSHIP_CERTIFICATE':False}
        agreement_key=uuid4();agreement=one(issue_doc,eid,doc_templates['AGREEMENT_RECEIPT'],agreement_key)
        assert one(read_doc,agreement)['status']=='ACCEPTANCE_RECEIPT'
        for k in ('ROLE_CARD','MEMBERSHIP_CERTIFICATE'):reject('55000',issue_doc,eid,doc_templates[k],uuid4())
        actor(other);assert one(list_docs)==[] and one(read_doc,agreement) is None
        reject('42501',issue_doc,eid,doc_templates['AGREEMENT_RECEIPT'],uuid4())
        actor(uid)
        intake=next(x['intake_id'] for x in one('SELECT marketplace.read_my_city_commercial_enrollments()') if x['enrollment_id']==str(eid))
        actor(other);assert one(read)==[];reject('42501',admission_sql,eid,uuid4(),True)
        actor(verifier);one("SELECT marketplace.review_registration(%s,'STARTED_REVIEW','REVIEW_STARTED',%s,'{}'::jsonb)",intake,uuid4())
        one("SELECT marketplace.review_registration(%s,'APPROVED_IN_PRINCIPLE','PRELIMINARY_REVIEW_PASSED',%s,'{}'::jsonb)",intake,uuid4())
        trusted()
        manifest=one("INSERT INTO marketplace.city_commercial_evidence_manifests(enrollment_id,manifest_sha256,private_storage_reference,expires_at) VALUES(%s,%s,%s,clock_timestamp()+interval '1 day') RETURNING id",eid,digest('manifest'),uuid4())
        proof=one("INSERT INTO marketplace.city_commercial_identity_proofs(enrollment_id,verified_user_id,identity_manifest_sha256,private_identity_reference,verified_at,expires_at) VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",eid,uid,digest('identity'),uuid4())
        actor(verifier);one('SELECT marketplace.attest_city_commercial_business_role(%s,%s,%s,true)',eid,digest('manifest'),uuid4())
        actor(ops);org=one('SELECT marketplace.bind_city_commercial_pending_role(%s,%s,true)',eid,uuid4())
        trusted()
        site=one("INSERT INTO marketplace.city_commercial_activation_site_reviews(enrollment_id,evidence_manifest_id,verifier_id,site_evidence_sha256,site_name,state,district,village,pincode,verified_at,expires_at) VALUES(%s,%s,%s,%s,'QA delivery base','Madhya Pradesh','Ujjain','QA village','456001',clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",eid,manifest,verifier,digest('site'))
        actor(ops);reject('55000',admission_sql,eid,uuid4(),True)
        trusted()
        vehicle_sql="INSERT INTO marketplace.city_commercial_delivery_transport_reviews(enrollment_id,evidence_manifest_id,verifier_id,transport_mode,safety_training_evidence_sha256,applicable_document_review_sha256,motor_document_evidence_sha256,private_transport_reference,max_load_grams,max_daily_deliveries,max_route_km,verified_at,expires_at) VALUES(%s,%s,%s,'MOTOR_TWO_WHEELER',%s,%s,%s,%s,5000,10,15,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id"
        reject('23514',vehicle_sql,eid,manifest,verifier,digest('safety'),digest('docs'),None,uuid4())
        vehicle=one(vehicle_sql,eid,manifest,verifier,digest('safety'),digest('docs'),digest('motor docs'),uuid4())
        actor(verifier);reject('42501',admission_sql,eid,uuid4(),True)
        actor(uid);reject('42501',admission_sql,eid,uuid4(),True)
        actor(ops)
        # Existing generic 0146 cannot activate DELIVERY into another role.
        reject('23514','SELECT marketplace.activate_city_commercial_business_role(%s,%s,true)',eid,uuid4())
        r_id=uuid4();admission=one(admission_sql,eid,r_id,True)
        assert admission==one(admission_sql,eid,r_id,True) and admission['home_delivery_active'] is False
        reject('22023',admission_sql,eid,uuid4(),True)
        aid=admission['admission_id'];partner=admission['partner_profile_id'];loc=admission['inventory_location_id']
        trusted()
        assert one('SELECT marketplace.lock_city_commercial_delivery_admission_current(%s)',aid) is True
        assert one('SELECT partner_type=\'DELIVERY\' AND capability_status=\'VERIFIED\' FROM marketplace.partner_profiles WHERE id=%s',partner)
        assert one('SELECT count(*) FROM marketplace.seller_profiles WHERE organisation_id=%s',org)==0
        assert one('SELECT count(*) FROM marketplace.city_commercial_actor_activations WHERE organisation_id=%s',org)==0
        assert one('SELECT count(*) FROM marketplace.service_areas WHERE organisation_id=%s',org)==0
        reject('55000',"UPDATE marketplace.partner_profiles SET capability_status='ACTIVE' WHERE id=%s RETURNING id",partner)
        actor(uid);assert one(read)[0]['admission_current'] is True and one(read)[0]['home_delivery_active'] is False
        assert one(list_docs)[0]['role_current'] is True
        docs={}
        for k in ('ROLE_CARD','MEMBERSHIP_CERTIFICATE'):
            key=uuid4();doc=one(issue_doc,eid,doc_templates[k],key)
            assert one(issue_doc,eid,doc_templates[k],key)==doc
            alias=uuid4();assert one(issue_doc,eid,doc_templates[k],alias)==doc
            reject('22023',issue_doc,eid,doc_templates['AGREEMENT_RECEIPT'],alias)
            m=one(read_doc,doc)
            assert m['role']=='DELIVERY' and m['status']=='CURRENT_GRAMSETU_ROLE' and m['organisation_display_name']=='QA delivery partner'
            assert m['official_government_credential'] is False and m['digital_signature'] is False and m['activated_at']
            docs[k]=(doc,key)
        reject('42501',"SELECT * FROM marketplace.city_commercial_membership_documents")
        actor(other);assert one(read_doc,docs['ROLE_CARD'][0]) is None and one(list_docs)==[]
        trusted()
        assert one("SELECT count(*) FROM marketplace.city_commercial_membership_documents WHERE enrollment_id=%s AND delivery_admission_id=%s AND activation_id IS NULL",eid,aid)==2
        assert one("SELECT count(*) FROM marketplace.city_commercial_membership_documents WHERE id=%s AND delivery_admission_id IS NULL AND activation_id IS NULL",agreement)==1
        assert one("SELECT count(*) FROM marketplace.city_commercial_membership_document_requests WHERE owner_user_id=%s",uid)==5
        assert one("SELECT count(*) FROM marketplace.city_commercial_actor_activations WHERE organisation_id=%s",org)==0
        assert one("SELECT count(*) FROM marketplace.service_areas WHERE organisation_id=%s",org)==0
        reject('55000',"UPDATE marketplace.city_commercial_membership_documents SET delivery_admission_id=NULL WHERE id=%s RETURNING id",docs['ROLE_CARD'][0])
        actor(uid)
        reject('42501','SELECT marketplace.city_commercial_delivery_admission_is_current(%s)',aid)
        trusted()
        cover_insert="INSERT INTO marketplace.city_commercial_delivery_coverage_reviews(admission_id,verifier_id,state,district,pincode,daily_capacity,max_route_km,handling_class,coverage_evidence_sha256,private_coverage_reference,verified_at,expires_at) VALUES(%s,%s,'Madhya Pradesh',%s,%s,%s,%s,'AMBIENT',%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id"
        cover=one(cover_insert,aid,verifier,'Ujjain','456001',6,10,digest('coverage'),uuid4())
        wrong=one(cover_insert,aid,verifier,'Indore','452001',1,1,digest('wrong district'),uuid4())
        over=one(cover_insert,aid,verifier,'Ujjain','456002',5,10,digest('over capacity'),uuid4())
        too_far=one(cover_insert,aid,verifier,'Ujjain','456003',1,16,digest('over route'),uuid4())
        expired=one("INSERT INTO marketplace.city_commercial_delivery_coverage_reviews(admission_id,verifier_id,state,district,pincode,daily_capacity,max_route_km,handling_class,coverage_evidence_sha256,private_coverage_reference,verified_at,expires_at) VALUES(%s,%s,'Madhya Pradesh','Ujjain','456004',1,1,'AMBIENT',%s,%s,clock_timestamp()-interval '2 days',clock_timestamp()-interval '1 day') RETURNING id",aid,verifier,digest('expired'),uuid4())
        actor(uid);reject('42501',coverage_sql,cover,uuid4(),True)
        actor(verifier);reject('42501',coverage_sql,cover,uuid4(),True)
        actor(ops)
        reject('55000',coverage_sql,wrong,uuid4(),True);reject('55000',coverage_sql,too_far,uuid4(),True);reject('55000',coverage_sql,expired,uuid4(),True)
        cr=uuid4();coverage=one(coverage_sql,cover,cr,True);assert coverage==one(coverage_sql,cover,cr,True)
        assert coverage['status']=='REVIEWED_PENDING_ROUTE' and coverage['home_delivery_active'] is False
        reject('22023',coverage_sql,cover,uuid4(),True);reject('55000',coverage_sql,over,uuid4(),True)
        area=coverage['service_area_id'];trusted()
        assert one('SELECT marketplace.city_commercial_delivery_coverage_is_reviewed(%s)',area) is True
        assert one("SELECT service_status FROM marketplace.service_areas WHERE id=%s",area)=='PENDING'
        reject('55000',"UPDATE marketplace.service_areas SET service_status='ACTIVE' WHERE id=%s RETURNING id",area)
        assert one('SELECT count(*) FROM marketplace.partner_assignments WHERE partner_profile_id=%s',partner)==0
        actor(uid);assert one(read)[0]['coverage'][0]['status']=='REVIEWED_PENDING_ROUTE'
        actor(other);assert one(read)==[]
        trusted()
        browser_fixture=dict(owner=uid,other=other,enrollment=str(eid))
        if run_browser:raise RuntimeError('browser not part of this SQL-only harness')
        run('UPDATE marketplace.city_commercial_delivery_transport_reviews SET revoked_at=clock_timestamp() WHERE id=%s',vehicle)
        assert one('SELECT marketplace.city_commercial_delivery_admission_is_current(%s)',aid) is False
        assert one('SELECT marketplace.city_commercial_delivery_coverage_is_reviewed(%s)',area) is False
        actor(uid)
        assert one(list_docs)[0]['role_current'] is False
        assert one(read_doc,agreement)['status']=='ACCEPTANCE_RECEIPT'
        for kind,(doc,key) in docs.items():
            assert one(read_doc,doc)['status']=='INACTIVE'
            reject('55000',issue_doc,eid,doc_templates[kind],key)
            reject('55000',issue_doc,eid,doc_templates[kind],uuid4())
        trusted();print('PASS 0207 delivery agreement before admission; current card/certificate exact 0165 binding, owner isolation, immutable/idempotent aliases, revoked proof inactive, no generic activation/service grant')
        if run_browser:raise RuntimeError('browser not part of this SQL-only harness')
        actor(ops);reject('55000',coverage_sql,cover,cr,True)
        trusted()
        print('PASS commercial delivery admission: reviewed policy/intake/private identity/site/transport, independent verifier/Ops, motor proof, exact replay, PIN/aggregate capacity/expiry/revocation, canonical VERIFIED/PENDING, no home assignment or sale')
