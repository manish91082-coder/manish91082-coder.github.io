"""Actual home delivered return-to-center, quarantine and verified mock refund."""
from hashlib import sha256
from uuid import uuid4, UUID
from psycopg.types.json import Jsonb
import psycopg

def install_home_return_policy(db,contract,verifier,ops,rule='NONE'):
    return db.execute("""INSERT INTO marketplace.city_commercial_home_return_policies(contract_id,home_terms_sha256,general_days,wrong_damaged_days,collection_fee_minor,delivery_fee_refund_rule,approval_sha256,verified_by,approved_by,valid_until)
       SELECT id,home_terms_sha256,3,7,0,%s,%s,%s,%s,clock_timestamp()+interval '1 day' FROM marketplace.city_commercial_home_contracts WHERE id=%s RETURNING id""",(rule,sha256(b'QA RETURN POLICY').hexdigest(),verifier,ops,contract)).fetchone()[0]

def exercise_city_commercial_home_return_refund(db,f,already_settled=False,*,cost_case=None):
    def run(s,*a):return db.execute(s,a)
    def one(s,*a):return run(s,*a).fetchone()[0]
    def trusted():run('RESET ROLE')
    def actor(u):trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(u));run('SET LOCAL ROLE authenticated')
    def deny(s,*a):
        with db.transaction(force_rollback=True):
            try:run(s,*a)
            except psycopg.Error:return
            raise AssertionError('unexpected home aftercare operation '+s)
    def digest(s):return sha256((s+str(uuid4())).encode()).hexdigest()
    order,buyer,other,contract,pid,pay,pr,account,merchant,amount=(f[k] for k in ('order','buyer','other','contract','payment','provider_payment','provider_order','account','merchant','amount_minor'))
    trusted()
    ct=one("""SELECT jsonb_build_object('finance',c.finance_reviewer_id,'ops',c.ops_approver_id,'seller',h.seller_org_id,'policy',pol.id,'center',loc.organisation_id,'lot',h.lot_id,'line',h.order_line_id,'quantity',h.quantity,'rule',pol.delivery_fee_refund_rule,'bank',c.bank_binding_sha256) FROM marketplace.city_commercial_home_contracts c JOIN marketplace.city_commercial_home_checkout_orders h ON h.contract_id=c.id JOIN marketplace.city_commercial_home_return_policies pol ON pol.contract_id=c.id JOIN marketplace.city_commercial_offer_scopes s ON s.id=h.source_offer_scope_id JOIN marketplace.partner_pickup_site_approvals pk ON pk.id=s.pickup_approval_id JOIN marketplace.inventory_locations loc ON loc.id=pk.pickup_location_id WHERE h.order_id=%s""",order)
    seller=one("SELECT user_id FROM marketplace.organisation_members WHERE organisation_id=%s AND membership_status='ACTIVE' AND member_role IN('OWNER','ADMIN','SELLER_OPERATOR') ORDER BY user_id LIMIT 1",ct['seller'])
    center=one("SELECT user_id FROM marketplace.organisation_members WHERE organisation_id=%s AND membership_status='ACTIVE' AND member_role IN('OWNER','ADMIN','INVENTORY_OPERATOR','PARTNER_OPERATOR') AND user_id<>%s ORDER BY user_id LIMIT 1",ct['center'],seller)
    fin,ops=ct['finance'],ct['ops'];stock=one("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",ct['lot'])
    assert one("SELECT count(*) FROM marketplace.city_commercial_home_return_policies WHERE id=%s",ct['policy'])==1
    for user,org,operation in [(seller,ct['seller'],'REVIEW'),(center,ct['center'],'RECEIVE')]:
        run("""INSERT INTO marketplace.city_commercial_home_return_staff(policy_id,member_id,operation,approval_sha256,valid_until)
          SELECT %s,id,%s,%s,clock_timestamp()+interval '1 day' FROM marketplace.organisation_members WHERE user_id=%s AND organisation_id=%s""",ct['policy'],operation,digest(operation),user,org)
    from gramsetu_city_commercial_home_release_test import exercise_city_commercial_home_release
    exercise_city_commercial_home_release(db,contract,buyer,ops)
    req='SELECT marketplace.request_my_city_commercial_home_return(%s,%s,%s,%s,true)'
    app='SELECT marketplace.approve_city_commercial_home_return(%s,%s,%s,%s,%s,true)'
    recv='SELECT marketplace.receive_city_commercial_home_return(%s,%s,%s,%s,%s,%s,true)'
    quote='SELECT marketplace.quote_my_city_commercial_home_refund(%s,%s)'
    auth='SELECT marketplace.approve_my_city_commercial_home_refund(%s,%s,%s,%s,%s,true)'
    calc='SELECT marketplace.city_commercial_settlement_calculation(%s,0,0)'
    packet_mode=one("SELECT to_regprocedure('marketplace.apply_my_city_commercial_home_return_packet(uuid,boolean)') IS NOT NULL")
    from gramsetu_city_commercial_home_return_browser_test import ENABLED,run_phase
    browser_enabled=cost_case is None and ENABLED and packet_mode and not already_settled and ct['rule']=='NONE'
    ret=None
    last_browser_snapshot=None
    def snapshot():
        return one("""SELECT jsonb_build_object(
          'order',to_jsonb(o),'checkout',to_jsonb(h),'reservation',to_jsonb(s),'sourceLot',to_jsonb(l),'slot',to_jsonb(slot),
          'handover',(SELECT to_jsonb(a) FROM marketplace.city_commercial_home_handovers a WHERE a.order_id=o.id),
          'payment',(SELECT to_jsonb(p) FROM marketplace.payments p WHERE p.id=%s),
          'request',(SELECT to_jsonb(r) FROM marketplace.city_commercial_home_return_requests r WHERE r.order_id=o.id),
          'return',(SELECT to_jsonb(r) FROM marketplace.returns r JOIN marketplace.city_commercial_home_return_requests q ON q.return_id=r.id WHERE q.order_id=o.id),
          'review',(SELECT to_jsonb(r) FROM marketplace.city_commercial_home_return_reviews r JOIN marketplace.city_commercial_home_return_requests q ON q.return_id=r.return_id WHERE q.order_id=o.id),
          'attestation',(SELECT to_jsonb(a) FROM marketplace.city_commercial_home_return_attestations a JOIN marketplace.city_commercial_home_return_requests q ON q.return_id=a.return_id WHERE q.order_id=o.id),
          'receipt',(SELECT to_jsonb(r) FROM marketplace.return_receipts r JOIN marketplace.city_commercial_home_return_requests q ON q.return_id=r.return_id WHERE q.order_id=o.id),
          'quarantine',(SELECT to_jsonb(q) FROM marketplace.inventory_lots q JOIN marketplace.return_receipts r ON r.quarantine_lot_id=q.id JOIN marketplace.city_commercial_home_return_requests a ON a.return_id=r.return_id WHERE a.order_id=o.id),
          'packets',(SELECT count(*) FROM marketplace.city_commercial_home_return_action_packets p JOIN marketplace.city_commercial_home_return_requests q ON q.return_id=p.return_id WHERE q.order_id=o.id),
          'packetResults',(SELECT count(*) FROM marketplace.city_commercial_home_return_action_packet_results p JOIN marketplace.city_commercial_home_return_requests q ON q.return_id=p.return_id WHERE q.order_id=o.id),
          'packetResultRows',(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.packet_id),'[]'::jsonb) FROM marketplace.city_commercial_home_return_action_packet_results p JOIN marketplace.city_commercial_home_return_requests q ON q.return_id=p.return_id WHERE q.order_id=o.id),
          'returnMovements',(SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.id),'[]'::jsonb) FROM marketplace.inventory_movements m JOIN marketplace.city_commercial_home_return_requests q ON q.return_id=m.reference_id WHERE q.order_id=o.id AND m.movement_type='RETURN' AND m.reference_type='RETURN'),
          'events',(SELECT count(*) FROM marketplace.order_events e WHERE e.order_id=o.id),
          'collection',(SELECT count(*) FROM marketplace.partner_assignments a WHERE a.order_id=o.id AND a.assignment_type='COLLECTION'),
          'lots',(SELECT count(*) FROM marketplace.inventory_lots),'movements',(SELECT count(*) FROM marketplace.inventory_movements),
          'payments',(SELECT count(*) FROM marketplace.payments),'intents',(SELECT count(*) FROM marketplace.commercial_payment_intents),
          'captures',(SELECT count(*) FROM marketplace.commercial_capture_journal),'refunds',(SELECT count(*) FROM marketplace.refunds),
          'refundJournal',(SELECT count(*) FROM marketplace.commercial_refund_journal))
          FROM marketplace.orders o JOIN marketplace.city_commercial_home_checkout_orders h ON h.order_id=o.id
          JOIN marketplace.stock_reservations s ON s.id=h.stock_reservation_id JOIN marketplace.inventory_lots l ON l.id=h.lot_id
          JOIN marketplace.fulfilment_slot_capacity slot ON slot.id=h.slot_id WHERE o.id=%s""",pid,order)
    def browser(phase,uid,packet=None):
        nonlocal ret,last_browser_snapshot
        trusted();before=snapshot()
        result=run_phase(db,dict(actor=str(uid),order=str(order),ret=str(ret) if ret and phase!='BUYER' else None,packet=str(packet) if packet else None,phase=phase))
        if phase=='BUYER':ret=result
        after=snapshot()
        if phase in ('DENY','PACKET_DENY','READ'):
            assert result is None and after==before
        else:
            changes={'BUYER':{'order','events','request','return'},'SELLER':{'return','review','packetResults','packetResultRows'},'CENTER':{'return','attestation','receipt','quarantine','packetResults','packetResultRows','collection','lots','movements','returnMovements'}}[phase]
            assert all(after[k]==before[k] for k in before if k not in changes)
            assert after['return']['return_status']=={'BUYER':'REQUESTED','SELLER':'APPROVED','CENTER':'RECEIVED'}[phase]
            if phase=='BUYER':
                assert before['request'] is None and before['return'] is None and before['order']['order_status']=='DELIVERED' and after['order']['order_status']=='RETURN_REQUESTED' and after['events']==before['events']+1
                assert all(after['order'][k]==before['order'][k] for k in before['order'] if k not in ('order_status','updated_at'))
                assert after['request']['return_id']==str(ret) and after['request']['order_id']==str(order) and after['request']['buyer_user_id']==str(uid) and after['request']['reason']=='WRONG_ITEM' and after['request']['quantity']==1
            else:
                assert result['testOnly'] is True and result['refundId'] is None and result['packetId']==str(packet) and result['returnId']==str(ret)
                assert after['packetResults']==before['packetResults']+1
                stored=[r for r in after['packetResultRows'] if r['packet_id']==str(packet)]
                assert len(stored)==1 and stored[0]['return_id']==str(ret) and stored[0]['result']==result
                assert [r for r in after['packetResultRows'] if r['packet_id']!=str(packet)]==before['packetResultRows']
                if phase=='SELLER':
                    assert before['review'] is None and after['review']['reviewer_id']==str(uid) and after['review']['request_id']==str(packet)
                else:
                    assert before['attestation'] is None and before['receipt'] is None and before['quarantine'] is None
                    assert after['attestation']['receiver_id']==str(uid) and after['attestation']['request_id']==str(packet) and after['attestation']['quantity']==1 and after['attestation']['condition']=='WRONG_ITEM'
                    assert after['receipt']['quantity']==1 and after['receipt']['quarantine_lot_id']==after['quarantine']['id']
                    assert after['quarantine']['quantity_received']==1 and after['quarantine']['quantity_available']==0 and after['quarantine']['lot_status']=='QUARANTINE'
                    assert all(after[k]==before[k]+1 for k in ('collection','lots','movements'))
                    assert before['returnMovements']==[] and len(after['returnMovements'])==1
                    move=after['returnMovements'][0]
                    assert move['inventory_lot_id']==after['quarantine']['id'] and move['reference_id']==str(ret) and move['quantity_delta']==1 and move['movement_type']=='RETURN' and move['reference_type']=='RETURN'
        last_browser_snapshot=after;actor(uid);return result
    def replay_unchanged(uid):
        if browser_enabled:
            trusted();assert snapshot()==last_browser_snapshot;actor(uid)
    def packet_apply(operation,uid,request,evidence,qty=None,condition=None,amount=None):
        if not packet_mode:
            if operation=='SELLER_REVIEW':return one(app,order,ret,request,qty,evidence)
            if operation=='CENTER_RECEIPT':return one(recv,order,ret,request,qty,condition,evidence)
            return one(auth,ret,request,'FINANCE' if operation=='FINANCE_REFUND' else 'OPERATIONS_ADMIN',amount,evidence)
        trusted()
        exists=one('SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_home_return_action_packets WHERE id=%s)',request)
        if not exists:
            run("""INSERT INTO marketplace.city_commercial_home_return_action_packets(id,return_id,operation,actor_id,quantity,condition,amount_minor,private_reviewed_evidence_reference,evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp()+interval '1 hour')""",request,ret,operation,uid,qty,condition,amount,uuid4(),evidence)
        method='SELECT marketplace.apply_my_city_commercial_home_return_packet(%s,true)'
        actor(other);deny(method,request)
        actor(uid)
        deny('SELECT id FROM marketplace.city_commercial_home_return_action_packets')
        if not exists:
            role={'SELLER_REVIEW':'SELLER','CENTER_RECEIPT':'CENTER','FINANCE_REFUND':'FINANCE','OPS_REFUND':'OPERATIONS_ADMIN'}[operation]
            queue=one('SELECT marketplace.list_my_city_commercial_home_return_work(%s,20)',role)
            assert queue['mode']=='test' and queue['actorId']==str(uid)
            row=next(x for x in queue['rows'] if x['returnId']==str(ret))
            assert row['action']=='APPLY_PACKET' and row['packet']['packetId']==str(request) and 'private_reviewed_evidence_reference' not in row['packet'] and 'evidence_sha256' not in row['packet']
            trusted()
            with db.transaction(force_rollback=True):
                run('INSERT INTO marketplace.city_commercial_home_return_action_packet_revocations(packet_id,reason_sha256) VALUES(%s,%s)',request,digest('revocation'))
                actor(uid);deny(method,request);trusted()
            actor(uid)
        browser_result=None
        if browser_enabled and not exists and operation in ('SELLER_REVIEW','CENTER_RECEIPT'):
            if operation=='SELLER_REVIEW':browser('PACKET_DENY',other,request)
            browser_result=browser('SELLER' if operation=='SELLER_REVIEW' else 'CENTER',uid,request)
        response=one(method,request);assert response['packetId']==str(request) and response['returnId']==str(ret) and response['testOnly'] is True
        assert one(method,request)==response
        if browser_result is not None:
            assert response==browser_result;replay_unchanged(uid)
        if operation in('SELLER_REVIEW','CENTER_RECEIPT'):return ret
        return UUID(response['refundId']) if response['refundId'] else None
    if packet_mode:
        actor(buyer);row=next(x for x in one("SELECT marketplace.list_my_city_commercial_home_return_work('BUYER',20)")['rows'] if x['orderId']==str(order))
        assert row['action']=='REQUEST_RETURN' and row['packet'] is None
        actor(other);assert not any(x['orderId']==str(order) for x in one("SELECT marketplace.list_my_city_commercial_home_return_work('BUYER',20)")['rows']);trusted()
    reason,condition=cost_case[:2] if cost_case else ('WRONG_ITEM','WRONG_ITEM')
    ret=uuid4();actor(other);deny(req,order,ret,1,reason)
    actor(buyer);deny(req,order,ret,2,reason)
    if browser_enabled:browser('DENY',other);browser('BUYER',buyer)
    actor(buyer);assert one(req,order,ret,1,reason)==ret;assert one(req,order,ret,1,reason)==ret;replay_unchanged(buyer);deny(req,order,ret,1,'CHANGE_OF_MIND' if reason!='CHANGE_OF_MIND' else 'DAMAGED')

    actor(other);assert one('SELECT marketplace.read_my_city_commercial_home_return(%s)',order) is None;deny(app,order,ret,uuid4(),1,digest('review'))
    actor(fin);deny(quote,ret,'FINANCE');trusted();deny(calc,order)
    actor(seller);r=uuid4();h=digest('review');deny(app,order,ret,r,2,h);assert packet_apply('SELLER_REVIEW',seller,r,h,qty=1)==ret;assert packet_apply('SELLER_REVIEW',seller,r,h,qty=1)==ret
    actor(seller);deny(recv,order,ret,uuid4(),1,condition,digest('received'))
    actor(center);r=uuid4();h=digest('received');deny(recv,order,ret,r,2,condition,h);assert packet_apply('CENTER_RECEIPT',center,r,h,qty=1,condition=condition)==ret;assert packet_apply('CENTER_RECEIPT',center,r,h,qty=1,condition=condition)==ret
    trusted();assert one('SELECT marketplace.city_commercial_home_return_received_current(%s)',ret) is True
    assert one("SELECT count(*) FROM marketplace.return_receipts WHERE return_id=%s",ret)==1
    assert one("SELECT count(*) FROM marketplace.partner_assignments WHERE order_id=%s AND assignment_type='COLLECTION' AND assignment_status='COMPLETED'",order)==1
    lot=one('SELECT quarantine_lot_id FROM marketplace.return_receipts WHERE return_id=%s',ret)
    assert one("SELECT jsonb_build_array(quantity_received,quantity_available,lot_status) FROM marketplace.inventory_lots WHERE id=%s",lot)==[1,0,'QUARANTINE']
    deny("UPDATE marketplace.inventory_lots SET quantity_available=1,lot_status='AVAILABLE' WHERE id=%s",lot)
    assert one("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",ct['lot'])==stock
    assert one("SELECT count(*) FROM marketplace.refunds WHERE order_id=%s",order)==0
    if cost_case:
        from gramsetu_city_test_home_return_cost import exercise_city_test_home_return_cost
        baseline=snapshot()
        exercise_city_test_home_return_cost(db, ret, ct['seller'], buyer, f['verifier'], ops, h, *cost_case[2:])
        assert snapshot()==baseline
        assert one("SELECT count(*) FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s",order)==0
        return
    if browser_enabled:
        browser('READ',buyer);trusted()
        print('PASS actual native same delivered home order browser wrong-item request, foreign/packet denial, independent seller/center reviewed packets, exact quarantine and fresh buyer read; no new finance before existing native refund stage')
    if already_settled:
        actor(fin);deny(quote,ret,'FINANCE');trusted();actor(buyer);assert one('SELECT marketplace.read_my_city_commercial_home_return(%s)',order)['refundStatus']=='SETTLEMENT_CORRECTION_REVIEW_REQUIRED';trusted()
        assert one("SELECT count(*) FROM marketplace.city_commercial_settlement_allocations WHERE order_id=%s",order)==1
        assert one("SELECT marketplace.city_commercial_settlement_allocation_current(%s)",order) is False
        from gramsetu_city_commercial_ops_health_test import exercise_city_commercial_ops_health
        exercise_city_commercial_ops_health(db,dict(f,ops=ops),'HOME_RETURN_CORRECTION')
        print('PASS home delivered return after prior settlement: physical quarantine permitted, immutable allocation retained, correction review required, no automatic refund')
        return
    actor(fin);deny(quote,ret,'FINANCE');trusted()
    run("""INSERT INTO marketplace.city_commercial_refund_release_policies(merchant_account_id,evidence_sha256,finance_reviewer_id,ops_approver_id,approved_at,valid_until,enabled)
      VALUES(%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day',true)""",merchant,digest('separate refund release'),fin,ops)
    actor(buyer);deny(quote,ret,'FINANCE')
    actor(fin);q=one(quote,ret,'FINANCE');expected=q['amountMinor'];delivery_fee=700 if ct['rule']=='ON_FULL_ORDER_RETURN' else 0;assert expected==2500+delivery_fee and q['deliveryFeeMinor']==delivery_fee
    deny(auth,ret,uuid4(),'FINANCE',expected-1,digest('wrong'))
    first,ev=uuid4(),digest('finance');assert packet_apply('FINANCE_REFUND',fin,first,ev,amount=expected) is None;assert packet_apply('FINANCE_REFUND',fin,first,ev,amount=expected) is None
    trusted();assert one('SELECT count(*) FROM marketplace.refunds WHERE order_id=%s',order)==0
    actor(ops);second,ev2=uuid4(),digest('ops');ref=packet_apply('OPS_REFUND',ops,second,ev2,amount=expected);assert packet_apply('OPS_REFUND',ops,second,ev2,amount=expected)==ref;trusted()
    assert one('SELECT count(*) FROM marketplace.refunds WHERE order_id=%s',order)==1
    claim='SELECT marketplace.commercial_refund_worker_claim(%s,%s,%s)';bind='SELECT marketplace.commercial_refund_worker_bind(%s,%s,%s,%s,%s,%s,%s)';finalize='SELECT marketplace.commercial_refund_worker_finalize(%s,%s,%s)'
    with db.transaction(force_rollback=True):
        run("UPDATE marketplace.platform_roles SET revoked_at=clock_timestamp() WHERE user_id=%s AND platform_role='OPERATIONS_ADMIN'",ops);deny(claim,ref,account,'test')
    deny(claim,ref,account,'live');w=one(claim,ref,account,'test');assert w['state']=='CLAIMED';assert one(claim,ref,account,'test')['state']=='WORKING'
    with db.transaction(force_rollback=True):
        run("SELECT marketplace.commercial_refund_worker_mark_review(%s,%s,%s,%s,%s)",ref,w['claimId'],account,'test',None)
        from gramsetu_city_commercial_ops_health_test import exercise_city_commercial_ops_health
        exercise_city_commercial_ops_health(db,dict(f,ops=ops),'REFUND_REVIEW')
    provider='rfnd_QA'+uuid4().hex;receipt='gr_'+sha256(str(ref).encode()).hexdigest()[:36]
    deny(bind,ref,w['claimId'],account,'test',provider,expected-1,receipt);assert one(bind,ref,w['claimId'],account,'test',provider,expected,receipt)['state']=='BOUND'
    observe='SELECT marketplace.commercial_gateway_record_evidence(%s,%s,%s,%s,%s,%s,%s,%s)'
    value={'providerPaymentId':pay,'providerOrderId':pr,'amountMinor':amount,'currency':'INR','providerState':'refunded' if expected==amount else 'captured','captured':True,'amountRefundedMinor':expected,'refundId':str(ref),'providerRefundId':provider,'refundMinor':expected,'refundCurrency':'INR','refundState':'processed'}
    bad=dict(value,refundMinor=expected-1);deny(observe,account,'test','REFUND_QUERY','evt_'+uuid4().hex,digest('bad refund'),pid,order,Jsonb(bad))
    with db.transaction(force_rollback=True):
        over=dict(value,amountRefundedMinor=expected+100)
        if expected==amount:
            deny(observe,account,'test','REFUND_QUERY','evt_'+uuid4().hex,digest('unexpected provider refund total'),pid,order,Jsonb(over))
        else: assert one(observe,account,'test','REFUND_QUERY','evt_'+uuid4().hex,digest('unexpected provider refund total'),pid,order,Jsonb(over))['result']=='REVIEW'
        assert one('SELECT count(*) FROM marketplace.commercial_refund_journal WHERE refund_id=%s',ref)==0
    event='evt_'+uuid4().hex;args=(account,'test','REFUND_QUERY',event,digest('verified mock refund'),pid,order,Jsonb(value))
    assert one(observe,*args)['result']=='COMMITTED';assert one(observe,*args)['result']=='DUPLICATE';assert one(finalize,ref,account,'test') is True;assert one(finalize,ref,account,'test') is True
    assert one("SELECT payment_status FROM marketplace.payments WHERE id=%s",pid)==('REFUNDED' if expected==amount else 'PARTIALLY_REFUNDED')
    assert one("SELECT refund_status FROM marketplace.refunds WHERE id=%s",ref)=='REFUNDED'
    assert one("SELECT return_status FROM marketplace.returns WHERE id=%s",ret)=='CLOSED'
    assert one("SELECT count(*) FROM marketplace.commercial_refund_journal WHERE refund_id=%s AND amount_minor=%s",ref,expected)==1
    assert one("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",lot)==0
    if expected==amount:
        deny(calc,order) # zero gross is not a positive bank credit allocation
    else:
        remaining=one(calc,order);assert remaining['refundedMinor']==expected and remaining['deliveryPayableMinor']==600 and remaining['sellerPayableMinor']==0 and remaining['merchantServicePayableMinor']==100
        residual=amount-expected;utr=digest('residual utr')
        packet=one("""INSERT INTO marketplace.city_commercial_settlement_review_packets(merchant_account_id,provider_settlement_ref,bank_account_sha,provider_report_sha,bank_statement_sha,bank_line_sha,provider_utr_sha,bank_utr_sha,net_minor,bank_credit_minor,period_closed_at,bank_credit_at,lines,finance_actor,ops_actor,private_evidence_reference,evidence_sha,reviewed_at,valid_until)
          VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 hour') RETURNING id""",merchant,'setl_QA'+uuid4().hex,ct['bank'],digest('provider'),digest('bank'),digest('line'),utr,utr,residual,residual,Jsonb([{'orderId':str(order),'providerPaymentId':pay,'providerFeeMinor':0,'providerFeeTaxMinor':0}]),fin,ops,uuid4(),digest('finance residual'))
        actor(fin);batch=one("SELECT marketplace.prepare_my_city_commercial_settlement_packet(%s,'test',true)",packet);trusted()
        run("INSERT INTO marketplace.city_commercial_settlement_ops_review_packets(batch_id,ops_actor,private_evidence_reference,independent_evidence_sha,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 hour')",batch,ops,uuid4(),digest('independent residual'))
        actor(ops);assert one("SELECT marketplace.confirm_my_city_commercial_settlement_packet(%s,'test',true)",packet)==batch;trusted()
        assert one("SELECT sum(CASE WHEN side='DEBIT' THEN amount_minor ELSE -amount_minor END) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s",batch)==0
        assert one("SELECT sum(amount_minor) FROM marketplace.city_commercial_settlement_postings WHERE batch_id=%s AND account='DELIVERY_PARTNER_PAYABLE'",batch)==600
        assert one("SELECT marketplace.city_commercial_settlement_allocation_current(%s)",order) is True
    actor(buyer);view=one('SELECT marketplace.read_my_city_commercial_home_return(%s)',order);assert view['refundStatus']=='REFUNDED' and view['refundAmountMinor']==expected;trusted()
    print('PASS scoped home return queue/typed private evidence packets' if packet_mode else 'PASS home return at actual source center:')
    print('PASS home return at actual source center: independent review/receipt, quarantined ownership, dual exact Finance/Ops refund, canonical verified mock provider journal and residual delivery allocation; no real payment/refund')
