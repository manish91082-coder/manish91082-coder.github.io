"""Pinned signed 0231 synthetic service; extra canonical ledger/owner read invariants."""
from pathlib import Path
from hashlib import sha256
P=Path(__file__).resolve().parent
f=P.parent/'increment-0231/native_service.py'
s=f.read_bytes()
assert sha256(s).hexdigest()=='dcb4200a9196ce1684522415f9ab508e4b0973d326ae70584d915f43e4cc24d4'
s=s.decode()
marker="  # Stop sales and fulfilment on this offer; accepted historical aftercare continues."
assert s.count(marker)==1
s=s.replace(marker,"""
  start_stock=val("SELECT jsonb_build_array(quantity_available,(SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s)) FROM marketplace.inventory_lots WHERE id=%s",UUID(result['source_lot']),lot)
  assert start_stock==[0,2]
  assert val("SELECT count(*) FROM marketplace.commercial_refund_journal")==0
  assert val("SELECT sum(amount_minor) FROM marketplace.commercial_capture_journal WHERE payment_id=%s",pid)==3000
  assert val("SELECT sum(CASE WHEN side='DEBIT' THEN amount_minor ELSE -amount_minor END) FROM marketplace.commercial_payment_postings WHERE payment_id=%s",pid)==0
"""+marker)
marker="  v=yield ac(customer,'read_my_city_commercial_customer_receipt',{'p_order':order});assert v==original_receipt"
assert s.count(marker)==1
s=s.replace(marker,marker+"""
  # Exact ledger join: refund journal and captured payment share original
  # capture event and merchant binding; two-sided ledger retained net Rs 5 fee,
  # not actual payout or bank reconciliation. All in synthetic TEST transaction.
  ledger=val("SELECT jsonb_build_array(c.amount_minor,r.amount_minor,c.amount_minor-r.amount_minor,b.merchant_account_id=c.merchant_account_id,b.capture_event_id=c.payment_event_id,c.currency=r.currency) FROM marketplace.commercial_capture_journal c JOIN marketplace.commercial_refund_journal r ON r.capture_event_id=c.payment_event_id JOIN marketplace.commercial_refund_bindings b ON b.refund_id=r.refund_id WHERE c.payment_id=%s AND r.refund_id=%s",pid,refund)
  assert ledger==[3000,2500,500,True,True,True]
  assert val("SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=%s",pid)==1
  assert val("SELECT count(*) FROM marketplace.commercial_refund_journal WHERE refund_id=%s",refund)==1
  assert val("SELECT count(*) FROM marketplace.commercial_payment_postings WHERE payment_id=%s",pid)==4
  assert val("SELECT sum(CASE WHEN side='DEBIT' THEN amount_minor ELSE -amount_minor END) FROM marketplace.commercial_payment_postings WHERE payment_id=%s",pid)==0
  assert val("SELECT jsonb_build_array(quantity_available,(SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s)) FROM marketplace.inventory_lots WHERE id=%s",UUID(result['source_lot']),lot)==start_stock
  assert val("SELECT jsonb_build_array(lot_status,quantity_available,quantity_received) FROM marketplace.inventory_lots WHERE id=%s",qlot)==['QUARANTINE',0,1]
  v=yield ac(customer,'list_my_city_commercial_return_work',{'p_operation':'BUYER','p_limit':20})
  assert any(x['order_id']==str(order) and any(r['return_id']==str(ret) and r['status']=='CLOSED' for r in x['returns']) for x in v['rows'])
  v=yield ac(other,'list_my_city_commercial_return_work',{'p_operation':'BUYER','p_limit':20});assert v['rows']==[]
  v=yield ac(customer,'list_my_city_commercial_customer_receipt_orders',{'p_limit':20});assert any(x['orderId']==str(order) for x in v)
  print('PASS native original capture/refund binding, 3000-2500=500 fee, four balanced postings, unchanged sellable stock, quarantine 1, fresh owner/foreign reads',file=sys.stderr,flush=True)
""")
# Include fresh typed queue readback after each actual UI action. No status fabricated.
for original,tail in [
("  yield ac(customer,'request_my_city_commercial_return',request)", "  v=yield ac(customer,'list_my_city_commercial_return_work',{'p_operation':'BUYER','p_limit':20});assert any(x['order_id']==str(order) and any(y['return_id']==str(ret) and y['status']=='REQUESTED' for y in x['returns']) for x in v['rows'])"),
("  yield ac(seller,'approve_city_commercial_return',review)", "  v=yield ac(seller,'list_my_city_commercial_return_work',{'p_operation':'REVIEW','p_limit':20});assert not any(x['return_id']==str(ret) for x in v['rows'])"),
("  yield ac(ids['franchise_user'],'receive_city_commercial_return',receive)", "  v=yield ac(ids['franchise_user'],'list_my_city_commercial_return_work',{'p_operation':'RECEIVE','p_limit':20});assert not any(x['return_id']==str(ret) for x in v['rows'])")]:
    assert s.count(original)==1
    s=s.replace(original,original+'\n'+tail)
marker=" v=ops_rpc(user,ln,name,args,gid=gid,error=stage.get('expect'),session_sha=sid)\n return {'denied':True} if stage.get('expect') else v"
assert s.count(marker)==1
s=s.replace(marker,''' v=ops_rpc(user,ln,name,args,gid=gid,error=stage.get('expect'),session_sha=sid)
 if name in ('approve_city_commercial_return','receive_city_commercial_return') and not stage.get('expect'):
  tables=('city_commercial_return_reviews','city_commercial_return_receipt_attestations','return_receipts','inventory_lots','inventory_movements','refunds')
  counts=[val('SELECT count(*) FROM marketplace.'+t) for t in tables]
  try:assert ops_rpc(user,ln,name,args,gid=gid,session_sha=sid)==v
  except DBError as e:assert e.sqlstate in ('42501','55000','22023'),str(e)
  assert [val('SELECT count(*) FROM marketplace.'+t) for t in tables]==counts
  print('PASS exact canonical signed staff action replay inert: '+name,file=sys.stderr,flush=True)
 return {'denied':True} if stage.get('expect') else v''')
exec(compile(s,'pinned-0231-service-extra-ledger','exec'),{'__file__':str(f),'__name__':'__main__'})
