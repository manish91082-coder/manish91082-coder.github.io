"""Actual exact 0231 native fixture and separate Q05-fa9-derived buyer UI branch."""
import pathlib,hashlib,sys
P=pathlib.Path(__file__).resolve().parent;S=P.parent/'increment-0231/native_service.py'
b=S.read_bytes();assert hashlib.sha256(b).hexdigest()=='dcb4200a9196ce1684522415f9ab508e4b0973d326ae70584d915f43e4cc24d4'
s=b.decode();sys.path.insert(0,str(P))
from browser_slot import run_browser
for old,new,count in [('7b8e179e8fdbce47b08e1633dc6b1db4e3424154','fa9be02a9fa8e279a865e137e917dcb8987098ea',1),('gs-native-review.invalid','gs-slot-ui-review.invalid',2),('dpl_LOCALV9','dpl_LOCALQ90UIFA9',1),("offer_sha=digest('pickup offer and returns')","offer_sha=digest('काल्पनिक लिखित भाव और वापसी की शर्तें; वास्तविक भुगतान नहीं।')",1),("backend_binding_sha256':digest('local backend')","backend_binding_sha256':digest('Q90 detached UI 517b382ffdb9a57013ee16d21c80d1d74136c95824071723de976950bf7d4c75 and signed SQL 843033073f4129a7b54e38e270023a90eddb6aa11118e527cd7bb03861d679d5')",1)]:
 assert s.count(old)==count,(old,s.count(old));s=s.replace(old,new)
needle="lane_actor={A:[buyer,applicant,outsider]";assert s.count(needle)==1
s=s.replace(needle,"lane_actor={'gs_test_city_slot_replacement':[buyer,ids['other_user']],A:[buyer,applicant,outsider]")
needle="all_keys={**ops_keys,**live_keys,";assert s.count(needle)==1
s=s.replace(needle,"slot_key=secrets.token_bytes(32)\n all_keys={'gs_test_city_slot_replacement':slot_key,**ops_keys,**live_keys,")
branch=r'''
  admin();reset();reset_proof();db.execute("INSERT INTO gramsetu_city_slot_review_private.signed_key VALUES(%s,decode(%s,'hex'))",profile_id,slot_key.hex());db.execute('SAVEPOINT signed_slot_ui_branch')
  try:
   order=UUID(str(order));lane='gs_test_city_slot_replacement';terms='काल्पनिक लिखित भाव और वापसी की शर्तें; वास्तविक भुगतान नहीं।'
   assert digest(terms)==quote['terms_sha256']
   loc=val('SELECT pickup_location_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s',order)
   hold=val('SELECT stock_reservation_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s',order)
   new_slot=val("INSERT INTO marketplace.assisted_pickup_slots(pickup_location_id,opens_at,closes_at,capacity,remaining_capacity) VALUES(%s,clock_timestamp()+interval '1 minute',clock_timestamp()+interval '10 minutes',1,1) RETURNING id",loc)
   request,packet=uuid4(),uuid4()
   q=val("SELECT c.reviewed_quote||jsonb_build_object('pickup_slot_id',s.id,'opens_at',s.opens_at AT TIME ZONE 'UTC','closes_at',s.closes_at AT TIME ZONE 'UTC') FROM marketplace.city_commercial_checkout_orders c CROSS JOIN marketplace.assisted_pickup_slots s WHERE c.order_id=%s AND s.id=%s",order,new_slot)
   db.execute("INSERT INTO gramsetu_city_slot_review_private.packets(packet_id,profile_id,order_id,actor_id,request_id,old_slot_id,new_slot_id,quote,terms_sha256,review_sha256,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp()+interval '4 minutes')",packet,profile_id,order,customer,request,slot,new_slot,Jsonb(q),digest(terms),digest('Q90 independently reviewed exact new slot'))
   token_b,token_o=secrets.token_hex(24),secrets.token_hex(24);sid=digest(token_b);expiry=int(time.time())+230
   msg='|'.join(['GS-TEST-SLOT-REPLACE-ADMISSION-v1',profile_sha,str(customer),sid,str(order),str(packet),str(request),str(slot),str(new_slot),digest(jsoncanon(q)),digest(terms),str(expiry)])
   mac=[hmac.new(k,msg.encode(),hashlib.sha256).hexdigest() for k in auth_keys]
   db.execute('INSERT INTO gramsetu_city_slot_review_private.signed_packets VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s)',packet,profile_id,customer,sid,order,terms,expiry,*mac)
   def native(actor,session,op,data):
    user=UUID(actor)
    if op=='ORDER':return actor_rpc(user,c,'list_my_city_commercial_orders',{'p_limit':20},session_sha=session)
    if op=='PAY':
     proof=payment_proof(user,UUID(data['orderId']),'START',session,expect_denied=True)
     assert proof=={'denied':True};return None
    a={'order':data['orderId'],'packet':data.get('packetId'),'request':data.get('requestId'),'quote':data.get('quote'),'confirmed':data.get('confirmed',False)}
    admin();reset();reset_proof();db.execute('SAVEPOINT signed_slot_call')
    try:
     db.execute('SET SESSION AUTHORIZATION '+lane)
     ch=val('SELECT gramsetu_city_slot_review_runtime.challenge()');assert ch['profile_sha256']==profile_sha and ch['lane']==lane
     exp=int(time.time())+15
     msg='|'.join(['GS-TEST-SLOT-REPLACE-v1',profile_sha,ch['deployment_id'],ch['project'],ch['branch'],ch['database'],lane,ch['key_id'],ch['transport_review_sha256'],ch['role_review_sha256'],ch['allowlist_sha256'],ch['xid'],str(ch['pid']),session,actor,op,digest(jsoncanon(a)),str(exp)])
     proof=hmac.new(slot_key,msg.encode(),hashlib.sha256).hexdigest()
     v=val('SELECT gramsetu_city_slot_review_runtime.call_scoped(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)',user,session,op,a['order'],a['packet'],a['request'],Jsonb(a['quote']) if a['quote'] is not None else None,a['confirmed'],exp,proof)
     admin();db.execute('RELEASE SAVEPOINT signed_slot_call');return v
    except DBError as ex:
     db.execute('ROLLBACK TO SAVEPOINT signed_slot_call');db.execute('RELEASE SAVEPOINT signed_slot_call');admin()
     print('CONTROLLED Q90 signed route denial',op,ex.sqlstate,file=sys.stderr,flush=True);return None
   before=(val('SELECT to_jsonb(h) FROM marketplace.stock_reservations h WHERE id=%s',hold),val('SELECT to_jsonb(p) FROM marketplace.assisted_pickup_plans p WHERE stock_reservation_id=%s',hold),val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot),val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',slot),val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',new_slot),tuple(val('SELECT count(*) FROM marketplace.'+t) for t in ('payments','commercial_payment_intents','commercial_capture_journal','inventory_movements','city_commercial_seller_acceptances')))
   assert before[2]==0 and before[3]==0 and before[4]==1
   # Browser stdout is fixture diagnostic stderr, never native protocol stream.
   from contextlib import redirect_stdout
   with redirect_stdout(sys.stderr):got=run_browser(os.environ['GS_CLOSED_ROOT'],str(customer),str(other),str(order),token_b,token_o,native)
   assert got['packetId']==str(packet) and got['requestId']==str(request)
   admin();reset();reset_proof()
   after=(val('SELECT to_jsonb(h) FROM marketplace.stock_reservations h WHERE id=%s',hold),val('SELECT to_jsonb(p) FROM marketplace.assisted_pickup_plans p WHERE stock_reservation_id=%s',hold),val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot),val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',slot),val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',new_slot),tuple(val('SELECT count(*) FROM marketplace.'+t) for t in ('payments','commercial_payment_intents','commercial_capture_journal','inventory_movements','city_commercial_seller_acceptances')))
   assert after[:3]==before[:3] and after[3]==1 and after[4]==0 and after[5]==before[5]
   assert val('SELECT pickup_slot_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s',order)==new_slot and val('SELECT slot_id FROM marketplace.assisted_pickup_slot_holds WHERE stock_reservation_id=%s',hold)==new_slot
   assert val('SELECT count(*) FROM gramsetu_city_slot_review_private.changes WHERE order_id=%s',order)==1
   assert actor_rpc(customer,c,'submit_my_city_commercial_pickup',arg)==order
   admin();assert native(str(customer),digest('different signed browser session'),'READ',{'orderId':str(order)}) is None
   admin();db.execute('INSERT INTO gramsetu_city_slot_review_private.signed_revocations(packet_id) VALUES(%s)',packet)
   assert native(str(customer),sid,'READ',{'orderId':str(order)}) is None
   admin();assert val('SELECT count(*) FROM gramsetu_city_slot_review_private.changes WHERE order_id=%s',order)==1
   print('PASS signed Q90 actual native last-unit/slot once, exact original checkout replay, wrong session and independent revoke denial; no ledger change',file=sys.stderr,flush=True)
  finally:db.execute('ROLLBACK TO SAVEPOINT signed_slot_ui_branch');db.execute('RELEASE SAVEPOINT signed_slot_ui_branch');admin();reset();reset_proof()
  assert val('SELECT pickup_slot_id FROM marketplace.city_commercial_checkout_orders WHERE order_id=%s',order)==slot and val('SELECT count(*) FROM gramsetu_city_slot_review_private.changes')==0
  assert native(str(customer),sid,'READ',{'orderId':str(order)})=={'status':'NOT_APPLICABLE','orderId':str(order),'paymentAllowed':True}
  assert native(str(other),digest(token_o),'READ',{'orderId':str(order)}) is None
  admin();print('PASS signed Q90 no-packet original current owner keeps payment affordance, foreign denied; original 100-stage fixture continues',file=sys.stderr,flush=True)
'''
needle='  order=UUID(str(order))\n  mock_pay.update(';assert s.count(needle)==1;s=s.replace(needle,branch+'\n'+needle)
ns={'__file__':str(S),'__name__':'__main__','run_browser':run_browser}
exec(compile(s,'0258-signed-local-ui-0231-fixture','exec'),ns)
