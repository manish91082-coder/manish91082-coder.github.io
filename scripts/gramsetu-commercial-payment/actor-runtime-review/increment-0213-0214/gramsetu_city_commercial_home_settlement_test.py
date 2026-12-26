"""Actual delivered-home settlement in shared 0166/0170 ledger. No provider calls."""
from hashlib import sha256
from uuid import uuid4
from review_local_errors import Jsonb
from review_local_errors import DBError

def exercise_city_commercial_home_settlement(db,f):
    def run(s,*a):return db.execute(s,a)
    def one(s,*a):return run(s,*a).fetchone()[0]
    def trusted():run('RESET ROLE')
    def actor(u):trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(u));run('SET LOCAL ROLE authenticated')
    def deny(s,*a):
        with db.transaction(force_rollback=True):
            try:run(s,*a)
            except DBError:return
            raise AssertionError('unexpected home settlement allowed '+s)
    def digest(s):return sha256((s+str(uuid4())).encode()).hexdigest()
    order,buyer,other,contract,pid,pay=(f[k] for k in ('order','buyer','other','contract','payment','provider_payment'))
    trusted()
    ct=one("""SELECT jsonb_build_object('finance',finance_reviewer_id,'ops',ops_approver_id,'merchant',merchant_account_id,'bank',bank_binding_sha256,'seller',seller_org_id,'delivery',delivery_org_id,'merchantReceiving',merchant_receiving_org_id,'sellerUnit',seller_per_unit_minor,'deliveryFee',delivery_partner_fee_minor,'merchantFee',merchant_delivery_fee_minor,'merchantUnit',merchant_per_unit_minor,'commissionUnit',commission_per_unit_minor,'taxUnit',tax_per_unit_minor) FROM marketplace.city_commercial_home_contracts WHERE id=%s""",contract)
    fin,ops=ct['finance'],ct['ops'];fee,tax=100,18;amount=f['amount_minor'];net=amount-fee-tax
    quantity=one('SELECT quantity FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=%s',order)
    calc='SELECT marketplace.city_commercial_settlement_calculation(%s,%s,%s)'
    q=one(calc,order,fee,tax);assert q['homeContractId']==str(contract) and q['contractId'] is None and q['counterPayableMinor']==0 and q['deliveryPayableMinor']==ct['deliveryFee']
    assert q['sellerPayableMinor']==ct['sellerUnit']*quantity
    assert q['merchantServicePayableMinor']==ct['merchantUnit']*quantity+ct['merchantFee']-fee-tax
    assert q['capturedMinor']==amount and q['refundedMinor']==0
    prep='SELECT marketplace.prepare_my_city_commercial_settlement_packet(%s,%s,true)'
    conf='SELECT marketplace.confirm_my_city_commercial_settlement_packet(%s,%s,true)'
    listing="SELECT marketplace.list_my_city_commercial_settlement_packets('test',30)"
    def packet(bank=ct['bank'],provider=pay,amt=net):
        trusted();utr=digest('utr')
        return one("""INSERT INTO marketplace.city_commercial_settlement_review_packets(merchant_account_id,provider_settlement_ref,bank_account_sha,provider_report_sha,bank_statement_sha,bank_line_sha,provider_utr_sha,bank_utr_sha,net_minor,bank_credit_minor,period_closed_at,bank_credit_at,lines,finance_actor,ops_actor,private_evidence_reference,evidence_sha,reviewed_at,valid_until)
        VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 hour') RETURNING id""",
        ct['merchant'],'setl_QA'+uuid4().hex,bank,digest('provider'),digest('bank'),digest('line'),utr,utr,amt,amt,Jsonb([{'orderId':str(order),'providerPaymentId':provider,'providerFeeMinor':fee,'providerFeeTaxMinor':tax}]),fin,ops,uuid4(),digest('review'))
    # A home order cannot fabricate a pickup return or raw refund. Until
    # home return workflow is independently authorized, every case is a hold.
    deny("""INSERT INTO marketplace.returns(order_id,order_line_id,customer_profile_id,return_reason)
       SELECT order_id,order_line_id,customer_profile_id,'QA home review' FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=%s""",order)
    deny("INSERT INTO marketplace.refunds(payment_id,order_id,amount,idempotency_key) VALUES(%s,%s,1,%s)",pid,order,str(uuid4()))
    actor(buyer);deny("SELECT marketplace.request_my_city_commercial_return(%s,%s,1,'WRONG_ITEM',NULL,true)",order,uuid4())
    trusted()
    # An open support case, later safety recall or refund evidence freezes
    # allocation; no automatic payout/refund or review from a hash.
    with db.transaction(force_rollback=True):
        run("INSERT INTO marketplace.support_tickets(created_by,order_id,subject,description) VALUES(%s,%s,'QA wrong item home','QA hold')",buyer,order);deny(calc,order,fee,tax)
    with db.transaction(force_rollback=True):
        run("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s",f['lot']);deny(calc,order,fee,tax)
    p=packet();actor(buyer);deny(prep,p,'test');deny(listing);actor(other);deny(listing)
    actor(fin);deny(prep,p,'live');assert one("SELECT marketplace.list_my_city_commercial_settlement_packets('live',30)")['rows']==[]
    trusted()
    for variant in ('bank','provider','amount'):
        with db.transaction(force_rollback=True):
            bad=packet(bank=digest('wrong bank') if variant=='bank' else ct['bank'],provider='pay_WRONG' if variant=='provider' else pay,amt=net-1 if variant=='amount' else net)
            actor(fin);deny(prep,bad,'test');trusted()
    actor(fin);assert any(x['packetId']==str(p) and x['state']=='READY_FOR_FINANCE' for x in one(listing)['rows'])
    batch=one(prep,p,'test');assert one(prep,p,'test')==batch
    actor(ops);deny(conf,p,'test');trusted()
    assert one("SELECT count(*) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s",batch)==0
    run("""INSERT INTO marketplace.city_commercial_settlement_ops_review_packets(batch_id,ops_actor,private_evidence_reference,independent_evidence_sha,valid_until)
       VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 hour')""",batch,ops,uuid4(),digest('independent review'))
    with db.transaction(force_rollback=True):
        run("INSERT INTO marketplace.support_tickets(created_by,order_id,subject,description) VALUES(%s,%s,'QA home after preparation','QA hold')",buyer,order)
        actor(ops);deny(conf,p,'test');trusted()
    actor(ops);assert one(conf,p,'test')==batch;assert one(conf,p,'test')==batch
    row=next(x for x in one(listing)['rows'] if x['packetId']==str(p));assert row['state']=='REVIEWED_STATEMENT_MATCH' and row['payoutStatus']=='NOT_PAID_BY_THIS_SYSTEM'
    assert row['batch']['lines'][0]['deliveryPayableMinor']==ct['deliveryFee'] and row['batch']['lines'][0]['counterPayableMinor']==0
    trusted()
    assert one("SELECT count(*) FROM marketplace.city_commercial_settlement_allocations WHERE order_id=%s AND home_contract_id=%s AND contract_id IS NULL",order,contract)==1
    assert one("SELECT sum(CASE WHEN side='DEBIT' THEN amount_minor ELSE -amount_minor END) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s",batch)==0
    assert one("SELECT sum(amount_minor) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s AND account='DELIVERY_PARTNER_PAYABLE' AND org_id=%s",batch,ct['delivery'])==ct['deliveryFee']
    assert one("SELECT count(*) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s AND account='COUNTER_PAYABLE'",batch)==0
    assert one("SELECT sum(amount_minor) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s AND account='MERCHANT_BANK_REVIEWED_CLEARING' AND org_id=%s",batch,ct['merchantReceiving'])==net
    assert one("SELECT marketplace.city_commercial_settlement_allocation_current(%s)",order) is True
    duplicate=packet();actor(fin);deny(prep,duplicate,'test');trusted()
    with db.transaction(force_rollback=True):
        run("INSERT INTO marketplace.support_tickets(created_by,order_id,subject,description) VALUES(%s,%s,'QA post-confirmation home','QA hold')",buyer,order)
        assert one("SELECT marketplace.city_commercial_settlement_allocation_current(%s)",order) is False
        assert one("SELECT count(*) FROM marketplace.city_commercial_settlement_confirmations WHERE batch_id=%s",batch)==1
    assert one('SELECT count(*) FROM marketplace.refunds WHERE order_id=%s',order)==0
    print('PASS actual delivered home settlement: canonical capture and 0175 custody, distinct seller/courier liabilities, immutable reviewed private packet, wrong mode-account-actor/return-dispute denial, balanced clearing; no payout/refund')
