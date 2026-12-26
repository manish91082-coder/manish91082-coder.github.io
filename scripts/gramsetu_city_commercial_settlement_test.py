"""Actual commercial settlement accounting fixture; synthetic statement evidence only."""
from hashlib import sha256
from uuid import uuid4
import psycopg
from psycopg.types.json import Jsonb

def settlement_contract_fixture(db,scope,finance,ops):
    def one(s,*a):return db.execute(s,a).fetchone()[0]
    def run(s,*a):return db.execute(s,a)
    def digest(s):return sha256((s+str(uuid4())).encode()).hexdigest()
    db.execute('RESET ROLE')
    data=one("""SELECT jsonb_build_object('seller',listing.organisation_id,'counter',member.organisation_id,'merchant',ms.merchant_account_id,'unit',s.unit_price_minor,'tax',s.tax_per_unit_minor,'fee',s.pickup_fee_minor,'terms',s.terms_sha256,'model',s.sale_model) FROM marketplace.city_commercial_offer_scopes s JOIN marketplace.seller_listings listing ON listing.id=s.listing_id JOIN marketplace.organisation_members member ON member.id=s.counter_member_id JOIN marketplace.commercial_merchant_seller_scopes ms ON ms.id=s.merchant_scope_id WHERE s.id=%s""",scope)
    service=one("INSERT INTO marketplace.organisations(organisation_type,public_name,legal_name,organisation_status,created_by) VALUES('SELLER','Synthetic GS fee owner','Synthetic GS legal entity','ACTIVE',%s) RETURNING id",finance)
    run("UPDATE marketplace.organisations SET legal_name=COALESCE(legal_name,public_name||' QA legal') WHERE id IN(%s,%s)",data['seller'],data['counter'])
    bank=digest('bank-account-binding')
    contract=one("""INSERT INTO marketplace.city_commercial_settlement_contracts(offer_scope_id,terms_sha256,sale_model,merchant_account_id,merchant_receiving_org_id,bank_account_binding_sha256,seller_org_id,commission_org_id,merchant_service_org_id,tax_liability_org_id,counter_org_id,seller_per_unit_minor,commission_per_unit_minor,merchant_per_unit_minor,tax_per_unit_minor,counter_fee_minor,merchant_pickup_fee_minor,provider_fee_bearer,agreement_sha256,finance_reviewer_id,ops_approver_id,approved_at,valid_until)
    VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,300,200,%s,%s,0,'MERCHANT',%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '20 hours') RETURNING id""",
    scope,data['terms'],data['model'],data['merchant'],service,bank,data['seller'],service,service,data['seller'],data['counter'],data['unit']-500,data['tax'],data['fee'],digest('settlement terms'),finance,ops)
    assert one('SELECT marketplace.city_commercial_settlement_contract_current_for_sale(%s,clock_timestamp())',scope) is True
    assert one("SELECT marketplace.city_commercial_settlement_contract_current_for_sale(%s,clock_timestamp()-interval '1 day')",scope) is False
    assert one('SELECT marketplace.city_commercial_settlement_contract_current_for_sale(%s,clock_timestamp())',uuid4()) is False
    return dict(contract=contract,merchant=data['merchant'],service=service,bank=bank,seller=data['seller'],counter=data['counter'],model=data['model'],unit=data['unit'],pickup=data['fee'],finance=finance,ops=ops)

def exercise_city_commercial_settlement(db,order,pay,buyer,contract,after_refund=False):
    def one(s,*a):return db.execute(s,a).fetchone()[0]
    def run(s,*a):return db.execute(s,a)
    def actor(u):
        run('RESET ROLE');run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(u));run('SET LOCAL ROLE authenticated')
    def trusted():run('RESET ROLE')
    def deny(s,*a):
        with db.transaction(force_rollback=True):
            try:one(s,*a)
            except psycopg.Error:return
            raise AssertionError('unexpected settlement accepted: '+s)
    def digest(s):return sha256((s+str(uuid4())).encode()).hexdigest()
    if one("SELECT to_regprocedure('marketplace.prepare_my_city_commercial_settlement_packet(uuid,text,boolean)') IS NOT NULL"):
        return exercise_city_commercial_settlement_packet(db,order,pay,buyer,contract,after_refund)
    fin,ops=contract['finance'],contract['ops'];fee=0 if after_refund else 100;tax=0 if after_refund else 18
    net=contract['pickup'] if after_refund else 3000-fee-tax
    lines=Jsonb([{'orderId':str(order),'providerPaymentId':pay,'providerFeeMinor':fee,'providerFeeTaxMinor':tax}])
    closed=one("SELECT clock_timestamp()");credited=one("SELECT clock_timestamp()")
    # PGlite adapter timestamps may be ISO strings and native datetimes. Preserve exact value.
    utr=digest('UTR')
    args=(uuid4(),contract['merchant'],'setl_QA'+uuid4().hex,contract['bank'],digest('provider statement'),digest('bank statement'),digest('bank line'),utr,utr,net,net,closed,credited,lines,digest('finance review'),True)
    prep='SELECT marketplace.prepare_city_commercial_settlement(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)'
    confirm='SELECT marketplace.confirm_city_commercial_settlement(%s,%s,true)'
    actor(buyer);deny(prep,*args)
    actor(fin)
    bad=list(args);bad[8]=digest('mismatched UTR');deny(prep,*bad)
    bad=list(args);bad[9]=net-1;bad[10]=net-1;deny(prep,*bad)
    bad=list(args);bad[13]=Jsonb([{'orderId':str(order),'providerPaymentId':'pay_WRONG','providerFeeMinor':fee,'providerFeeTaxMinor':tax}]);deny(prep,*bad)
    trusted()
    with db.transaction(force_rollback=True):
        run("INSERT INTO marketplace.support_tickets(created_by,order_id,subject,description) VALUES(%s,%s,'QA unresolved','QA hold')",buyer,order)
        actor(fin);deny(prep,*args);trusted()
    if not after_refund and one('SELECT count(*) FROM marketplace.city_commercial_return_policies p JOIN marketplace.city_commercial_checkout_orders c ON c.offer_scope_id=p.offer_scope_id WHERE c.order_id=%s',order):
        with db.transaction(force_rollback=True):
            actor(buyer);one('SELECT marketplace.request_my_city_commercial_return(%s,%s,1,%s,NULL,true)',order,uuid4(),'WRONG_ITEM')
            actor(fin);deny(prep,*args);trusted()
    actor(fin);batch=one(prep,*args);assert one(prep,*args)==batch
    assert one('SELECT marketplace.read_city_commercial_settlement_batch(%s)',batch)['status']=='AWAITING_OPS_CONFIRMATION'
    actor(buyer);deny('SELECT marketplace.read_city_commercial_settlement_batch(%s)',batch)
    trusted();assert one("SELECT count(*) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s",batch)==0
    with db.transaction(force_rollback=True):
        run("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'OPERATIONS_ADMIN')",fin)
        actor(fin);deny(confirm,batch,digest('self'));trusted()
    with db.transaction(force_rollback=True):
        run("INSERT INTO marketplace.support_tickets(created_by,order_id,subject,description) VALUES(%s,%s,'QA newly opened','QA hold')",buyer,order)
        actor(ops);deny(confirm,batch,digest('stale'));trusted()
    actor(ops);review=digest('independent statement match');assert one(confirm,batch,review)==batch;assert one(confirm,batch,review)==batch;deny(confirm,batch,digest('changed'))
    view=one('SELECT marketplace.read_city_commercial_settlement_batch(%s)',batch)
    assert view['status']=='REVIEWED_STATEMENT_MATCH' and view['payoutStatus']=='NOT_PAID_BY_THIS_SYSTEM'
    trusted()
    assert one("SELECT count(*) FROM marketplace.city_commercial_settlement_confirmations WHERE batch_id=%s",batch)==1
    assert one("SELECT bank_credit_minor FROM marketplace.city_commercial_settlement_batches WHERE id=%s",batch)==net
    assert one("SELECT sum(CASE WHEN side='DEBIT' THEN amount_minor ELSE -amount_minor END) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s",batch)==0
    assert one("SELECT sum(amount_minor) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s AND account='MERCHANT_BANK_REVIEWED_CLEARING'",batch)==net
    assert one("SELECT seller_payable_minor FROM marketplace.city_commercial_settlement_allocations WHERE order_id=%s",order)==(0 if after_refund else contract['unit']-500)
    assert one("SELECT COALESCE(sum(amount_minor),0) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s AND account='SELLER_PAYABLE' AND org_id=%s",batch,contract['seller'])==(0 if after_refund else contract['unit']-500)
    assert one("SELECT count(*) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s AND account='SELLER_PAYABLE' AND org_id<>%s",batch,contract['seller'])==0
    assert one("SELECT count(*) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s AND account='COUNTER_PAYABLE' AND org_id=%s",batch,contract['counter'])==int(contract['pickup']>0)
    assert one("SELECT marketplace.city_commercial_settlement_allocation_current(%s)",order) is True
    # A later safety/support incident invalidates current liability for any
    # future payout; historical reviewed postings remain immutable.
    with db.transaction(force_rollback=True):
        run("INSERT INTO marketplace.support_tickets(created_by,order_id,subject,description) VALUES(%s,%s,'QA post-reconciliation','QA hold')",buyer,order)
        assert one("SELECT marketplace.city_commercial_settlement_allocation_current(%s)",order) is False
        assert one("SELECT count(*) FROM marketplace.city_commercial_settlement_confirmations WHERE batch_id=%s",batch)==1
    actor(fin);args2=list(args);args2[0]=uuid4();args2[2]='setl_QA'+uuid4().hex;args2[6]=digest('other bank line');args2[7]=args2[8]=digest('other UTR');deny(prep,*args2)
    trusted()
    print('PASS commercial settlement '+contract['model']+(' exact confirmed partial refund' if after_refund else ' delivered')+': reviewed bank amount/UTR, duplicate/self/uncertain denied, balanced liabilities, correct seller beneficiary, no payout')

def settle_fixture_paid_delivery(db,fixture):
    """Actual canonical payment and paid pickup for already accepted order."""
    order,buyer,seller,counter,member,counter_member,approval,account,secret=(fixture[k] for k in ('order','buyer','seller','counter','member','counter_member','approval','account','secret'))
    def one(s,*a):return db.execute(s,a).fetchone()[0]
    def run(s,*a):return db.execute(s,a)
    def actor(u):
        run('RESET ROLE');run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(u));run('SET LOCAL ROLE authenticated')
    def digest(s):return sha256((s+str(uuid4())).encode()).hexdigest()
    run('RESET ROLE')
    b=one('SELECT marketplace.commercial_gateway_claim_intent(%s,%s,%s,%s)',buyer,order,account,'test')
    pid,cl=b['paymentId'],b['claimId'];pr='order_QA'+uuid4().hex[:12];pay='pay_QA'+uuid4().hex[:12]
    one('SELECT marketplace.commercial_gateway_complete_intent(%s,%s,%s,%s,%s,%s,%s)',pid,cl,account,'test',pr,'created','gs_'+sha256(str(pid).encode()).hexdigest()[:36])
    e={'providerPaymentId':pay,'providerOrderId':pr,'amountMinor':3000,'currency':'INR','providerState':'captured','captured':True,'amountRefundedMinor':0,'captureCandidate':False}
    assert one('SELECT marketplace.commercial_gateway_record_evidence(%s,%s,%s,%s,%s,%s,%s,%s)',account,'test','PAYMENT_FETCH','evt_'+uuid4().hex,digest('capture'),pid,order,Jsonb(e))['result']=='COMMITTED'
    for m,op in ((member,'PACK'),(counter_member,'HANDOVER')):
        run('INSERT INTO marketplace.city_commercial_pickup_staff_authorizations(pickup_approval_id,organisation_member_id,operation,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval \'1 day\')',approval,m,op,digest(op))
    actor(seller);one('SELECT marketplace.pack_city_commercial_pickup(%s,%s,%s,true)',order,uuid4(),digest('pack'))
    actor(counter);one('SELECT marketplace.handover_city_commercial_pickup(%s,%s,%s,true)',order,uuid4(),secret)
    run('RESET ROLE')
    assert one('SELECT order_status FROM marketplace.orders WHERE id=%s',order)=='DELIVERED'
    return pay

def exercise_city_commercial_settlement_packet(db,order,pay,buyer,contract,after_refund=False,*,schedule_only=False):
    """Actual 0170 reviewed evidence fixtures; no ordinary-client packet write."""
    def one(s,*a): return db.execute(s,a).fetchone()[0]
    def run(s,*a): return db.execute(s,a)
    def trusted(): run('RESET ROLE')
    def actor(u):
        trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(u));run('SET LOCAL ROLE authenticated')
    def digest(s):return sha256((s+str(uuid4())).encode()).hexdigest()
    def deny(s,*a):
        with db.transaction(force_rollback=True):
            try: one(s,*a)
            except psycopg.Error:return
            raise AssertionError('unexpected settlement packet accepted: '+s)
    fin,ops=contract['finance'],contract['ops'];fee=0 if after_refund else 100;tax=0 if after_refund else 18
    net=contract['pickup'] if after_refund else 3000-fee-tax
    prep='SELECT marketplace.prepare_my_city_commercial_settlement_packet(%s,%s,true)'
    conf='SELECT marketplace.confirm_my_city_commercial_settlement_packet(%s,%s,true)'
    listing="SELECT marketplace.list_my_city_commercial_settlement_packets('test',30)"
    def packet(provider=pay,amount=net,expired=False):
        trusted()
        utr=digest('UTR')
        return one("""INSERT INTO marketplace.city_commercial_settlement_review_packets(merchant_account_id,provider_settlement_ref,bank_account_sha,provider_report_sha,bank_statement_sha,bank_line_sha,provider_utr_sha,bank_utr_sha,net_minor,bank_credit_minor,period_closed_at,bank_credit_at,lines,finance_actor,ops_actor,private_evidence_reference,evidence_sha,reviewed_at,valid_until)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 hour') RETURNING id""",
            contract['merchant'],'setl_QA'+uuid4().hex,contract['bank'],digest('provider statement'),digest('bank statement'),digest('bank line'),utr,utr,amount,amount,Jsonb([{'orderId':str(order),'providerPaymentId':provider,'providerFeeMinor':fee,'providerFeeTaxMinor':tax}]),fin,ops,uuid4(),digest('finance source review'))
    # Actual capture precedes settlement cutoff; synthetic fixture uses clocks
    # at present, not an artificial historical start. Use exact current timestamp.
    # Packet material must be private; browser cannot write, even with FINANCE.
    p=packet()
    if schedule_only:
        from gramsetu_city_test_seller_payout_schedule import exercise_city_test_seller_payout_schedule
        exercise_city_test_seller_payout_schedule(db,order,buyer,contract,p)
        return
    from gramsetu_city_commercial_settlement_browser_test import ENABLED,run_phase
    browser_enabled=ENABLED and not after_refund and contract['model']=='INDEPENDENT_SELLER_ONLINE' and net==2882
    batch=None;last_browser_snapshot=None
    def snapshot():
        return one("""SELECT jsonb_build_object(
          'order',to_jsonb(o),'checkout',to_jsonb(c),'reservation',to_jsonb(h),'lot',to_jsonb(l),'slot',to_jsonb(s),
          'paymentRows',(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.id),'[]'::jsonb) FROM marketplace.payments p WHERE p.order_id=o.id),
          'sourcePacket',(SELECT to_jsonb(r) FROM marketplace.city_commercial_settlement_review_packets r WHERE r.id=%s),
          'binding',(SELECT to_jsonb(b) FROM marketplace.city_commercial_settlement_review_packet_bindings b WHERE b.packet_id=%s),
          'batch',(SELECT to_jsonb(b) FROM marketplace.city_commercial_settlement_batches b JOIN marketplace.city_commercial_settlement_review_packet_bindings q ON q.batch_id=b.id WHERE q.packet_id=%s),
          'opsPacket',(SELECT to_jsonb(r) FROM marketplace.city_commercial_settlement_ops_review_packets r JOIN marketplace.city_commercial_settlement_review_packet_bindings q ON q.batch_id=r.batch_id WHERE q.packet_id=%s),
          'allocation',(SELECT to_jsonb(a) FROM marketplace.city_commercial_settlement_allocations a WHERE a.order_id=o.id),
          'confirmation',(SELECT to_jsonb(a) FROM marketplace.city_commercial_settlement_confirmations a JOIN marketplace.city_commercial_settlement_review_packet_bindings q ON q.batch_id=a.batch_id WHERE q.packet_id=%s),
          'postings',(SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.account,a.side,a.org_id),'[]'::jsonb) FROM marketplace.city_commercial_settlement_postings a WHERE a.order_id=o.id),
          'batchCount',(SELECT count(*) FROM marketplace.city_commercial_settlement_batches),
          'bindingCount',(SELECT count(*) FROM marketplace.city_commercial_settlement_review_packet_bindings),
          'allocationCount',(SELECT count(*) FROM marketplace.city_commercial_settlement_allocations),
          'confirmationCount',(SELECT count(*) FROM marketplace.city_commercial_settlement_confirmations),
          'movements',(SELECT count(*) FROM marketplace.inventory_movements),'payments',(SELECT count(*) FROM marketplace.payments),
          'intents',(SELECT count(*) FROM marketplace.commercial_payment_intents),'captures',(SELECT count(*) FROM marketplace.commercial_capture_journal),
          'refunds',(SELECT count(*) FROM marketplace.refunds),'refundJournal',(SELECT count(*) FROM marketplace.commercial_refund_journal))
          FROM marketplace.orders o JOIN marketplace.city_commercial_checkout_orders c ON c.order_id=o.id
          JOIN marketplace.stock_reservations h ON h.id=c.stock_reservation_id JOIN marketplace.inventory_lots l ON l.id=h.inventory_lot_id
          JOIN marketplace.assisted_pickup_slots s ON s.id=c.pickup_slot_id WHERE o.id=%s""",p,p,p,p,p,order)
    def browser(phase,user):
        nonlocal batch,last_browser_snapshot
        trusted();before=snapshot()
        result=run_phase(db,dict(actor=str(user),order=str(order),packet=str(p),batch=str(batch) if batch else None,phase=phase,net=net))
        if phase=='FINANCE':batch=result
        after=snapshot()
        if phase in ('DENY','READ'):
            assert result is None and before==after
        elif phase=='FINANCE':
            assert before['binding'] is None and before['batch'] is None and before['allocation'] is None and before['confirmation'] is None and before['postings']==[]
            allowed={'binding','batch','allocation','batchCount','bindingCount','allocationCount'}
            assert all(after[k]==before[k] for k in before if k not in allowed)
            assert all(after[k]==before[k]+1 for k in ('batchCount','bindingCount','allocationCount'))
            assert after['binding']['packet_id']==str(p) and after['binding']['batch_id']==str(batch)
            assert after['batch']['id']==str(batch) and after['batch']['finance_actor']==str(user) and after['batch']['request_id']==str(p) and after['batch']['bank_credit_minor']==net and after['batch']['provider_net_minor']==net
            a=after['allocation'];assert a['batch_id']==str(batch) and a['order_id']==str(order) and a['captured_minor']==3000 and a['refunded_minor']==0 and a['provider_fee_minor']==100 and a['provider_fee_tax_minor']==18 and a['payment_id']==after['paymentRows'][0]['id']
        else:
            assert result==batch and before['confirmation'] is None and before['postings']==[] and before['opsPacket'] is not None
            assert all(after[k]==before[k] for k in before if k not in ('confirmation','confirmationCount','postings'))
            assert after['confirmationCount']==before['confirmationCount']+1
            c=after['confirmation'];assert c['batch_id']==str(batch) and c['ops_actor']==str(user) and c['independent_review_sha256']==before['opsPacket']['independent_evidence_sha']
            postings=after['postings'];assert postings and all(x['batch_id']==str(batch) and x['order_id']==str(order) and x['currency']=='INR' and x['side'] in ('DEBIT','CREDIT') for x in postings)
            assert sum(x['amount_minor'] if x['side']=='DEBIT' else -x['amount_minor'] for x in postings)==0
            clearing=[x for x in postings if x['account']=='MERCHANT_BANK_REVIEWED_CLEARING'];assert sum(x['amount_minor'] for x in clearing)==net and all(x['side']=='DEBIT' for x in clearing)
            seller_rows=[x for x in postings if x['account']=='SELLER_PAYABLE'];assert sum(x['amount_minor'] for x in seller_rows)==contract['unit']-500 and all(x['org_id']==str(contract['seller']) and x['side']=='CREDIT' for x in seller_rows)
        last_browser_snapshot=after;actor(user);return result
    def replay_unchanged(user):
        if browser_enabled:
            trusted();assert snapshot()==last_browser_snapshot;actor(user)
    actor(buyer);deny(listing);deny(prep,p,'test');deny(conf,p,'test')
    if browser_enabled:browser('DENY',buyer)
    actor(fin);deny("SELECT id FROM marketplace.city_commercial_settlement_review_packets")
    deny("INSERT INTO marketplace.city_commercial_settlement_review_packets DEFAULT VALUES RETURNING id")
    deny("SELECT marketplace.prepare_city_commercial_settlement(NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,true)")
    assert any(x['packetId']==str(p) and x['state']=='READY_FOR_FINANCE' for x in one(listing)['rows'])
    actor(fin);deny(prep,p,'live');assert one("SELECT marketplace.list_my_city_commercial_settlement_packets('live',30)")['rows']==[]
    actor(ops);deny(prep,p,'test');deny(conf,p,'test')
    trusted()
    with db.transaction(force_rollback=True):
        bad=packet('pay_WRONG');actor(fin);deny(prep,bad,'test');trusted()
    with db.transaction(force_rollback=True):
        bad=packet(amount=net-1);actor(fin);deny(prep,bad,'test');trusted()
    with db.transaction(force_rollback=True):
        run("INSERT INTO marketplace.city_commercial_settlement_review_packet_revocations(packet_id,evidence_sha) VALUES(%s,%s)",p,digest('revoked evidence'))
        actor(fin);deny(prep,p,'test');assert not any(x['packetId']==str(p) for x in one(listing)['rows']);trusted()
    with db.transaction(force_rollback=True):
        run("INSERT INTO marketplace.support_tickets(created_by,order_id,subject,description) VALUES(%s,%s,'QA unresolved','QA hold')",buyer,order)
        actor(fin);deny(prep,p,'test');trusted()
    if not after_refund and one('SELECT count(*) FROM marketplace.city_commercial_return_policies p JOIN marketplace.city_commercial_checkout_orders c ON c.offer_scope_id=p.offer_scope_id WHERE c.order_id=%s',order):
        with db.transaction(force_rollback=True):
            actor(buyer);one('SELECT marketplace.request_my_city_commercial_return(%s,%s,1,%s,NULL,true)',order,uuid4(),'WRONG_ITEM')
            actor(fin);deny(prep,p,'test');trusted()
    if browser_enabled:browser('FINANCE',fin)
    actor(fin);batch=one(prep,p,'test');assert one(prep,p,'test')==batch;replay_unchanged(fin)
    assert any(x['packetId']==str(p) and x['state']=='AWAITING_INDEPENDENT_REVIEW' for x in one(listing)['rows'])
    actor(ops);deny(conf,p,'test')
    trusted();assert one('SELECT count(*) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s',batch)==0
    run("""INSERT INTO marketplace.city_commercial_settlement_ops_review_packets(batch_id,ops_actor,private_evidence_reference,independent_evidence_sha,valid_until)
          VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 hour')""",batch,ops,uuid4(),digest('independent statement source review'))
    with db.transaction(force_rollback=True):
        run("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'OPERATIONS_ADMIN')",fin)
        actor(fin);deny(conf,p,'test');trusted()
    with db.transaction(force_rollback=True):
        run("INSERT INTO marketplace.support_tickets(created_by,order_id,subject,description) VALUES(%s,%s,'QA newly opened','QA hold')",buyer,order)
        actor(ops);deny(conf,p,'test');trusted()
    actor(ops);assert any(x['packetId']==str(p) and x['state']=='READY_FOR_OPS' for x in one(listing)['rows'])
    if browser_enabled:browser('OPS',ops)
    actor(ops);assert one(conf,p,'test')==batch;assert one(conf,p,'test')==batch;replay_unchanged(ops)
    row=next(x for x in one(listing)['rows'] if x['packetId']==str(p))
    assert row['state']=='REVIEWED_STATEMENT_MATCH' and row['payoutStatus']=='NOT_PAID_BY_THIS_SYSTEM'
    assert 'providerReportSha256' not in row['batch']
    actor(buyer);deny(listing);deny(conf,p,'test')
    if browser_enabled:browser('READ',fin)
    trusted()
    assert one("SELECT count(*) FROM marketplace.city_commercial_settlement_confirmations WHERE batch_id=%s",batch)==1
    assert one("SELECT bank_credit_minor FROM marketplace.city_commercial_settlement_batches WHERE id=%s",batch)==net
    assert one("SELECT sum(CASE WHEN side='DEBIT' THEN amount_minor ELSE -amount_minor END) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s",batch)==0
    assert one("SELECT sum(amount_minor) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s AND account='MERCHANT_BANK_REVIEWED_CLEARING'",batch)==net
    assert one("SELECT seller_payable_minor FROM marketplace.city_commercial_settlement_allocations WHERE order_id=%s",order)==(0 if after_refund else contract['unit']-500)
    assert one("SELECT COALESCE(sum(amount_minor),0) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s AND account='SELLER_PAYABLE' AND org_id=%s",batch,contract['seller'])==(0 if after_refund else contract['unit']-500)
    assert one("SELECT count(*) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s AND account='SELLER_PAYABLE' AND org_id<>%s",batch,contract['seller'])==0
    assert one("SELECT count(*) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s AND account='COUNTER_PAYABLE' AND org_id=%s",batch,contract['counter'])==int(contract['pickup']>0)
    assert one("SELECT marketplace.city_commercial_settlement_allocation_current(%s)",order) is True
    with db.transaction(force_rollback=True):
        run("INSERT INTO marketplace.support_tickets(created_by,order_id,subject,description) VALUES(%s,%s,'QA post-reconciliation','QA hold')",buyer,order)
        assert one("SELECT marketplace.city_commercial_settlement_allocation_current(%s)",order) is False
    duplicate=packet();actor(fin);deny(prep,duplicate,'test');trusted()
    if browser_enabled:print('PASS actual native same delivered synthetic pickup order: buyer denial, assigned Finance prepare, independent Ops confirm, fresh Finance read, immutable source commerce and exact balanced posting/replay; no payout/provider')
    print('PASS actual scoped reviewed settlement packets '+contract['model']+(' after refund' if after_refund else '')+'; private evidence required, direct control denied, independent review and balanced account match; no payout')
