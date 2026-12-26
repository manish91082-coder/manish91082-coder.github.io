"""Same browser-enrolled actors and accepted SKU through exact scoped TEST commerce.
No real money/provider/host. The previously accepted catalogue remains non-sale-ready;
the separately reviewed synthetic offer is limited to one exact slot and lot.
"""
from uuid import UUID,uuid4
import hashlib,hmac,time,secrets
from review_local_errors import DBError,Jsonb

def exercise(n,cat,actors,eids):
    db=n['db'];v=n['val'];admin=n['admin'];rpc=n['rpc'];grant=n['grant'];issue=n['issue'];digest=n['digest'];canon=n['jsoncanon']
    admin();assert cat.lot and cat.pub and cat.details
    buyer,seller,counter,foreign,ver,ops=[actors[k] for k in ('BUYER','SELLER','FRANCHISE','OUTSIDER','VERIFIER','OPS')]
    receiver=actors['DISTRIBUTOR'];assert len({buyer,seller,counter,receiver,foreign,ver,ops,n['independent_v'],n['independent_o']})==9
    for r in ('BUYER','SELLER','PRODUCER','FRANCHISE','DISTRIBUTOR'):
        assert v('SELECT count(*) FROM marketplace.city_commercial_actor_activations WHERE enrollment_id=%s AND actor_user_id=%s AND role=%s AND marketplace.city_commercial_actor_activation_is_current(id)',eids[r],actors[r],r)==1
    seller_org,loc=cat.details['seller'],cat.details['location'];sku,listing=cat.pub['sku_id'],cat.pub['listing_id'];accepted=cat.lot
    fr,fs,partner=db.execute("SELECT organisation_id,inventory_location_id,partner_profile_id FROM marketplace.city_commercial_actor_activations WHERE enrollment_id=%s AND actor_user_id=%s AND role='FRANCHISE'",(eids['FRANCHISE'],counter)).fetchone()
    sm=v("SELECT id FROM marketplace.organisation_members WHERE organisation_id=%s AND user_id=%s AND membership_status='ACTIVE'",seller_org,seller)
    cm=v("SELECT id FROM marketplace.organisation_members WHERE organisation_id=%s AND user_id=%s AND membership_status='ACTIVE'",fr,counter)
    assert sm and cm and seller_org!=fr and loc!=fs and partner
    # Independently approved exact local synthetic inventory operator assignment
    # follows the historical custody fixture, never substitutes partner activation.
    # The existing browser-enrolled DISTRIBUTOR remains a distinct actor and
    # franchise counter's PARTNER_OPERATOR membership is unchanged.
    assert v("SELECT member_role FROM marketplace.organisation_members WHERE id=%s",cm)=='PARTNER_OPERATOR'
    assert cat.pub['sale_ready'] is False and v('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',accepted)==3
    # Exact independently reviewed custody transfer; no title inference.
    DSP,RCV=n['DSP'],n['RCV'];transfer=uuid4()
    route=v("INSERT INTO marketplace.inventory_transfer_routes(stock_owner_id,product_sku_id,source_location_id,destination_location_id,authorisation_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",seller_org,sku,loc,fs)
    for member,direction in [(sm,'DISPATCH')]:
        db.execute("INSERT INTO marketplace.city_inventory_custody_authorizations(route_id,organisation_member_id,direction,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",(route,member,direction,digest('joined custody '+direction)))
    def packet(user,op,intact,evidence):
        return v("INSERT INTO gramsetu_ops_private.custody_packet_reviews(operation,actor_id,transfer_id,route_id,source_lot_id,quantity,intact,evidence_sha256,evidence_reference,independent_reviewer_id,independent_approver_id,valid_until) VALUES(%s,%s,%s,%s,%s,1,%s,%s,%s,%s,%s,clock_timestamp()+interval '1 hour') RETURNING id",op,user,transfer,route,accepted,intact,evidence,uuid4(),n['independent_v'],n['independent_o'])
    dis=dict(p_transfer_id=transfer,p_route_id=route,p_source_lot_id=accepted,p_quantity=1,p_confirmed=True)
    rpc(seller,DSP,'dispatch_city_inventory_custody',dis,policy=accepted,aux=route,error=('42501',))
    e=digest('joined independent dispatch');g=grant(seller,DSP,'dispatch_city_inventory_custody',dis,policy=accepted,aux=route,evidence=e);h=issue(g,packet(seller,'dispatch_city_inventory_custody',None,e))
    assert rpc(seller,DSP,'resolve_my_reviewed_packet_action',{'p_handle':h})['status']=='PENDING'
    res=rpc(seller,DSP,'dispatch_city_inventory_custody',dis,policy=accepted,aux=route,gid=g);assert res['status']=='DISPATCHED'
    rec=dict(p_transfer_id=transfer,p_received_quantity=1,p_received_intact=True,p_confirmed=True)
    # Even an exact signed review packet does not empower PARTNER_OPERATOR
    # to receive custody; deliberately invalid synthetic authorization rolled back.
    with db.transaction(force_rollback=True):
        db.execute("INSERT INTO marketplace.city_inventory_custody_authorizations(route_id,organisation_member_id,direction,approval_evidence_sha256,valid_until) VALUES(%s,%s,'RECEIVE',%s,clock_timestamp()+interval '1 day')",(route,cm,digest('negative counter scope')))
        bad_e=digest('negative counter review');bad_g=grant(counter,RCV,'receive_city_inventory_custody',rec,evidence=bad_e);issue(bad_g,packet(counter,'receive_city_inventory_custody',True,bad_e))
        rpc(counter,RCV,'receive_city_inventory_custody',rec,gid=bad_g,error=('42501',))
        assert v('SELECT count(*) FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s',transfer)==0
    assert v('SELECT count(*) FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s',transfer)==0
    print('PASS exact signed PARTNER_OPERATOR custody receive denial before separate synthetic appointment',flush=True)
    im=v("INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'INVENTORY_OPERATOR','ACTIVE') RETURNING id",fr,receiver)
    db.execute("INSERT INTO marketplace.city_inventory_custody_authorizations(route_id,organisation_member_id,direction,approval_evidence_sha256,valid_until) VALUES(%s,%s,'RECEIVE',%s,clock_timestamp()+interval '1 day')",(route,im,digest('joined independent receiver appointment')))
    e=digest('joined independent receive');g=grant(receiver,RCV,'receive_city_inventory_custody',rec,evidence=e);h=issue(g,packet(receiver,'receive_city_inventory_custody',True,e))
    rpc(seller,RCV,'receive_city_inventory_custody',rec,error=('42501',))
    rpc(counter,RCV,'receive_city_inventory_custody',rec,error=('42501',))
    r=rpc(receiver,RCV,'receive_city_inventory_custody',rec,gid=g);assert r['status']=='AVAILABLE'
    dest=v('SELECT destination_lot_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s',transfer)
    assert v('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',dest)==1 and v('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',accepted)==2
    assert UUID(str(sku))==v('SELECT product_sku_id FROM marketplace.inventory_lots WHERE id=%s',dest)
    print('PASS joined same accepted SKU transferred 1 unit to same browser-enrolled franchise site through separately appointed browser-enrolled distributor inventory operator, not franchise counter; source2 site1',flush=True)
    # Bind exact pre-signed IDs; TEST-only policy and no real merchant claim.
    scope,slot,merchant,account=[n[k] for k in ('offer_id','slot_id','merchant_id','account')]
    supply=cat.pub['source_link_id'] if 'source_link_id' in cat.pub else v('SELECT source_link_id FROM marketplace.city_commercial_catalogue_publications WHERE draft_id=%s',cat.draft)
    pickup=v("INSERT INTO marketplace.partner_pickup_site_approvals(seller_organisation_id,product_sku_id,pickup_location_id,pickup_partner_id,approval_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",seller_org,sku,fs,partner)
    area=v("INSERT INTO marketplace.service_areas(organisation_id,partner_profile_id,state,district,pincode,service_status,daily_capacity) VALUES(%s,%s,'Madhya Pradesh','Ujjain','456001','ACTIVE',10) RETURNING id",fr,partner)
    route=v("INSERT INTO marketplace.fulfilment_routes(inventory_location_id,service_area_id,route_status,distance_m,eta_minutes,is_local_route,packaging_verified) VALUES(%s,%s,'VERIFIED',100,5,true,true) RETURNING id",fs,area)
    db.execute("INSERT INTO marketplace.assisted_pickup_slots(id,pickup_location_id,opens_at,closes_at,capacity,remaining_capacity) VALUES(%s,%s,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 hour',1,1)",(slot,fs))
    db.execute("INSERT INTO marketplace.commercial_merchant_accounts(id,provider,mode,provider_account_id,agreement_sha256,verified_by,approved_by,verified_at,approved_at,sales_enabled,verification_enabled) VALUES(%s,'RAZORPAY','test',%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),true,true)",(merchant,account,digest('mock synthetic merchant no actual account'),ver,ops))
    ms=v("INSERT INTO marketplace.commercial_merchant_seller_scopes(merchant_account_id,seller_organisation_id,agreement_sha256,verified_by,approved_by,verified_at,approved_at,active) VALUES(%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp(),true) RETURNING id",merchant,seller_org,digest('mock synthetic merchant seller'),ver,ops)
    terms=digest('joined synthetic offer returns')
    db.execute("""INSERT INTO marketplace.city_commercial_offer_scopes(id,listing_id,origin_supply_link_id,pickup_approval_id,route_id,merchant_scope_id,counter_member_id,mode,revision,category_class,pincode,terms_sha256,approval_evidence_sha256,required_compliance_types,required_accepted_types,unit_price_minor,tax_per_unit_minor,pickup_fee_minor,max_quantity,verified_by,approved_by,verified_at,approved_at,valid_until,sales_enabled,fulfilment_enabled) VALUES(%s,%s,%s,%s,%s,%s,%s,'test',1,'MP_ART_HANDLOOM','456001',%s,%s,ARRAY['QA_ART'],ARRAY['QA_ART'],2500,0,500,1,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day',false,false)""",(scope,listing,supply,pickup,route,ms,cm,terms,digest('joined scope independent review'),ver,ops))
    assert v('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',scope) is False
    db.execute('UPDATE marketplace.city_commercial_offer_scopes SET sales_enabled=true,fulfilment_enabled=true WHERE id=%s',(scope,))
    assert v('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',scope) is False
    db.execute("INSERT INTO marketplace.city_commercial_lot_evidence(lot_id,origin_supply_link_id,transfer_id,inspection_evidence_sha256,verified_by,approved_by,verified_at,approved_at) VALUES(%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp())",(dest,supply,transfer,digest('joined destination inspection'),ver,ops))
    assert v('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',scope) is True
    db.execute("INSERT INTO marketplace.city_commercial_return_policies(offer_scope_id,terms_sha256,general_days,wrong_damaged_days,return_collection_fee_minor,pickup_fee_refund_rule,approval_evidence_sha256,verified_by,approved_by,verified_at,approved_at,valid_until) VALUES(%s,%s,3,7,0,'NONE',%s,%s,%s,clock_timestamp(),clock_timestamp(),clock_timestamp()+interval '1 day')",(scope,terms,digest('joined return policy'),ver,ops))
    keys=n['keys'];profile_sha=n['profile_sha'];CO,SELL=n['CO'],n['SELL']
    def sid(user):return digest('local verified synthetic subject '+str(user)+'|'+n['current_sessions'].get(str(user),'native-negative-only'))
    def core(user,lane,name,args,kind,rid=None,denied=False):
        admin()
        for k in ['actor','session_sha','route','resource_kind','resource','args_sha','expiry','proof']:db.execute("SELECT set_config(%s,'',true)",('gramsetu.live_'+k,))
        db.execute('SAVEPOINT core')
        try:
            db.execute('SET SESSION AUTHORIZATION '+lane);ch=v('SELECT gramsetu_actor_runtime.challenge()');assert ch['test_profile_sha256']==profile_sha
            ad=digest(canon(args));exp=int(time.time())+15;ss=sid(user)
            parts=['GS-TEST-CORE-ACTOR-v1',profile_sha,ch['deployment_id'],ch['project'],ch['branch'],ch['database'],ch['release_id'],ch['lane'],ch['key_id'],ch['transport_review_sha256'],ch['role_review_sha256'],ch['allowlist_sha256'],ch['xid'],str(ch['pid']),ss,str(user),name,kind,str(rid) if rid else '-',ad,str(exp)]
            mac=hmac.new(keys[lane],'|'.join(parts).encode(),hashlib.sha256).hexdigest()
            assert v('SELECT gramsetu_actor_runtime.bind_actor(%s,%s,%s,%s,%s::uuid,%s,%s,%s)',user,ss,name,kind,rid,ad,exp,mac)==user
            result=v('SELECT gramsetu_actor_runtime.'+name+'('+','.join(k+' => %s' for k in args)+')',*[Jsonb(x) if isinstance(x,(dict,list)) else x for x in args.values()])
            assert v('SELECT gramsetu_actor_runtime.confirm_actor()')==user and not denied
            admin();db.execute('RELEASE SAVEPOINT core');return result
        except DBError as e:
            db.execute('ROLLBACK TO SAVEPOINT core');db.execute('RELEASE SAVEPOINT core');admin()
            if not denied:raise
            assert e.sqlstate in ('42501','P0002','22023')
    quote=core(buyer,CO,'read_my_city_commercial_pickup_quote',{'p_scope':scope,'p_slot':slot,'p_quantity':1},'offer',scope);assert quote['mode']=='test' and quote['total_minor']==3000
    core(buyer,CO,'read_my_city_commercial_pickup_quote',{'p_scope':uuid4(),'p_slot':slot,'p_quantity':1},'offer',uuid4(),denied=True)
    secret=secrets.token_hex(32);req=dict(p_request_id=uuid4(),p_scope=scope,p_slot=slot,p_quantity=1,p_reviewed_quote=quote,p_proof_sha256=digest(secret),p_confirmed=True)
    order=core(buyer,CO,'submit_my_city_commercial_pickup',req,'offer',scope);assert core(buyer,CO,'submit_my_city_commercial_pickup',req,'offer',scope)==order
    assert v('SELECT r.inventory_lot_id FROM marketplace.city_commercial_checkout_orders c JOIN marketplace.stock_reservations r ON r.id=c.stock_reservation_id WHERE c.order_id=%s',order)==dest
    assert v('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',dest)==0
    assert v('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',slot)==0
    assert core(buyer,CO,'list_my_city_commercial_orders',{'p_limit':20},'scoped_list')[0]['order_id']==str(order)
    assert core(foreign,CO,'list_my_city_commercial_orders',{'p_limit':20},'scoped_list')==[]
    accept=dict(p_order_id=order,p_request_id=uuid4(),p_confirmed=True);core(foreign,SELL,'accept_city_commercial_pickup_order',accept,'order',order,denied=True)
    core(seller,SELL,'accept_city_commercial_pickup_order',accept,'order',order)
    assert v('SELECT count(*) FROM marketplace.city_commercial_seller_acceptances WHERE order_id=%s',order)==1
    print('PASS joined same browser-enrolled buyer ordered exact reviewed SKU at ₹30 in TEST, reserved exact destination stock, capacity once, owner read and seller acceptance',flush=True)
    # Genuine local native payment authorization, no actual provider. Private fixture
    # generates evidence; buyer never chooses provider state or amount.
    PAY=n['PAY'];pay_key=keys[PAY];pin=n['lane_pins'][PAY];manifest=n['manifest']
    assert v("SELECT gramsetu_payment_buyer_private.reviewed_wiring()") is False
    assert v("SELECT rolcanlogin FROM pg_roles WHERE rolname=%s",PAY) is False
    assert pin['allowlist_sha256']=='950a532962ad0769d65557cf2992dde8b8605aa5f06f23372401659a825b1cd6'
    db.execute("INSERT INTO gramsetu_payment_buyer_private.binding(lane,project_id,branch_id,database_name,deployment_id,source_sha,hostname,backend_binding_sha256,mode,test_offer_scope_id,provider_account_id,merchant_account_id,key_id,key_material,transport_review_sha256,role_review_sha256,allowlist_sha256,reviewer_id,approver_id,valid_from,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,'test',%s,%s,%s,%s,decode(%s,'hex'),%s,%s,%s,%s,%s,to_timestamp(%s),to_timestamp(%s))",(PAY,manifest['project'],manifest['branch'],manifest['database'],manifest['deployment_id'],manifest['source_sha'],'protected.example.invalid',manifest['backend_binding_sha256'],scope,account,merchant,pin['key_id'],pay_key.hex(),pin['transport_review_sha256'],pin['role_review_sha256'],pin['allowlist_sha256'],n['independent_v'],n['independent_o'],n['now'],n['until']))

    def proof(user,op,denied=False):
        admin();db.execute('SAVEPOINT payment_proof')
        try:
            db.execute('SET SESSION AUTHORIZATION '+PAY);ch=v('SELECT gramsetu_payment_buyer_runtime.challenge()');assert ch['test_profile_sha256']==profile_sha
            exp=int(time.time())+15;ss=sid(user)
            fields=['GS-PAYMENT-TEST-BUYER-v1',profile_sha,ch['deploymentId'],ch['project'],ch['branch'],ch['database'],ch['sourceSha'],ch['hostname'],ch['backendBindingSha256'],ch['releaseId'] or '-',ch['testOfferScopeId'] or '-',ch['mode'],ch['accountId'],ch['merchantId'],ch['lane'],ch['keyId'],ch['transportReviewSha256'],ch['roleReviewSha256'],ch['allowlistSha256'],ch['xid'],str(ch['pid']),ss,str(user),str(order),op,str(exp)]
            mac=hmac.new(pay_key,'|'.join(fields).encode(),'sha256').hexdigest()
            result=v('SELECT gramsetu_payment_buyer_runtime.authorize(%s,%s,%s,%s,%s,%s,%s,%s)',user,ss,order,op,'test',account,exp,mac)
            assert not denied and result=={'authorized':True,'provider':'RAZORPAY','mode':'test','accountId':account,'userId':str(user),'sessionSha256':ss,'orderId':str(order),'operation':op}
            admin();db.execute('RELEASE SAVEPOINT payment_proof');return result
        except DBError as e:
            db.execute('ROLLBACK TO SAVEPOINT payment_proof');db.execute('RELEASE SAVEPOINT payment_proof');admin()
            if not denied:raise
            assert e.sqlstate=='42501'
    def worker(sql,*args):
        admin();db.execute('SAVEPOINT worker_scope')
        try:
            db.execute('SET SESSION AUTHORIZATION gramsetu_commercial_payment_runtime');result=v(sql,*args);admin();db.execute('RELEASE SAVEPOINT worker_scope');return result
        except BaseException:
            db.execute('ROLLBACK TO SAVEPOINT worker_scope');db.execute('RELEASE SAVEPOINT worker_scope');admin();raise
    proof(foreign,'START',True);proof(buyer,'START')
    c=worker('SELECT gramsetu_payment_runtime.claim_intent(%s,%s,%s,%s)',buyer,order,account,'test');assert c['state']=='CLAIMED'
    pid,claim=UUID(c['paymentId']),UUID(c['claimId']);po='order_QA'+uuid4().hex[:12];pp='pay_QA'+uuid4().hex[:12]
    worker('SELECT gramsetu_payment_runtime.complete_intent(%s,%s,%s,%s,%s,%s,%s)',pid,claim,account,'test',po,'created','gs_'+hashlib.sha256(str(pid).encode()).hexdigest()[:36])
    proof(foreign,'VERIFY',True);proof(buyer,'VERIFY')
    evidence={'providerPaymentId':pp,'providerOrderId':po,'amountMinor':3000,'currency':'INR','providerState':'captured','captured':True,'amountRefundedMinor':0,'captureCandidate':False}
    event='evt_'+uuid4().hex
    res=worker('SELECT gramsetu_payment_runtime.record_evidence(%s,%s,%s,%s,%s,%s,%s,%s)',account,'test','PAYMENT_FETCH',event,digest('joined mock capture'),pid,order,Jsonb(evidence));assert res['result']=='COMMITTED'
    proof(buyer,'STATUS');worker('SELECT gramsetu_payment_runtime.buyer_status(%s,%s,%s,%s)',buyer,order,account,'test')
    assert v('SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=%s AND amount_minor=3000 AND currency=\'INR\'',pid)==1
    assert v('SELECT count(*) FROM marketplace.payments WHERE order_id=%s',order)==1
    print('PASS joined actual signed TEST preflight and canonical worker ₹30 synthetic capture; other actor START/VERIFY denied; no external provider',flush=True)
    AB,AS,AC=n['AB'],n['AS'],n['AC']
    def care(user,lane,name,args,evidence=None,denied=False):
        g=grant(user,lane,name,args,policy=scope,evidence=evidence)
        return rpc(user,lane,name,args,gid=g,error=('42501',) if denied else None)
    for member,operation in [(sm,'PACK'),(cm,'HANDOVER')]:
        db.execute("INSERT INTO marketplace.city_commercial_pickup_staff_authorizations(pickup_approval_id,organisation_member_id,operation,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",(pickup,member,operation,digest('joined '+operation)))
    rows=care(seller,AS,'list_my_city_commercial_operations_work',{'p_operation':'PACK','p_limit':20});assert rows['mode']=='test' and any(x['order_id']==str(order) for x in rows['rows'])
    pack=dict(p_order_id=order,p_request_id=uuid4(),p_confirmed=True)
    care(foreign,AS,'pack_city_commercial_pickup',pack,digest('joined approved pack'),True)
    care(seller,AS,'pack_city_commercial_pickup',pack,digest('joined approved pack'))
    rows=care(counter,AC,'list_my_city_commercial_operations_work',{'p_operation':'HANDOVER','p_limit':20});assert rows['mode']=='test' and any(x['order_id']==str(order) for x in rows['rows'])
    hand=dict(p_order_id=order,p_handover_id=uuid4(),p_raw_proof=secret,p_confirmed=True)
    care(seller,AC,'handover_city_commercial_pickup',hand,denied=True)
    care(counter,AC,'handover_city_commercial_pickup',hand)
    assert v('SELECT order_status FROM marketplace.orders WHERE id=%s',order)=='DELIVERED'
    assert any(x['orderId']==str(order) for x in care(buyer,AB,'list_my_city_commercial_customer_receipt_orders',{'p_limit':20}))
    receipt=care(buyer,AB,'read_my_city_commercial_customer_receipt',{'p_order':order})
    assert receipt['orderId']==str(order) and receipt['captureMinor']==3000 and receipt['testOnly'] is True and receipt['taxInvoice'] is False
    assert all(k not in receipt for k in ['providerPaymentId','paymentId','address','customerProfileId','issuerOrgId','signature','gstin'])
    assert care(foreign,AB,'read_my_city_commercial_customer_receipt',{'p_order':order}) is None
    assert care(buyer,AB,'read_my_city_commercial_customer_receipt',{'p_order':order})==receipt
    assert v('SELECT count(*) FROM marketplace.city_commercial_customer_receipts WHERE order_id=%s',order)==1
    assert v('SELECT count(*) FROM marketplace.city_commercial_pickup_pack_evidence WHERE order_id=%s',order)==1
    assert v('SELECT count(*) FROM marketplace.assisted_pickup_handovers h JOIN marketplace.city_commercial_checkout_orders c ON c.stock_reservation_id=h.stock_reservation_id WHERE c.order_id=%s',order)==1
    assert v('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',accepted)==2 and v('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',dest)==0
    assert v("SELECT count(*) FROM marketplace.inventory_lots WHERE product_sku_id=%s AND lot_status='QUARANTINE' AND quantity_available=0",sku)>=1
    assert v('SELECT count(*) FROM marketplace.city_commercial_live_launch_releases')==0
    assert v('SELECT gramsetu_actor_private.reviewed_actor_wiring() OR gramsetu_ops_private.reviewed_wiring() OR gramsetu_actor_private.live_core_cutover_enabled()') is False
    print('PASS joined same browser-enrolled franchise independently handed over exact buyer order, one TEST nonfiscal receipt owner read/re-read and outsider deny; held stock unchanged and LIVE closed',flush=True)
