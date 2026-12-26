"""Exact canonical fixture → actual rich-shell browser TEST only, no host/issuer."""
from pathlib import Path
from sys import path
from hashlib import sha256
from uuid import UUID,uuid4
path.insert(0,str(Path(__file__).resolve().parent.parent))
from review_local_errors import DBError
import json,subprocess,os
from gramsetu_city_commercial_fixture import city_commercial_fixture
from review_bridge import DB

roles=['BUYER','SELLER','PRODUCER','FRANCHISE','DISTRIBUTOR']
kind_labels={'AGREEMENT_RECEIPT':'समझौते की पावती','ROLE_CARD':'भूमिका कार्ड','MEMBERSHIP_CERTIFICATE':'सदस्यता प्रमाणपत्र'}
role_labels=dict(zip(roles,['खरीदार','विक्रेता','उत्पादक','फ्रेंचाइज़','वितरक']))
texts={r:{'terms':f'केवल काल्पनिक परीक्षण: {role_labels[r]} की स्वीकृत शर्तें। वास्तविक माल, भुगतान या व्यापार की मंजूरी नहीं।','privacy':'काल्पनिक निजता सूचना। वास्तविक पहचान या बैंक सूचना जमा नहीं करें।'} for r in roles}
dig=lambda x:sha256(x.encode()).hexdigest()
def need(ok):assert ok,'E03 fixture guard'
def exercise(db):
    v=lambda s,a=():db.execute(s,a).fetchone()[0]
    reset=lambda:db.execute('RESET ROLE')
    def actor(u):
        reset();db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(u),));db.execute('SET LOCAL ROLE authenticated')
    need(v('SELECT current_database()')=='gramsetu_stock_test_918273645abc')
    need(not v('SELECT gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled()'))
    with city_commercial_fixture(db,review_texts=texts) as f:
        reset();enrollmentArtifacts={};documentArtifacts={};artifactTexts={};owners={};policies={};ownerHashes={};docids={}
        for role in roles:
            pre=role.lower();uid=str(f[pre+'_user']);owners[role]=uid;ownerHashes[uid]=set()
            pid,terms_version,privacy_version,terms_sha,privacy_sha=db.execute('SELECT id,terms_version,privacy_version,terms_sha256,privacy_sha256 FROM marketplace.city_commercial_enrollment_policies WHERE id=%s',(f[pre+'_policy'],)).fetchone()
            need(terms_sha==dig(texts[role]['terms']) and privacy_sha==dig(texts[role]['privacy']))
            enrollmentArtifacts[str(pid)]={'role':role,'termsVersion':terms_version,'privacyVersion':privacy_version,'termsSha':terms_sha,'privacySha':privacy_sha}
            artifactTexts[terms_sha]=texts[role]['terms'];artifactTexts[privacy_sha]=texts[role]['privacy'];ownerHashes[uid].update([terms_sha,privacy_sha])
            for kind,label in kind_labels.items():
                t=f'केवल काल्पनिक परीक्षण · ग्रामसेतु {role_labels[role]} {label}। सरकारी प्रमाणपत्र नहीं; व्यापार या भुगतान की मंजूरी नहीं।';h=dig(t)
                policy=v("INSERT INTO marketplace.city_commercial_membership_document_policies(enrollment_policy_id,kind,template_version,template_sha256,business_approval_sha256,enabled,effective_at,expires_at) VALUES(%s,%s,'QA-HI-DOC-1',%s,%s,true,clock_timestamp(),clock_timestamp()+make_interval(secs=>%s)) RETURNING id",(pid,kind,h,dig('independent fixture approval '+role+' '+kind),60 if (role,kind)==('SELLER','ROLE_CARD') else 86400))
                documentArtifacts[str(policy)]={'templateVersion':'QA-HI-DOC-1','sha256':h};artifactTexts[h]=t;ownerHashes[uid].add(h);policies[(role,kind)]=policy
        outsider=str(f['other_user']);owners['OUTSIDER']=outsider;ownerHashes[outsider]=set()
        cfg={'owners':owners,'enrollmentArtifacts':enrollmentArtifacts,'documentArtifacts':documentArtifacts,'texts':artifactTexts}
        p=subprocess.Popen(['node',str(Path(__file__).with_name('browser.cjs'))],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
        def send(data):p.stdin.write(json.dumps(data,default=str)+'\n');p.stdin.flush()
        send(cfg);calls={'issue':0,'read':0,'list':0,'artifact':0};results=[]
        try:
            while True:
                line=p.stdout.readline()
                if not line:raise AssertionError(f'E03 browser exited before done: returncode={p.wait(timeout=10)} completed_roles={len(results)} native_rpc_counts={calls}')
                req=json.loads(line);op=req['op'];a=req.get('args',{})
                if op=='done':break
                if op=='result':results.append(a);continue
                if op=='artifact':
                    uid=a['actor'];h=a['sha'];need(uid in owners.values());calls['artifact']+=1
                    send({'op':op,'status':200 if h in ownerHashes[uid] else 403,'value':artifactTexts.get(h) if h in ownerHashes[uid] else None});continue
                if op=='fixture-mutation':
                    reset();action=a['action'];need(action in ('REVOKE_BUYER','EXPIRE_SELLER_CARD'))
                    if action=='REVOKE_BUYER':db.execute('UPDATE marketplace.city_commercial_identity_proofs SET revoked_at=clock_timestamp() WHERE id=%s',(f['buyer_identity_proof'],))
                    else:
                        # Terms and expiry cannot be edited after issuance; wait for the
                        # originally pinned expiry instead of weakening immutable policy.
                        seconds=v("SELECT greatest(0,extract(epoch from expires_at-clock_timestamp())+0.05) FROM marketplace.city_commercial_membership_document_policies WHERE id=%s",(policies[('SELLER','ROLE_CARD')],))
                        need(0<=seconds<=61);db.execute("SELECT pg_sleep(%s)",(float(seconds),))
                        need(v("SELECT expires_at<=clock_timestamp() FROM marketplace.city_commercial_membership_document_policies WHERE id=%s",(policies[('SELLER','ROLE_CARD')],)) is True)
                    send({'op':op,'status':200,'value':True});continue
                need(op=='rpc');uid=a['actor'];method=a['method'];args=a['payload'];need(uid in owners.values());need(method in ('list_my_city_commercial_membership_documents','read_my_city_commercial_membership_document','issue_my_city_commercial_membership_document'))
                try:
                    with db.transaction():
                        actor(uid)
                        if method.startswith('list_'):
                            need(args=={});calls['list']+=1;value=v('SELECT marketplace.list_my_city_commercial_membership_documents()')
                        elif method.startswith('read_'):
                            need(set(args)=={'p_document_id'});UUID(args['p_document_id']);calls['read']+=1
                            value=v('SELECT marketplace.read_my_city_commercial_membership_document(%s)',(args['p_document_id'],))
                            if value is not None:need(value['official_government_credential'] is False and value['digital_signature'] is False and not any(k in value for k in ('owner_user_id','customer_profile_id','organisation_id','identity_proof_id')))
                        else:
                            need(set(args)=={'p_enrollment_id','p_document_policy_id','p_request_id','p_confirmed'} and args['p_confirmed'] is True);[UUID(args[k]) for k in ('p_enrollment_id','p_document_policy_id','p_request_id')];calls['issue']+=1
                            value=v('SELECT marketplace.issue_my_city_commercial_membership_document(%s,%s,%s,true)',(args['p_enrollment_id'],args['p_document_policy_id'],args['p_request_id']))
                            docids[(uid,args['p_document_policy_id'])]=str(value)
                    send({'op':op,'status':200,'value':value})
                except DBError as e:
                    need(e.sqlstate in ('42501','55000','22023'));send({'op':op,'status':403,'value':None})
                finally:reset()
            need(p.wait(timeout=10)==0)
        finally:
            p.stdin.close();p.stdout.close()
            if p.poll() is None:p.kill();p.wait(timeout=10)
        reset();need(len(docids)==15);need(v('SELECT count(*) FROM marketplace.city_commercial_membership_documents')==15)
        need(v("SELECT count(*) FROM marketplace.audit_events WHERE action='CITY_COMMERCIAL_MEMBERSHIP_DOCUMENT_ISSUED'")==15)
        for role in roles:
            u=owners[role]
            for kind in kind_labels:
                doc=docids[(u,str(policies[(role,kind)]))]
                actor(outsider);need(v('SELECT marketplace.read_my_city_commercial_membership_document(%s)',(doc,)) is None);reset()
                actor(u);row=v('SELECT marketplace.read_my_city_commercial_membership_document(%s)',(doc,));reset()
                exp='INACTIVE' if (role=='BUYER' and kind!='AGREEMENT_RECEIPT') or (role=='SELLER' and kind=='ROLE_CARD') else 'ACCEPTANCE_RECEIPT' if kind=='AGREEMENT_RECEIPT' else 'CURRENT_GRAMSETU_ROLE';need(row['status']==exp)
        need(v('SELECT count(*) FROM marketplace.orders')==0)
        need(not v('SELECT gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled()'))
        print('PASS 15 actual native membership documents, 15 unique audit issues, all outsider direct reads denied; role revocation/template expiry truthful, agreement receipt retained, gates closed')
        print('PASS browser results '+json.dumps(results,ensure_ascii=False)+'; native RPC counts '+json.dumps(calls))
    need(v('SELECT count(*) FROM marketplace.city_commercial_membership_documents')==0)
    need(v('SELECT count(*) FROM marketplace.city_commercial_membership_document_requests')==0)
    print('PASS E03 actual source rollback zero documents/requests')
if __name__=='__main__':
    db=DB()
    try:exercise(db)
    finally:db.close()
