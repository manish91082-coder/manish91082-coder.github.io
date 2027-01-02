"""Delivery signed fixture browser adapter; actual canonical RPC only."""
from pathlib import Path
from uuid import UUID,uuid4
import subprocess,json
from review_local_errors import DBError
from hashlib import sha256
def exercise(actors,lanes,policy,terms_text,privacy_text,docs,template_text,form,consent,rpc,db,val,admin,digest):
    applicant,outsider,verifier,ops=[actors[x] for x in ('APPLICANT','OUTSIDER','VERIFIER','OPS')]
    APP,VER,OPS=[lanes[x] for x in ('APP','VERIFIER','OPS')]
    h=lambda x:sha256(x.encode()).hexdigest()
    terms,privacy=h(terms_text),h(privacy_text)
    artifacts={terms:terms_text,privacy:privacy_text,**{h(v):v for v in template_text.values()}}
    cfg={'sourceSha':'9a8b83769c7b2040bcc2af29f41da68c66013416','actors':{k:str(v) for k,v in actors.items()},'enrollmentArtifacts':{str(policy):{'role':'DELIVERY','termsVersion':'QA-DELIVERY-1','privacyVersion':'GRAMSETU-REGISTRATION-PRIVACY-1.0','termsSha':terms,'privacySha':privacy}},'documentArtifacts':{str(docs[k]):{'templateVersion':'QA-DELIVERY-DOC-1','sha256':h(v)} for k,v in template_text.items()}}
    p=subprocess.Popen(['node',str(Path(__file__).with_name('browser.cjs'))],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
    def send(x):p.stdin.write(json.dumps(x,default=str)+'\n');p.stdin.flush()
    send(cfg);eid=None;proof=None;manifest=None;ass=None;admission=None;docids={};counts={};actions=[]
    try:
        while True:
            line=p.stdout.readline();assert line,'delivery browser/native fixture ended';req=json.loads(line);op=req['op'];a=req.get('args',{})
            if op=='done':result=a;break
            if op=='artifact':
                uid=UUID(a['actor']);sha=a['sha'];assert uid in actors.values()
                allowed=uid==applicant and sha in artifacts
                send({'op':op,'status':200 if allowed else 403,'value':artifacts.get(sha) if allowed else None});continue
            if op=='fixture':
                action=a['action'];assert action not in actions;actions.append(action);admin()
                if action=='PREPARE_REVIEW':
                    assert eid and 'AGREEMENT_RECEIPT' in docids
                    manifest=val("INSERT INTO marketplace.city_commercial_evidence_manifests(enrollment_id,manifest_sha256,private_storage_reference,expires_at) VALUES(%s,%s,%s,clock_timestamp()+interval '1 day') RETURNING id",eid,digest('manifest'),uuid4())
                    proof=val("INSERT INTO marketplace.city_commercial_identity_proofs(enrollment_id,verified_user_id,identity_manifest_sha256,private_identity_reference,verified_at,expires_at) VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",eid,applicant,digest('identity'),uuid4())
                    ass=val("INSERT INTO marketplace.city_commercial_enrollment_review_assignments(enrollment_id,evidence_manifest_id,reviewer_id,operations_id,private_review_evidence_sha256,expires_at) VALUES(%s,%s,%s,%s,%s,clock_timestamp()+interval '1 day') RETURNING id",eid,manifest,verifier,ops,digest('review'))
                elif action=='PREPARE_TRANSPORT':
                    assert ass
                    val("INSERT INTO marketplace.city_commercial_activation_site_reviews(enrollment_id,evidence_manifest_id,verifier_id,site_evidence_sha256,site_name,state,district,village,pincode,verified_at,expires_at) VALUES(%s,%s,%s,%s,'QA delivery base','Madhya Pradesh','Ujjain','QA village','456001',clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",eid,manifest,verifier,digest('site'))
                    ap=dict(p_assignment=ass,p_request_id=uuid4(),p_confirmed=True)
                    rpc(ops,OPS,'approve_my_city_commercial_delivery_assignment',ap,role='DELIVERY',error=('55000',))
                    rpc(verifier,VER,'approve_my_city_commercial_delivery_assignment',ap,role='DELIVERY',error=('42501',))
                    rpc(ops,OPS,'approve_my_city_commercial_delivery_assignment',{**ap,'p_assignment':uuid4()},role='DELIVERY',error=('42501',))
                    rpc(ops,OPS,'approve_my_city_commercial_delivery_assignment',ap,role='DELIVERY',expire=True,error=('42501',))
                    val("INSERT INTO marketplace.city_commercial_delivery_transport_reviews(enrollment_id,evidence_manifest_id,verifier_id,transport_mode,safety_training_evidence_sha256,applicable_document_review_sha256,motor_document_evidence_sha256,private_transport_reference,max_load_grams,max_daily_deliveries,max_route_km,verified_at,expires_at) VALUES(%s,%s,%s,'MOTOR_TWO_WHEELER',%s,%s,%s,%s,5000,10,15,clock_timestamp(),clock_timestamp()+interval '1 day') RETURNING id",eid,manifest,verifier,digest('safety'),digest('docs'),digest('motor docs'),uuid4())
                elif action=='REVOKE':
                    assert admission and len(docids)==3
                    db.execute("UPDATE marketplace.city_commercial_identity_proofs SET revoked_at=clock_timestamp() WHERE id=%s",(proof,))
                    assert rpc(applicant,APP,'read_my_city_commercial_delivery_status',{},role='DELIVERY')[0]['admission_current'] is False
                else:raise AssertionError('unknown fixture stage')
                send({'op':op,'status':200,'value':True});continue
            assert op=='rpc';uid=UUID(a['actor']);method=a['method'];args=a['payload'];assert uid in actors.values()
            methods={'read_city_commercial_enrollment_policy','read_my_city_commercial_enrollments','read_my_city_commercial_delivery_status','submit_city_commercial_delivery_enrollment','list_my_city_commercial_membership_documents','read_my_city_commercial_membership_document','issue_my_city_commercial_membership_document','list_my_city_commercial_enrollment_review_work','act_my_city_commercial_enrollment_review','approve_my_city_commercial_delivery_assignment'}
            assert method in methods;counts[method]=counts.get(method,0)+1
            lane=VER if uid==verifier else OPS if uid==ops else APP;kwargs={}
            if method=='read_city_commercial_enrollment_policy':assert args=={'p_role':'DELIVERY'};kwargs={'role':'DELIVERY','policy':policy}
            elif method=='read_my_city_commercial_delivery_status':assert args=={};kwargs={'role':'DELIVERY'}
            elif method=='submit_city_commercial_delivery_enrollment':
                assert uid==applicant and eid is None
                expected={'p_policy_id':str(policy),'p_terms_sha256':terms,'p_privacy_sha256':privacy,'p_payload':form,'p_consent':consent,'p_request_id':args['p_request_id'],'p_confirmed':True}
                assert args==expected,(set(args),args['p_payload'].keys());kwargs={'role':'DELIVERY','policy':policy}
            elif method=='issue_my_city_commercial_membership_document':
                assert uid==applicant and eid and args['p_enrollment_id']==str(eid)
                k=next(k for k,v in docs.items() if str(v)==args['p_document_policy_id']);kwargs={'role':'DELIVERY','policy':policy,'aux':docs[k]}
            elif method=='approve_my_city_commercial_delivery_assignment':
                assert uid==ops and ass and args['p_assignment']==str(ass);kwargs={'role':'DELIVERY'}
            try:
                value=rpc(uid,lane,method,args,**kwargs)
                if method=='submit_city_commercial_delivery_enrollment':eid=UUID(str(value));assert rpc(applicant,APP,method,args,**kwargs)==eid;print('PASS browser-origin actual delivery applicant and exact replay')
                if method=='issue_my_city_commercial_membership_document':docids[k]=UUID(str(value));print('PASS actual signed document issue '+k)
                if method=='act_my_city_commercial_enrollment_review':print('PASS actual signed staff '+args['p_action'])
                if method=='approve_my_city_commercial_delivery_assignment':admission=value;assert value['home_delivery_active'] is False;assert rpc(uid,lane,method,args,**kwargs)==value
                if method=='read_my_city_commercial_membership_document' and value is not None:assert value['official_government_credential'] is False and value['digital_signature'] is False
                send({'op':op,'status':200,'value':value})
            except DBError as e:
                # Wrong role read intentionally attempted by VERIFIER at end.
                assert uid==verifier and method=='list_my_city_commercial_membership_documents' and e.sqlstate=='42501'
                send({'op':op,'status':403,'value':None})
        assert p.wait(timeout=15)==0
    finally:
        p.stdin.close();p.stdout.close()
        if p.poll() is None:p.kill();p.wait(timeout=10)
    assert actions==['PREPARE_REVIEW','PREPARE_TRANSPORT','REVOKE'] and len(docids)==3 and eid and admission
    for k,doc in docids.items():
        assert rpc(outsider,APP,'read_my_city_commercial_membership_document',{'p_document_id':doc}) is None
        record=rpc(applicant,APP,'read_my_city_commercial_membership_document',{'p_document_id':doc})
        assert record['status']==('ACCEPTANCE_RECEIPT' if k=='AGREEMENT_RECEIPT' else 'INACTIVE')
    assert rpc(outsider,APP,'read_my_city_commercial_delivery_status',{},role='DELIVERY')==[]
    print('PASS actual signed delivery browser '+json.dumps(result)+'; signed RPC counts '+json.dumps(counts))
    return eid,admission,docids
