"""Exact legacy native COD evidence and daily shift review; not HOME checkout."""
from uuid import uuid4
from review_local_errors import DBError,Jsonb

def exercise_legacy_cod(db):
    def run(s,*a):return db.execute(s,a)
    def one(s,*a):return run(s,*a).fetchone()[0]
    def reset():run('RESET ROLE');run("SELECT set_config('request.jwt.claim.sub','',true)")
    def actor(uid):reset();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));run('SET LOCAL ROLE authenticated')
    def deny(code,s,*a):
        with db.transaction(force_rollback=True):
            try:run(s,*a)
            except DBError as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
            else:raise AssertionError('unexpected COD legacy success')
    assert one('SELECT current_database()')=='gramsetu_stock_test_918273645abc'
    reset()
    with db.transaction(force_rollback=True):
        # Synthetic generic legacy rows only. Do not use native HOME checkout,
        # active route eligibility, or falsely assert real collection/receipt.
        users=[uuid4() for _ in range(5)]
        courier,receiver,buyer,finance,outsider=users
        for u in users:run('INSERT INTO neon_auth."user"(id) VALUES(%s)',u)
        def org(who,name):
            return one("INSERT INTO marketplace.organisations(organisation_type,public_name,organisation_status,created_by) VALUES('LOCAL_PARTNER',%s,'ACTIVE',%s) RETURNING id",name,who)
        delivery_org=org(courier,'Synthetic legacy courier');depot_org=org(receiver,'Synthetic legacy depot')
        member=one("INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'PARTNER_OPERATOR','ACTIVE') RETURNING id",delivery_org,courier)
        run("INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'PARTNER_OPERATOR','ACTIVE')",depot_org,receiver)
        run("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'FINANCE')",finance)
        def partner(org,kind):return one("INSERT INTO marketplace.partner_profiles(organisation_id,partner_type,capability_status) VALUES(%s,%s,'ACTIVE') RETURNING id",org,kind)
        rider=partner(delivery_org,'DELIVERY');depot=partner(depot_org,'COLLECTION')
        customer=one("INSERT INTO marketplace.customer_profiles(user_id) VALUES(%s) RETURNING id",buyer)
        start=one("SELECT clock_timestamp()-interval '1 second'")
        def fixture(name):
            o=one("""INSERT INTO marketplace.orders(order_number,customer_profile_id,seller_organisation_id,delivery_address_snapshot,subtotal,grand_total,order_status,idempotency_key)
                     VALUES(%s,%s,%s,'{}'::jsonb,12,12,'DELIVERED',%s) RETURNING id""",'QA-LEGACY-COD-'+name,customer,depot_org,'QA-COD-'+name)
            p=one("INSERT INTO marketplace.payments(order_id,payment_provider,amount,payment_status,idempotency_key) VALUES(%s,'GRAMSETU_SANDBOX_COD',12,'PENDING',%s) RETURNING id",o,'QA-PAY-'+name)
            def assignment(pr,kind):return one("INSERT INTO marketplace.partner_assignments(partner_profile_id,order_id,assignment_type,assignment_status,completed_at) VALUES(%s,%s,%s,'COMPLETED',clock_timestamp()) RETURNING id",pr,o,kind)
            return o,p,assignment(rider,'DELIVERY'),assignment(depot,'COLLECTION')
        matched,short,missing=map(fixture,['MATCH','SHORT','MISSING'])
        record="SELECT * FROM marketplace.record_sandbox_cod_cash_event(%s::uuid,%s::text,%s::text,%s::uuid,%s::uuid,%s::bigint,%s::text,%s::text)"
        def collect(f,k,amount):return (f[1],'GRAMSETU_SANDBOX_COD:'+k,'COLLECTED',f[2],None,amount,'INR','a'*64)
        def deposit(f,k,amount):return (f[1],'GRAMSETU_SANDBOX_COD:'+k,'HANDED_OVER',f[2],f[3],amount,'INR','b'*64)
        actor(courier);deny('42501',record,*collect(matched,'untrusted',1200));reset()
        actor(receiver);deny('42501',record,*deposit(matched,'untrusted',1200));reset()
        deny('55000',record,*deposit(matched,'before-collect',1200))
        m=collect(matched,'matched-collect',1200);assert run(record,*m).fetchone()==run(record,*m).fetchone()
        deny('22023',record,*collect(matched,'matched-collect',1199));deny('22023',record,*collect(matched,'second-collect',1200))
        d=deposit(matched,'matched-deposit',1200);assert run(record,*d).fetchone()==run(record,*d).fetchone();deny('22023',record,*deposit(matched,'second-deposit',1200))
        run(record,*collect(short,'short-collect',1200));run(record,*deposit(short,'short-deposit',1100))
        run(record,*collect(missing,'missing-collect',1200))
        view="SELECT result,collection_difference_minor,handover_difference_minor FROM marketplace.sandbox_cod_cash_review WHERE payment_id=%s"
        assert run(view,matched[1]).fetchone()==('MATCHED',0,0)
        assert run(view,short[1]).fetchone()==('HANDOVER_DISCREPANCY',0,-100)
        assert run(view,missing[1]).fetchone()==('HANDOVER_MISSING',0,None)
        assert one("SELECT count(*) FROM marketplace.sandbox_cod_cash_events")==5
        assert one("SELECT count(*) FROM marketplace.sandbox_cod_cash_postings")==10
        assert one("""SELECT count(*) FROM(SELECT event_reference FROM marketplace.sandbox_cod_cash_postings GROUP BY 1 HAVING count(*)<>2 OR sum(CASE side WHEN 'DEBIT' THEN amount_minor ELSE -amount_minor END)<>0)x""")==0
        deny('55000',"DELETE FROM marketplace.sandbox_cod_cash_events")
        assert one("SELECT count(*) FROM marketplace.payments WHERE payment_provider='GRAMSETU_SANDBOX_COD' AND payment_status='PENDING'")==3
        assert one("SELECT to_regclass('marketplace.city_commercial_home_checkout_orders')") is None
        assert one("SELECT to_regclass('marketplace.city_commercial_center_cash_liability_receipts')") is None
        end=one('SELECT clock_timestamp()')
        # All three collection receipts, no deposit facts in legacy 0092 preview.
        preview="SELECT marketplace.preview_sandbox_cod_shift(%s,%s,%s)"
        close="SELECT marketplace.close_sandbox_cod_shift(%s,%s,%s,%s,%s,%s,%s)"
        read="SELECT marketplace.read_sandbox_cod_shift(%s)"
        actor(outsider);deny('42501',preview,rider,start,end);actor(finance);deny('42501',preview,rider,start,end)
        actor(courier);p=one(preview,rider,start,end)
        assert p=={'expected_minor':3600,'recorded_minor':3600,'receipt_count':3,'discrepant_receipts':0}
        shift=uuid4();deny('22023',close,shift,rider,start,end,Jsonb(p),2300,None)
        assert one(close,shift,rider,start,end,Jsonb(p),2300,'Synthetic shortage and missing deposit')==shift
        assert one(close,shift,rider,start,end,Jsonb(p),2300,'Synthetic shortage and missing deposit')==shift
        deny('22023',close,shift,rider,start,end,Jsonb(p),2400,'Synthetic changed count')
        deny('55000',close,uuid4(),rider,start,end,Jsonb(p),2300,'Synthetic overlap')
        saved=one(read,shift);assert saved['review_required'] is True and saved['difference_minor']==-1300
        actor(finance);assert one(read,shift)==saved;deny('42501',close,shift,rider,start,end,Jsonb(p),2300,'Synthetic shortage and missing deposit')
        actor(receiver);assert one(read,shift) is None
        reset();run("UPDATE marketplace.organisation_members SET membership_status='SUSPENDED' WHERE id=%s",member)
        actor(courier);deny('42501',preview,rider,start,end);deny('42501',close,shift,rider,start,end,Jsonb(p),2300,'Synthetic shortage and missing deposit');assert one(read,shift) is None
        actor(finance);assert one(read,shift)==saved;reset()
        # Independent counterexample: legacy shift preview only sums collections.
        # A counted amount can match collections despite missing/short deposit,
        # so old 0092 is NOT a release/reconciliation gate for HOME COD.
        assert p['recorded_minor']==p['expected_minor'] and p['discrepant_receipts']==0
        assert one("SELECT count(*) FROM marketplace.sandbox_cod_cash_review WHERE result<>'MATCHED'")==2
        assert one("SELECT count(*) FROM marketplace.sandbox_capture_journal")==0
        assert one("SELECT to_regclass('marketplace.city_commercial_settlement_postings')") is None
        print('PASS legacy native COD scoped assignment custody evidence 5 events / 10 balanced postings; duplicate/replay/shortage/missing/role/revocation tests; Finance independent read; shift variance remains OPEN REVIEW; no capture/settlement')
        print('OPEN legacy 0092 collection-only preview cannot prove depot/bank reconciliation; 0018 trusts completed generic assignment and privileged importer, no current HOME authorization or customer receipt')
    reset();assert one('SELECT count(*) FROM marketplace.sandbox_cod_cash_events')==0
    assert one('SELECT count(*) FROM marketplace.sandbox_cod_shift_closes')==0
    assert one('SELECT count(*) FROM marketplace.orders')==0
    print('PASS legacy COD fixture rollback zero events, closes, orders')

if __name__=='__main__':
    from review_bridge import DB
    db=DB()
    try:exercise_legacy_cod(db)
    finally:db.close()
