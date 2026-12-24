"""Disposable exact receipt-template coverage; no live records/activation."""
from uuid import uuid4
from hashlib import sha256
from review_local_errors import DBError

def exercise_city_commercial_live_receipt_readback(db,f,scope,disclosure):
    def one(s,*a): return db.execute(s,a).fetchone()[0]
    def deny(s,*a):
        with db.transaction(force_rollback=True):
            try: one(s,*a)
            except DBError as e: assert e.sqlstate=='42501',e.sqlstate
            else: raise AssertionError('private receipt template readback exposed')
    db.execute('RESET ROLE')
    # Inspect the actual installed canonical definitions, not simulation or
    # rewriting disposable database mode. New admission and START require the
    # exact live template; VERIFY is independent, and the old-order quota fix stays.
    funcs={name:one("SELECT pg_get_functiondef(%s::regprocedure)",sig) for name,sig in {
        'admission':'marketplace.city_commercial_live_launch_scope_current(uuid,boolean,integer,bigint)',
        'payment':'marketplace.city_commercial_order_payment_eligible(uuid)',
        'account':'marketplace.commercial_gateway_authorize(text,text,text)',
        'claim':'marketplace.commercial_gateway_claim_intent(uuid,uuid,text,text)'}.items()}
    assert "IF p_new THEN" in funcs['admission'] and "read_city_commercial_launch_receipt_template(p_scope,'live') IS NULL" in funcs['admission']
    assert "read_city_commercial_launch_receipt_template(c.offer_scope_id,'live') IS NULL" in funcs['payment']
    assert "IF p_mode='live' AND p_operation='START' THEN v_launch" in funcs['account'] and "read_city_commercial_launch_receipt_template(b.offer_scope_id,'live') IS NOT NULL" in funcs['account']
    assert "city_commercial_live_launch_scope_current(b.offer_scope_id,false,NULL,NULL)" in funcs['account']
    assert funcs['claim'].index("commercial_receipt_template_not_current")<funcs['claim'].index("SELECT * INTO i FROM marketplace.commercial_payment_intents")
    read='SELECT marketplace.read_city_commercial_launch_receipt_template(%s,%s)'
    assert one(read,scope,'test') is None
    assert one(read,scope,'live') is None
    finance=uuid4()
    db.execute('INSERT INTO neon_auth."user"(id) VALUES(%s)',(finance,))
    db.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'FINANCE')",(finance,))
    digest=lambda s:sha256(('0199 QA '+s).encode()).hexdigest()
    tid=one("""INSERT INTO marketplace.city_commercial_receipt_templates(offer_scope_id,issuer_org_id,disclosure_id,mode,version,template_sha256,fiscal_policy_review_sha256,private_review_reference,verifier_id,finance_id,ops_id,reviewed_at,expires_at)
    VALUES(%s,%s,%s,'test',1,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 hour') RETURNING id""",scope,f['seller_org'],disclosure,digest('template'),digest('policy'),uuid4(),f['verifier'],finance,f['ops'])
    t=one(read,scope,'test')
    assert t['template_id']==str(tid) and t['offer_scope_id']==str(scope) and t['issuer_org_id']==str(f['seller_org']) and t['disclosure_id']==str(disclosure)
    assert t['template_sha256']==digest('template') and t['fiscal_policy_review_sha256']==digest('policy') and t['finance_id']==str(finance)
    assert t['reviewed_at'] and t['expires_at'] and t['verifier_id']==str(f['verifier']) and t['ops_id']==str(f['ops'])
    with db.transaction(force_rollback=True):
        db.execute("INSERT INTO marketplace.city_commercial_receipt_template_revocations(template_id,reason_sha256) VALUES(%s,%s)",(tid,digest('revoked')))
        assert one(read,scope,'test') is None
    with db.transaction(force_rollback=True):
        db.execute("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='FINANCE'",(finance,))
        assert one(read,scope,'test') is None
    db.execute('SET LOCAL ROLE authenticated')
    deny(read,scope,'test')
    deny('SELECT gramsetu_live_launch_runtime.read_release(%s)',uuid4())
    db.execute('RESET ROLE')
    db.execute('SET LOCAL ROLE gramsetu_live_launch_evidence_runtime')
    e=one('SELECT gramsetu_live_launch_runtime.read_release(%s)',uuid4())
    assert e['current'] is False and e['receipt_templates']==[]
    db.execute('RESET ROLE')
    print('PASS 0199 exact reviewed test receipt template, wrong mode/missing/revoked/role loss deny, browser denies protected readback, no live launch')
