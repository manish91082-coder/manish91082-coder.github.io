"""Real-capable center cash contract, explicit test liability/bank review; no live money."""
from hashlib import sha256
from uuid import uuid4
from review_local_errors import DBError

def prepare_city_commercial_cash_release_contract(db,f,receiver_member):
    def run(s,*a):return db.execute(s,a)
    def one(s,*a):return run(s,*a).fetchone()[0]
    def digest(s):return sha256(('SYNTHETIC RELEASE '+s).encode()).hexdigest()
    run('RESET ROLE');o,scope,approval,cm,finance,ops=(f[k] for k in ('order','scope','approval','counter_member','finance','ops'))
    run("UPDATE marketplace.organisations SET legal_name=public_name WHERE legal_name IS NULL OR btrim(legal_name)=''")
    sql="""INSERT INTO marketplace.city_commercial_center_cash_policies(offer_scope_id,pickup_approval_id,mode,terms_sha256,currency,legal_tender,seller_of_record_id,receipt_issuer_id,cash_collecting_org_id,cash_receiving_org_id,cash_liability_org_id,refund_liability_org_id,tax_liability_org_id,commission_org_id,service_org_id,seller_per_unit_minor,commission_per_unit_minor,service_per_unit_minor,tax_per_unit_minor,center_pickup_fee_minor,service_pickup_fee_minor,max_cash_minor,cash_contract_sha256,fiscal_receipt_review_sha256,cash_custody_procedure_sha256,bank_account_binding_sha256,refund_procedure_sha256,private_business_evidence_reference,collector_member_id,receiver_member_id,finance_reviewer_id,ops_approver_id,approved_at,valid_until,enabled)
 SELECT s.id,c.pickup_approval_id,%s,s.terms_sha256,'INR','INR_PHYSICAL_CASH_AT_AUTHORIZED_CENTER',c.seller_organisation_id,c.seller_organisation_id,p.organisation_id,p.organisation_id,p.organisation_id,c.seller_organisation_id,c.seller_organisation_id,c.seller_organisation_id,c.seller_organisation_id,s.unit_price_minor-300,200,100,s.tax_per_unit_minor,s.pickup_fee_minor-100,100,10000,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 hour',%s FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.city_commercial_offer_scopes s ON s.id=c.offer_scope_id JOIN marketplace.partner_profiles p ON p.id=c.pickup_partner_id WHERE c.order_id=%s RETURNING id"""
    fiscal=digest('fiscal review');bank=digest('bank binding');args=(digest('cash contract'),fiscal,digest('custody'),bank,digest('refund'),uuid4(),cm,receiver_member,finance,ops)
    policy=one(sql,'test',*args,False,o);gate='SELECT marketplace.city_commercial_center_cash_release_gate(%s)'
    assert one(gate,policy)['status']=='POLICY_NOT_CURRENT'
    run('UPDATE marketplace.city_commercial_center_cash_policies SET enabled=true WHERE id=%s',policy)
    assert one(gate,policy)['status']=='OPERATIONAL_EVIDENCE_REQUIRED'
    # An asserted live policy on a test offer/database cannot enable real cash.
    liveargs=list(args);liveargs[5]=uuid4();live=one(sql,'live',*liveargs,True,o);assert one(gate,live)['real_cash_enabled'] is False and one(gate,live)['allowed'] is False
    fin2,ops2=uuid4(),uuid4();run('INSERT INTO neon_auth."user"(id) VALUES(%s),(%s)',fin2,ops2);run("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'FINANCE'),(%s,'OPERATIONS_ADMIN')",fin2,ops2)
    review=one("""INSERT INTO marketplace.city_commercial_center_cash_release_reviews(policy_id,legal_tender_review_sha256,physical_site_review_sha256,independent_cash_count_review_sha256,fiscal_receipt_review_sha256,cash_refund_recovery_review_sha256,bank_reconciliation_review_sha256,private_release_evidence_reference,finance_reviewer_id,ops_approver_id,reviewed_at,expires_at) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '30 minutes') RETURNING id""",policy,digest('legal tender'),digest('site'),digest('count'),fiscal,digest('refund recovery'),digest('bank recon'),uuid4(),fin2,ops2)
    assert one(gate,policy)=={'allowed':True,'status':'TEST_LIABILITY_RECEIPT_ONLY','real_cash_enabled':False}
    return dict(policy=policy,release=review,bank=bank,finance=finance,ops=ops)

def exercise_city_commercial_cash_liability_receipt(db,f,prepared):
    def run(s,*a):return db.execute(s,a)
    def one(s,*a):return run(s,*a).fetchone()[0]
    def trusted():run('RESET ROLE')
    def actor(uid):trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));run('SET LOCAL ROLE authenticated')
    def trusted_actor(uid):trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid))
    def digest(s):return sha256(('SYNTHETIC LIABILITY '+s).encode()).hexdigest()
    def deny(code,s,*a):
        with db.transaction(force_rollback=True):
            try:run(s,*a)
            except DBError as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
            else:raise AssertionError('unexpected cash liability success')
    o,buyer,other=(f[k] for k in ('order','buyer','other'));policy,release,bank,finance,ops=(prepared[k] for k in ('policy','release','bank','finance','ops'))
    trusted();issue='SELECT marketplace.issue_city_commercial_center_cash_liability_receipt(%s,%s,%s,%s,true)';deposit='SELECT marketplace.record_city_commercial_center_cash_deposit_review(%s,%s,%s,%s,%s,%s,%s,%s)';confirm='SELECT marketplace.confirm_city_commercial_center_cash_deposit(%s,%s,%s,true)';read='SELECT marketplace.read_my_city_commercial_center_cash_liability_receipt(%s)'
    actor(finance);deny('42501',issue,o,policy,uuid4(),digest('direct client'));trusted_actor(other);deny('42501',issue,o,policy,uuid4(),digest('wrong role'));trusted_actor(finance)
    with db.transaction(force_rollback=True):
        run('UPDATE marketplace.city_commercial_center_cash_release_reviews SET revoked_at=clock_timestamp() WHERE id=%s',release);deny('55000',issue,o,policy,uuid4(),digest('revoked'))
    req=uuid4();rid=one(issue,o,policy,req,digest('receipt'));assert one(issue,o,policy,req,digest('receipt'))==rid;deny('22023',issue,o,policy,uuid4(),digest('other'))
    assert one('SELECT amount_minor FROM marketplace.city_commercial_center_cash_liability_receipts WHERE id=%s',rid)==3000
    assert one("SELECT sum(CASE side WHEN 'DEBIT' THEN amount_minor ELSE -amount_minor END) FROM marketplace.city_commercial_center_cash_liability_postings WHERE receipt_id=%s",rid)==0
    actor(buyer);v=one(read,o);assert v['test_only'] and not v['tax_invoice'] and not v['real_cash'] and not v['payout_created'];actor(other);assert one(read,o) is None;trusted()
    deny('42501',deposit,rid,uuid4(),3000,digest('wrong bank'),digest('line'),digest('bank evidence'),uuid4(),finance)
    with db.transaction(force_rollback=True):
        one(deposit,rid,uuid4(),2900,bank,digest('short line'),digest('short evidence'),uuid4(),finance);trusted_actor(ops);v=one(confirm,rid,uuid4(),digest('short independent'));assert v['result']=='TEST_DEPOSIT_DISCREPANCY_REVIEW' and v['payout_created'] is False
    r=uuid4();ref=uuid4();args=(rid,r,3000,bank,digest('line'),digest('bank evidence'),ref,finance);assert one(deposit,*args)==rid;assert one(deposit,*args)==rid
    trusted_actor(finance);deny('42501',confirm,rid,uuid4(),digest('same actor'));trusted_actor(ops);req=uuid4();v=one(confirm,rid,req,digest('independent bank'));assert v['result']=='TEST_DEPOSIT_MATCHED_NOT_PAID_OUT' and v['payout_created'] is False;assert one(confirm,rid,req,digest('independent bank'))==v
    assert one('SELECT count(*) FROM marketplace.commercial_capture_journal j JOIN marketplace.payments p ON p.id=j.payment_id WHERE p.order_id=%s',o)==0
    assert one('SELECT count(*) FROM marketplace.city_commercial_settlement_allocations WHERE order_id=%s',o)==0
    print('PASS 0190 exact reviewed legal center-cash policy, release independent and default-off, live denial, test receipt and balanced liability, bank mismatch/independent matching, owner-only read, no real cash/fiscal invoice/digital capture/payout')
