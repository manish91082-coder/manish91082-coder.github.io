"""Actual canonical distinct home checkout condition, provider calls absent."""
from uuid import uuid4
from hashlib import sha256
from psycopg.types.json import Jsonb
import psycopg
import os

def exercise_city_commercial_home_checkout(db,f):
    def run(s,*a):return db.execute(s,a)
    def one(s,*a):return run(s,*a).fetchone()[0]
    def trusted():run('RESET ROLE')
    def actor(uid):trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));run('SET LOCAL ROLE authenticated')
    def deny(code,s,*a):
        with db.transaction(force_rollback=True):
            try:run(s,*a)
            except psycopg.Error as e:assert e.sqlstate==code,(e.sqlstate,code,str(e))
            else:raise AssertionError('unexpected home checkout success')
    buyer,other,verifier,ops,scope,slot,addr,lot=(f[k] for k in ('buyer','other','verifier','ops','scope','slot','addr','lot'))
    quote='SELECT marketplace.read_my_city_commercial_home_quote(%s,%s,%s,1)'; submit='SELECT marketplace.submit_my_city_commercial_home_checkout(%s,%s,%s,1,%s,%s,true)'; accept='SELECT marketplace.accept_city_commercial_home_order(%s,%s,true)'; cancel='SELECT marketplace.cancel_my_city_commercial_home_unpaid(%s,%s,true)'
    trusted();finance=one("SELECT user_id FROM marketplace.platform_roles WHERE platform_role='FINANCE' AND revoked_at IS NULL ORDER BY user_id LIMIT 1")
    seller=one('SELECT l.organisation_id FROM marketplace.city_commercial_home_quote_scopes h JOIN marketplace.city_commercial_offer_scopes s ON s.id=h.source_offer_scope_id JOIN marketplace.seller_listings l ON l.id=s.listing_id WHERE h.id=%s',scope)
    seller_actor=one("SELECT user_id FROM marketplace.organisation_members WHERE organisation_id=%s AND member_role IN('OWNER','ADMIN','SELLER_OPERATOR') AND membership_status='ACTIVE' ORDER BY user_id LIMIT 1",seller)
    # Legal names are mandatory for financial contracts; this is fixture-only setup.
    run("UPDATE marketplace.organisations SET legal_name=public_name WHERE legal_name IS NULL OR btrim(legal_name)=''")
    contract=one("""INSERT INTO marketplace.city_commercial_home_contracts(home_scope_id,slot_id,merchant_scope_id,seller_org_id,delivery_org_id,merchant_account_id,merchant_receiving_org_id,commission_org_id,merchant_service_org_id,tax_liability_org_id,mode,sale_model,home_terms_sha256,settlement_agreement_sha256,bank_binding_sha256,seller_per_unit_minor,commission_per_unit_minor,merchant_per_unit_minor,tax_per_unit_minor,delivery_partner_fee_minor,merchant_delivery_fee_minor,provider_fee_bearer,finance_reviewer_id,ops_approver_id,approved_at,valid_until)
    SELECT h.id,%s,s.merchant_scope_id,l.organisation_id,a.organisation_id,m.merchant_account_id,l.organisation_id,l.organisation_id,l.organisation_id,l.organisation_id,h.mode,s.sale_model,h.home_terms_sha256,%s,%s,s.unit_price_minor-300,200,100,s.tax_per_unit_minor,h.delivery_fee_minor-100,100,'MERCHANT',%s,%s,clock_timestamp(),clock_timestamp()+interval '30 minutes' FROM marketplace.city_commercial_home_quote_scopes h JOIN marketplace.city_commercial_offer_scopes s ON s.id=h.source_offer_scope_id JOIN marketplace.service_areas a ON a.id=h.delivery_service_area_id JOIN marketplace.seller_listings l ON l.id=s.listing_id JOIN marketplace.commercial_merchant_seller_scopes m ON m.id=s.merchant_scope_id WHERE h.id=%s RETURNING id""",slot,sha256(b'QA HOME FINANCE').hexdigest(),sha256(b'QA BANK').hexdigest(),finance,ops,scope)
    from gramsetu_city_commercial_home_return_refund_test import install_home_return_policy, exercise_city_commercial_home_return_refund
    install_home_return_policy(db,contract,verifier,ops,f.get('fee_rule','NONE'))
    before=one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot); cap=one('SELECT remaining_quantity FROM marketplace.fulfilment_slot_capacity WHERE id=%s',slot)
    from secrets import token_hex
    raw_proof=token_hex(32);proof=sha256(raw_proof.encode()).hexdigest();actor(buyer);q=one(quote,scope,slot,addr);req=uuid4();deny('55000',submit,req,contract,addr,Jsonb(q),proof);trusted();run('UPDATE marketplace.city_commercial_home_contracts SET checkout_enabled=true WHERE id=%s',contract)
    from gramsetu_city_commercial_home_ui_browser_test import exercise_city_commercial_home_ui
    with db.transaction(force_rollback=True):
        initial=one('SELECT count(*) FROM marketplace.city_commercial_home_checkout_orders')
        exercise_city_commercial_home_ui(db,dict(buyer=buyer,other=other),'BUYER')
        trusted()
        assert one('SELECT count(*) FROM marketplace.city_commercial_home_checkout_orders')==initial+1
    actor(other);deny('42501',submit,uuid4(),contract,addr,Jsonb(q),proof);actor(buyer);o=one(submit,req,contract,addr,Jsonb(q),proof);assert one(submit,req,contract,addr,Jsonb(q),proof)==o;deny('22023',submit,req,contract,addr,Jsonb(q),sha256(b'changed').hexdigest());deny('42501',accept,o,uuid4());actor(other);deny('42501',accept,o,uuid4());trusted()
    assert one('SELECT count(*) FROM marketplace.city_commercial_home_gateway_context(%s)',o)==0
    assert one('SELECT marketplace.city_commercial_home_order_payment_eligible(%s)',o) is False
    actor(seller_actor);a=uuid4();assert one(accept,o,a)==o;assert one(accept,o,a)==o;deny('22023',accept,o,uuid4());trusted()
    assert one('SELECT marketplace.city_commercial_home_order_payment_eligible(%s)',o) is True
    assert one('SELECT amount_minor FROM marketplace.city_commercial_home_gateway_context(%s)',o)==3200
    assert one('SELECT count(*) FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s',o)==0
    assert one('SELECT count(*) FROM marketplace.city_commercial_home_test_orders WHERE order_id=%s',o)==0
    assert one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)==before-1
    assert one('SELECT remaining_quantity FROM marketplace.fulfilment_slot_capacity WHERE id=%s',slot)==cap-1
    deny('55000',"UPDATE marketplace.orders SET order_status='PACKED' WHERE id=%s",o)
    deny('55000',"INSERT INTO marketplace.partner_assignments(partner_profile_id,order_id,assignment_type) SELECT delivery_partner_id,order_id,'DELIVERY' FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=%s",o)
    deny('55000',"INSERT INTO marketplace.payments(order_id,payment_provider,amount,idempotency_key) VALUES(%s,'SANDBOX',32,%s)",o,'QA-'+str(uuid4()))
    with db.transaction(force_rollback=True):
        run('UPDATE marketplace.city_commercial_home_contracts SET checkout_enabled=false WHERE id=%s',contract)
        assert one('SELECT marketplace.city_commercial_home_order_payment_eligible(%s)',o) is False
        assert one('SELECT amount_minor FROM marketplace.city_commercial_home_gateway_context(%s)',o)==3200
    with db.transaction(force_rollback=True):
        run("UPDATE marketplace.fulfilment_slot_capacity SET opens_at=opens_at+interval '1 second' WHERE id=%s",slot)
        assert one('SELECT marketplace.city_commercial_home_order_payment_eligible(%s)',o) is False
    from gramsetu_city_commercial_home_payment_test import exercise_city_commercial_home_payment
    from gramsetu_city_commercial_home_fulfilment_test import exercise_city_commercial_home_fulfilment
    with db.transaction(force_rollback=True):
        paid=exercise_city_commercial_home_payment(db,dict(order=o,buyer=buyer,other=other,contract=contract,lot=lot,slot=slot))
        exercise_city_commercial_home_fulfilment(db,dict(paid, seller_actor=seller_actor,scope=scope,verifier=verifier,ops=ops,raw_proof=raw_proof,addr=addr))
        from gramsetu_city_test_home_return_options import exercise_city_test_home_return_options
        with db.transaction(force_rollback=True):
            exercise_city_test_home_return_options(db,o,buyer,other,verifier,ops)
        if os.environ.get("GRAMSETU_TEST_HOME_RETURN_COST_ONLY")=="1":
            cases=(
                ("CHANGE_OF_MIND","INTACT","CHANGE_OF_MIND","GRAMSETU"),
                ("WRONG_ITEM","WRONG_ITEM","SUPPLIER_CONFIRMED","SUPPLIER"),
                ("DAMAGED","DAMAGED","UNRESOLVED","HOLD"),
            )
            for case in cases:
                with db.transaction(force_rollback=True):
                    exercise_city_commercial_home_return_refund(db,dict(paid,verifier=verifier),cost_case=case)
            return
        from gramsetu_city_commercial_ops_health_test import exercise_city_commercial_ops_health
        exercise_city_commercial_ops_health(db,dict(paid,ops=ops),'HOME_DELIVERED')
        from gramsetu_city_commercial_customer_receipt_test import exercise_city_commercial_customer_receipt
        from gramsetu_city_commercial_customer_receipt_browser_test import exercise_city_commercial_customer_receipt_browser
        with db.transaction(force_rollback=True):
            exercise_city_commercial_customer_receipt(db,o,buyer,other,'HOME',3200)
            exercise_city_commercial_customer_receipt_browser(db,o,buyer,other)
        trusted()
        from gramsetu_city_commercial_home_settlement_test import exercise_city_commercial_home_settlement
        with db.transaction(force_rollback=True):
            exercise_city_commercial_home_settlement(db,paid)
            exercise_city_commercial_home_return_refund(db,paid,already_settled=True)
        exercise_city_commercial_home_return_refund(db,paid)
    actor(other);deny('42501',cancel,o,uuid4());actor(buyer);r=uuid4();assert one(cancel,o,r)==o;assert one(cancel,o,r)==o;trusted()
    assert one('SELECT marketplace.city_commercial_home_order_payment_eligible(%s)',o) is False
    assert one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)==before
    assert one('SELECT remaining_quantity FROM marketplace.fulfilment_slot_capacity WHERE id=%s',slot)==cap
    assert one('SELECT count(*) FROM marketplace.payments WHERE order_id=%s',o)==0
    print('PASS home commercial checkout provenance: exact contract, new canonical order/stock/slot; seller independent approval; private current gateway context and revocation; no pickup/test promotion, no payment or dispatch, paired unpaid cancellation')
