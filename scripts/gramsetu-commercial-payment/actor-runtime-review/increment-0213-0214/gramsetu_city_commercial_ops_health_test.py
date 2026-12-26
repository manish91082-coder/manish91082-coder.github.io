"""0188 restricted read-only operations health on actual disposable commerce."""
import json
from hashlib import sha256
from uuid import uuid4
from review_local_errors import Jsonb
from review_local_errors import DBError

def exercise_city_commercial_ops_health(db,f,stage):
    def run(s,*a):return db.execute(s,a)
    def one(s,*a):return run(s,*a).fetchone()[0]
    def trusted():run('RESET ROLE')
    def actor(uid):trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid));run('SET LOCAL ROLE authenticated')
    def deny(s,*a):
        with db.transaction(force_rollback=True):
            try:run(s,*a)
            except DBError:return
            raise AssertionError('unexpected health access '+s)
    def digest(s):return sha256((s+str(uuid4())).encode()).hexdigest()
    trusted()
    if not one("SELECT to_regprocedure('marketplace.read_city_commercial_ops_health(text,text,integer)') IS NOT NULL"):return
    def snapshot(role='OPERATIONS_ADMIN',limit=50):
        return one("SELECT marketplace.read_city_commercial_ops_health('test',%s,%s)",role,limit)
    def codes(s):return {i['code'] for i in s['items']}
    def install():
        trusted()
        if not one("SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_ops_health_policies WHERE mode='test')"):
            verifier=one("SELECT user_id FROM marketplace.platform_roles WHERE platform_role='VERIFIER' AND revoked_at IS NULL ORDER BY user_id LIMIT 1")
            run("""INSERT INTO marketplace.city_commercial_ops_health_policies(mode,enabled,verifier_id,ops_id,reviewed_sha256,reviewed_at,valid_until,order_wait_minutes,intent_wait_minutes,refund_wait_minutes,cash_wait_minutes,aftercare_wait_minutes)
            VALUES('test',false,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day',5,1,5,5,30)""",verifier,f['ops'],digest('health scope'))
        actor(f['ops']);off=snapshot();assert off['enabled'] is False and off['items']==[];deny("SELECT marketplace.read_city_commercial_ops_health('live','OPERATIONS_ADMIN',30)");deny("SELECT marketplace.read_city_commercial_ops_health('test','OPERATIONS_ADMIN',0)")
        trusted();run("UPDATE marketplace.city_commercial_ops_health_policies SET enabled=true WHERE mode='test'")
    with db.transaction(force_rollback=True):
        install()
        actor(f['buyer']);deny("SELECT marketplace.read_city_commercial_ops_health('test','OPERATIONS_ADMIN',30)");deny("SELECT marketplace.read_city_commercial_ops_health('test','FINANCE',30)")
        trusted()
        order=f['order']
        if stage=='HOME_DELIVERED':
            actor(f['ops']);before=snapshot();assert before['enabled'] and before['readOnly'];trusted()
            order_status=one("SELECT order_status FROM marketplace.orders WHERE id=%s",order)
            payment_status=one("SELECT payment_status FROM marketplace.payments WHERE id=%s",f['payment'])
            qty=one("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",f['lot'])
            evidence={'providerPaymentId':f['provider_payment'],'providerOrderId':f['provider_order'],'amountMinor':f['amount_minor'],'currency':'INR','providerState':'failed','captured':False,'amountRefundedMinor':0}
            record='SELECT marketplace.commercial_gateway_record_evidence(%s,%s,%s,%s,%s,%s,%s,%s)'
            assert one(record,f['account'],'test','PAYMENT_FETCH','evt_'+uuid4().hex,digest('bound review'),f['payment'],order,Jsonb(evidence))['result']=='REVIEW'
            assert one(record,f['account'],'test','UNBOUND_PROVIDER_EVENT','evt_'+uuid4().hex,digest('unbound review'),None,None,Jsonb({'event':'payment.dispute.opened','providerPaymentId':'pay_PRIVATEONLY'}))['result']=='REVIEW'
            run("INSERT INTO marketplace.support_tickets(created_by,order_id,subject,description,created_at) VALUES(%s,%s,'QA_PRIVATE_SUBJECT','QA_PRIVATE_TEXT',clock_timestamp()-interval '2 days')",f['buyer'],order)
            run("UPDATE marketplace.inventory_lots SET lot_status='RECALLED' WHERE id=%s",f['lot'])
            actor(f['ops']);s=snapshot();assert {'PROVIDER_BOUND_REVIEW_EVIDENCE','PROVIDER_UNBOUND_REVIEW_EVIDENCE','ORDER_SUPPORT_OVERDUE','ORDER_SOURCE_STOCK_SAFETY_HOLD'}<=codes(s)
            text=json.dumps(s,default=str);assert f['account'] not in text and f['provider_order'] not in text and f['provider_payment'] not in text and 'QA_PRIVATE_TEXT' not in text and 'pay_PRIVATEONLY' not in text
            one_item=snapshot(limit=1);assert one_item['truncated'] and one_item['totalSignals']==s['totalSignals'] and len(one_item['items'])==1
            assert sum(x['count'] for x in s['counts'])==s['totalSignals']
            trusted();finance=one("SELECT user_id FROM marketplace.platform_roles WHERE platform_role='FINANCE' AND revoked_at IS NULL ORDER BY user_id LIMIT 1")
            actor(finance);s=snapshot('FINANCE');assert 'PROVIDER_BOUND_REVIEW_EVIDENCE' in codes(s) and 'ORDER_SUPPORT_OVERDUE' not in codes(s) and 'ORDER_SOURCE_STOCK_SAFETY_HOLD' not in codes(s)
            trusted();seller=one("SELECT seller_organisation_id FROM marketplace.orders WHERE id=%s",order)
            run("INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'INVENTORY_OPERATOR','ACTIVE')",seller,f['ops'])
            actor(f['ops']);s=snapshot();assert not any(x['orderId']==str(order) for x in s['items']) and 'PROVIDER_UNBOUND_REVIEW_EVIDENCE' not in codes(s);trusted()
            assert one("SELECT order_status FROM marketplace.orders WHERE id=%s",order)==order_status
            assert one("SELECT payment_status FROM marketplace.payments WHERE id=%s",f['payment'])==payment_status
            assert one("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",f['lot'])==qty
        elif stage=='HOME_RETURN_CORRECTION':
            actor(f['ops']);s=snapshot();assert {'HOME_SETTLEMENT_CORRECTION_REVIEW','RETURN_QUARANTINE_RETAINED'}<=codes(s)
            trusted();assert one("SELECT count(*) FROM marketplace.refunds WHERE order_id=%s",order)==0
        elif stage=='CASH_DISCREPANCY':
            actor(f['ops']);s=snapshot();assert any(x['code']=='CASH_DISCREPANCY' and x['orderId']==str(order) for x in s['items']);trusted()
            assert one("SELECT payment_status FROM marketplace.payments WHERE order_id=%s",order)=='PENDING'
        elif stage=='REFUND_REVIEW':
            actor(f['ops']);s=snapshot();assert any(x['code']=='REFUND_PROVIDER_REVIEW' and x['orderId']==str(order) for x in s['items']);trusted()
        elif stage=='PROVIDER_INTENT_REVIEW':
            actor(f['ops']);s=snapshot();assert any(x['code']=='PROVIDER_INTENT_REVIEW' and x['orderId']==str(order) for x in s['items']);trusted()
        else:raise AssertionError('unknown health fixture stage')
        print('PASS restricted read-only health '+stage+': exact scoped signals, default-off, no PII, no release/payment/refund/payout action')
    trusted()
