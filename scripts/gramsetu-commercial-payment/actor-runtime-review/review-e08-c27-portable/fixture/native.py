"""Exact native center cash fixture with current component actions delivered over stdio."""
from pathlib import Path
from hashlib import sha256
from uuid import UUID
from contextlib import redirect_stdout
import sys,json,types
P=Path(__file__).resolve().parent
cash_scope={}
for folder in [P.parent/'increment-0219',P.parent/'increment-0215-0217',P.parent/'increment-0213-0214',P.parent]:
    sys.path.append(str(folder))
from review_bridge import DB
def pinned(p,digest):
    data=p.read_bytes();assert sha256(data).hexdigest()==digest,p.name
    return data.decode()
cash=P.parent/'increment-0213-0214/gramsetu_city_commercial_center_cash_packet_test.py'
body=pinned(cash,'af6f3efcd41e425d6982e2a1ff3f3fdb4eb665fb9dbaf361579a058f83313ed0')
p=P.parent/'increment-0219/gramsetu_city_commercial_franchise_owned_retail_test.py'
franchise=pinned(p,'d7959dbafdd74514444c456541b5925aa1609f33de37f0b144c5173aa1f0f13f')
pinned(P.parent/'increment-0219/gramsetu_city_commercial_center_cash_release_test.py','889e6f720681c805cbf152030e82b749352f76c6b28549ef293bf0ddfea0a00d')
pinned(P.parent/'0210-local-db-adapter.mjs','30397a3c678e0fbc47abd5693788983213917e05d48196258888461e2d2b6920')
def emit(value):print(json.dumps(value,default=str,ensure_ascii=False),file=sys.__stdout__,flush=True)
def req(db,actor,name,args=None):
    while True:
        v=json.loads(sys.stdin.readline())
        if v.get('op')=='verify_scope':
            assert set(v)=={'op','actor','role','scope','binding'} and v['actor']==str(actor) and v['role'] in cash_scope['actors'] and cash_scope['actors'][v['role']]==str(actor)
            scope=v['scope']; assert all(scope[k]==val for k,val in cash_scope.items())
            assert scope['sourceSha']=='cc3942140b6db5a7e3d21ecbd44c70d0f001161e' and scope['mode']=='test' and scope['amountMinor']==3000
            guard(db,actor);db.execute('RESET ROLE')
            try:
                ok=one(db,"""SELECT EXISTS(SELECT 1 FROM marketplace.city_commercial_checkout_orders c
                    JOIN marketplace.city_commercial_center_cash_authorizations a ON a.id=%s AND a.offer_scope_id=c.offer_scope_id AND a.pickup_approval_id=c.pickup_approval_id
                    JOIN marketplace.customer_profiles cp ON cp.id=c.customer_profile_id
                    JOIN marketplace.organisation_members cm ON cm.id=a.collector_member_id AND cm.membership_status='ACTIVE'
                    JOIN marketplace.organisation_members rm ON rm.id=a.receiver_member_id AND rm.membership_status='ACTIVE'
                    WHERE c.order_id=%s AND c.offer_scope_id=%s AND c.mode='test' AND c.amount_minor=3000
                    AND a.enabled AND a.revoked_at IS NULL AND a.valid_until>clock_timestamp()
                    AND cp.user_id=%s AND cm.user_id=%s AND rm.user_id=%s AND a.finance_reviewer_id=%s
                    AND EXISTS(SELECT 1 FROM marketplace.platform_roles WHERE user_id=a.finance_reviewer_id AND platform_role='FINANCE' AND revoked_at IS NULL))""",
                    UUID(scope['authorizationId']),UUID(scope['orderId']),UUID(scope['offerScopeId']),*[UUID(scope['actors'][r]) for r in ('BUYER','COLLECTED','COUNTED','FINANCE')])
            finally:db.execute('SET LOCAL ROLE authenticated')
            guard(db,actor);emit({'scopeCurrent':bool(ok)});continue
        assert set(v)=={'actor','name','args'} and v['actor']==str(actor) and v['name']==name
        if args is not None:assert v['args']==args
        return v['args']
def one(db,s,*a):return db.execute(s,a).fetchone()[0]
def guard(db,actor):
    assert one(db,'SELECT current_user')=='authenticated'
    assert one(db,"SELECT current_setting('request.jwt.claim.sub',true)::uuid")==actor
    assert one(db,"SELECT current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$'")
def queue(db,actor,role):
    guard(db,actor);req(db,actor,'list_my_city_commercial_center_cash_work',{'p_role':role,'p_limit':20})
    v=one(db,'SELECT marketplace.list_my_city_commercial_center_cash_work(%s,20)',role)
    assert v['test_only'] and v['actor_id']==str(actor) and v['role']==role
    emit({'value':v})
    return v
def ui_action(db,actor,role,method,order,resource,expected_amount,observed=None):
    from uuid import uuid4
    guard(db,actor);db.execute('RESET ROLE')
    emit({'stage':dict(actor=str(actor),role=role,method=method,order=str(order),resource=str(resource),amountMinor=expected_amount,observedMinor=observed,scope=cash_scope)})
    return drive(db,actor,role,method,order,resource)
def drive(db,actor,role,method,order,resource):
    global active_binding
    result=None;actions=0;readbacks=0
    while True:
        v=json.loads(sys.stdin.readline())
        if v['op']=='admit':
            scope=v['scope']; active_binding=v['binding'];assert all(scope[k]==val for k,val in cash_scope.items())
            assert scope['sourceSha']=='c27ff918b2b34c17dae3c031d73fb3840ea9b86b' and scope['mode']=='test' and scope['amountMinor']==3000
            from datetime import datetime,timezone
            db.execute("""INSERT INTO gramsetu_e08_cash_review.gates(binding,source_sha,order_id,grant_id,offer_scope_id,amount_minor,buyer_id,collector_id,receiver_id,finance_id,issued_at,expires_at) VALUES(%s,%s,%s,%s,%s,3000,%s,%s,%s,%s,%s,%s) ON CONFLICT(binding) DO NOTHING""",(active_binding,scope['sourceSha'],order,UUID(scope['authorizationId']),UUID(scope['offerScopeId']),*[UUID(scope['actors'][r]) for r in ('BUYER','COLLECTED','COUNTED','FINANCE')],*[datetime.fromtimestamp(scope[k]/1000,timezone.utc).isoformat() for k in ('issuedAt','expiresAt')]))
            emit({'admitted':True});continue
        if v['op']=='done':
            assert actions==(0 if method=='receipt' else 1)
            if role=='BUYER' and method!='receipt':assert readbacks==1
            break
        assert v['op']=='dispatch' and v['args'][0]==active_binding and v['args'][1]==str(actor)
        binding,uid,op,res,rq,confirmed=v['args']
        assert op in ('AUTHORIZE','LIST','READBACK','RECEIPT' if method=='receipt' else 'CHOOSE' if role=='BUYER' else 'APPLY')
        if op in ('CHOOSE','APPLY'):assert res==str(resource) and confirmed is True;actions+=1
        if op=='READBACK':readbacks+=1
        if op=='RECEIPT':assert res==str(order)
        val=one(db,"SELECT gramsetu_e08_cash_review.dispatch(%s,%s,%s,%s,%s,%s)",binding,actor,op,res,rq,confirmed)
        if op in ('CHOOSE','APPLY'):
            assert val['status']=='COMMITTED';result=val['value']
            assert one(db,"SELECT count(*) FROM gramsetu_e08_cash_review.dispatch_receipts WHERE binding=%s AND actor=%s AND request_id=%s",binding,actor,rq)==1
        if op=='READBACK':assert val['status']=='COMMITTED' and val['value']==result
        if op=='RECEIPT':assert val['test_only'] and not val['real_cash'] and not val['payout_created']
        emit({'value':val})
    db.execute('SET LOCAL ROLE authenticated');guard(db,actor)
    print('PASS typed browser fixture one mutation, role '+role+' / '+method,file=sys.stderr)
    return result
def ui_receipt(db,buyer,order):
    guard(db,buyer);db.execute('RESET ROLE')
    emit({'stage':dict(actor=str(buyer),role='BUYER',method='receipt',order=str(order),resource=str(order),amountMinor=3000,scope=cash_scope)})
    drive(db,buyer,'BUYER','receipt',order,order)
active_binding=None
# Replace positive exact fixture actions only, preserve all earlier negative,
# mismatch, source/stock and payment-method admission tests.
for old,new in [
 ("    actor(buyer);one(choose,o,grant,uuid4());trusted()", "    actor(buyer);ui_action(db,buyer,'BUYER','choose_my_city_commercial_center_cash',o,grant,3000);trusted()"),
 ("            p=packet(stage,who,2900);actor(who);v=one(apply,p,uuid4());trusted()", "            p=packet(stage,who,2900);actor(who);v=ui_action(db,who,stage,'apply_my_city_commercial_center_cash_packet',o,p,3000,2900);trusted()"),
 ("    actor(counter);one(apply,p,uuid4());trusted()", "    actor(counter);ui_action(db,counter,'COLLECTED','apply_my_city_commercial_center_cash_packet',o,p,3000,3000);trusted()"),
 ("    p=packet('COUNTED',receiver,3000);actor(receiver);one(apply,p,uuid4());trusted();assert not one(ready,o)", "    p=packet('COUNTED',receiver,3000);actor(receiver);ui_action(db,receiver,'COUNTED','apply_my_city_commercial_center_cash_packet',o,p,3000,3000);trusted();assert not one(ready,o)"),
 ("    p=packet('FINANCE',finance,3000);actor(finance);one(apply,p,uuid4());trusted();assert one(ready,o)", "    p=packet('FINANCE',finance,3000);actor(finance);ui_action(db,finance,'FINANCE','apply_my_city_commercial_center_cash_packet',o,p,3000,3000);trusted();assert one(ready,o)"),
 ("    exercise_city_commercial_cash_liability_receipt(db,f,prepared)", "    exercise_city_commercial_cash_liability_receipt(db,f,prepared)\n    actor(buyer);ui_receipt(db,buyer,o);trusted()")
]:
    assert body.count(old)==1,old
    body=body.replace(old,new)
body=body.replace("    prepared=prepare_city_commercial_cash_release_contract(db,f,rm)", "    prepared=prepare_city_commercial_cash_release_contract(db,f,rm)\n    cash_scope.update(orderId=str(o),offerScopeId=str(scope),authorizationId=str(grant),actors=dict(BUYER=str(buyer),COLLECTED=str(counter),COUNTED=str(receiver),FINANCE=str(finance)))")
body=body.replace("        assert v['stage']=='FINANCE_DISCREPANCY' and not one(ready,o)", "        assert v['stage']=='FINANCE_DISCREPANCY' and not one(ready,o)\n        exercise_shift_review(db,o,finance,ops,receiver,deny,ready,f,grant)")
def exercise_shift_review(db,o,finance,ops,receiver,deny,ready,f,grant):
    from uuid import uuid4
    event=one(db,"SELECT payment_event_id FROM marketplace.city_commercial_center_cash_journal WHERE order_id=%s AND event_type='FINANCE_DISCREPANCY'",o); close=uuid4()
    db.execute("INSERT INTO gramsetu_e08_cash_review.closes(id,order_id,finance_event_id,expected_minor,observed_minor,finance_id,ops_id,review_sha) VALUES(%s,%s,%s,3000,2900,%s,%s,%s)",(close,o,event,finance,ops,'a'*64))
    stmt="INSERT INTO gramsetu_e08_cash_review.corrections(close_id,counted_after_minor,receiver_id,finance_id,ops_id,correction_sha) VALUES(%s,%s,%s,%s,%s,%s)"
    deny('55000',stmt,close,2950,receiver,finance,ops,'b'*64)
    db.execute(stmt,(close,3000,receiver,finance,ops,'b'*64))
    deny('55000',"UPDATE gramsetu_e08_cash_review.closes SET observed_minor=3000 WHERE id=%s",close)
    deny('55000',"INSERT INTO gramsetu_e08_cash_review.retests(close_id,new_order_id,finance_event_id,finance_id,ops_id,evidence_sha) VALUES(%s,%s,%s,%s,%s,%s)",close,o,event,finance,ops,'c'*64)
    assert not one(db,ready,o) and one(db,"SELECT count(*) FROM gramsetu_e08_cash_review.retests WHERE close_id=%s",close)==0
    print("PASS E08 mismatch shift closes open exception, reviewed correction recorded, original frozen, same-order retest denied",file=sys.stderr)
    exercise_separate_cash_retest(db,o,close,f,grant,receiver,finance,ops,deny,ready)

def exercise_separate_cash_retest(db,old,close,f,grant,receiver,finance,ops,deny,ready):
    # Separate actual accepted inbound stock and canonical quote/order under
    # same reviewed TEST source/site. Never rewrite the original discrepancy.
    from uuid import uuid4
    import secrets
    from review_local_errors import Jsonb
    def digest(x):return sha256(('QA retest '+x+str(uuid4())).encode()).hexdigest()
    def actor(uid):
        db.execute('RESET ROLE');db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(uid),));db.execute('SET LOCAL ROLE authenticated')
    def trusted():db.execute('RESET ROLE')
    listing,ss,fs,route,stock_receiver,verifier,supply,scope,seller,buyer,counter=(f[x] for x in ('retest_listing','retest_source','retest_site','retest_route','retest_stock_receiver','retest_verifier','retest_supply','scope','seller_actor','buyer','counter_actor'))
    receipt,shipment,inspection=uuid4(),uuid4(),uuid4()
    pkt="INSERT INTO marketplace.city_commercial_inbound_packets(id,receipt_id,listing_id,location_id,shipment_ref,actor_id,approved_by,mode,operation,counted,accepted,evidence_sha256,evidence_reference,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,'test',%s,1,%s,%s,%s,clock_timestamp()+interval '1 hour')"
    db.execute(pkt,(receipt,receipt,listing,ss,shipment,seller,ops,'RECEIVE',None,digest('inbound'),uuid4()))
    actor(seller);one(db,"SELECT marketplace.receive_city_commercial_source_inventory(%s,%s,%s,%s,1,true)",listing,ss,receipt,shipment);trusted()
    db.execute(pkt,(inspection,receipt,listing,ss,shipment,verifier,ops,'INSPECT',1,digest('inspection'),uuid4()))
    actor(verifier);r=one(db,"SELECT marketplace.inspect_city_commercial_source_inventory(%s,%s,1,1,true)",receipt,inspection);trusted();lot=UUID(r['accepted_lot_id'])
    transfer=uuid4();actor(seller);one(db,"SELECT marketplace.dispatch_city_inventory_custody(%s,%s,%s,1,%s,true)",transfer,route,lot,digest('dispatch'));actor(stock_receiver);one(db,"SELECT marketplace.receive_city_inventory_custody(%s,1,true,%s,true)",transfer,digest('receive'));trusted()
    newlot=one(db,"SELECT destination_lot_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s",transfer)
    db.execute("INSERT INTO marketplace.city_commercial_lot_evidence(lot_id,origin_supply_link_id,transfer_id,inspection_evidence_sha256,verified_by,approved_by,verified_at,approved_at) VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp())",(newlot,supply,transfer,digest('destination inspection'),verifier,ops))
    slot=one(db,"INSERT INTO marketplace.assisted_pickup_slots(pickup_location_id,opens_at,closes_at,capacity,remaining_capacity) VALUES(%s,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '10 minutes',1,1) RETURNING id",fs)
    raw=secrets.token_hex(32);actor(buyer);quote=one(db,"SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)",scope,slot)
    assert quote['total_minor']==3000
    order=one(db,"SELECT marketplace.submit_my_city_commercial_pickup(%s,%s,%s,1,%s,%s,true)",uuid4(),scope,slot,Jsonb(quote),sha256(raw.encode()).hexdigest())
    assert order!=old
    actor(seller);one(db,"SELECT marketplace.accept_city_commercial_pickup_order(%s,%s,true)",order,uuid4())
    actor(buyer);one(db,"SELECT marketplace.choose_my_city_commercial_center_cash(%s,%s,%s,true)",order,grant,uuid4());trusted()
    for stage,who in [('COLLECTED',counter),('COUNTED',receiver),('FINANCE',finance)]:
        packet=one(db,"INSERT INTO marketplace.city_commercial_center_cash_review_packets(order_id,stage,expected_actor,observed_minor,evidence_sha256,private_evidence_reference,independent_reviewer_id,reviewed_at,expires_at) VALUES(%s,%s,%s,3000,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '10 minutes') RETURNING id",order,stage,who,digest(stage),uuid4(),ops)
        actor(who);one(db,"SELECT marketplace.apply_my_city_commercial_center_cash_packet(%s,%s,true)",packet,uuid4());trusted()
    event=one(db,"SELECT payment_event_id FROM marketplace.city_commercial_center_cash_journal WHERE order_id=%s AND event_type='FINANCE_MATCHED'",order)
    db.execute("INSERT INTO gramsetu_e08_cash_review.retests(close_id,new_order_id,finance_event_id,finance_id,ops_id,evidence_sha) VALUES(%s,%s,%s,%s,%s,%s)",(close,order,event,finance,ops,digest('independent retest')))
    assert one(db,ready,order) and not one(db,ready,old)
    assert one(db,"SELECT count(*) FROM gramsetu_e08_cash_review.retests WHERE close_id=%s",close)==1
    assert one(db,"SELECT observed_minor FROM gramsetu_e08_cash_review.closes WHERE id=%s",close)==2900
    assert one(db,"SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id IN(SELECT payment_id FROM marketplace.city_commercial_center_cash_orders WHERE order_id IN(%s,%s))",old,order)==0
    print('PASS E08 separate actual source intake→custody→new quote/order→explicit TEST cash→dual count/Finance match→retest evidence; original mismatch frozen',file=sys.stderr)

body=body.replace("native actor sequence (browser not run)","native actor sequence (controlled exact UI actions drove positive fixture calls)")
module=types.ModuleType('gramsetu_city_commercial_center_cash_packet_test')
module.__file__=str(cash);module.__dict__.update(ui_action=ui_action,ui_receipt=ui_receipt,cash_scope=cash_scope,exercise_shift_review=exercise_shift_review)
exec(compile(body,'pinned-canonical-cash-ui-fixture','exec'),module.__dict__)
sys.modules[module.__name__]=module
# Exact 0219 source, all native role/merchant/stock/quote tests retained.
franchise=franchise.replace('raw=secrets_by_order[str(order_s)]))','raw=secrets_by_order[str(order_s)],retest_listing=listing,retest_source=ss,retest_site=fs,retest_route=route_transfer,retest_stock_receiver=receiver,retest_verifier=verifier,retest_supply=supply))')
franchise=franchise.replace('            exercise_city_commercial_home_quote(db,dict(buyer=buyer,other=other,customer=customer,verifier=verifier,ops=ops,source_site=fs,offer=scope,lot=lot,foreign_lot=child,retail_offer=scope_f))','            print("SKIP unrelated HOME regression in focused E08 browser; prior exact native evidence retained")')
namespace={};exec(compile(franchise,str(p),'exec'),namespace)
db=DB()
try:
    with redirect_stdout(sys.stderr):
        namespace['exercise_city_commercial_franchise_owned_retail'](db)
        assert one(db,'SELECT count(*) FROM marketplace.orders')==0
        assert one(db,'SELECT count(*) FROM marketplace.payments')==0
        assert one(db,'SELECT count(*) FROM marketplace.city_commercial_center_cash_journal')==0
        assert one(db,'SELECT count(*) FROM marketplace.city_commercial_center_cash_packet_applications')==0
        assert not one(db,'SELECT gramsetu_ops_private.reviewed_wiring()')
    emit({'done':True,'rolledBack':True})
finally:db.close()
