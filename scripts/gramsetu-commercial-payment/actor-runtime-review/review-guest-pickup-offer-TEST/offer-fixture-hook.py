"""Exact disposable native 0231 fixture with an isolated signed guest offer
read before normal checkout. No browser, network, real host or active grant."""
import os,sys,pathlib,hashlib
P=pathlib.Path(__file__).resolve().parent;S=P.parent/'increment-0231/native_service.py'
b=S.read_bytes();assert hashlib.sha256(b).hexdigest()=='dcb4200a9196ce1684522415f9ab508e4b0973d326ae70584d915f43e4cc24d4'
s=b.decode()
for old,new,count in [('7b8e179e8fdbce47b08e1633dc6b1db4e3424154','08f654279c6596e310c7023c5c4270fb4725dad9',1),('gs-native-review.invalid','gs-current-review.invalid',2),('dpl_LOCALV9','dpl_LOCALCURRENT08F',1)]:
 assert s.count(old)==count;s=s.replace(old,new)
assert os.environ.get('GS_LOCAL_ARCHIVE_SHA256')=='3a88d39d1895ba0291ca1fd83b08797cd2bec1b032ddc90c4d0a8d6f27e4b768' # exact pin
needle="lane_actor={A:[buyer,applicant,outsider]";assert s.count(needle)==1;s=s.replace(needle,"lane_actor={'gs_test_pickup_offer_read':[],A:[buyer,applicant,outsider]")
needle="all_keys={**ops_keys,**live_keys,";assert s.count(needle)==1;s=s.replace(needle,"offer_key=secrets.token_bytes(32)\n all_keys={'gs_test_pickup_offer_read':offer_key,**ops_keys,**live_keys,")
helper=r'''
def guest_pickup_offer_test(scope,slot,lot):
 lane='gs_test_pickup_offer_read'
 admin();db.execute('SAVEPOINT guest_offer_branch')
 stock=val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot);cap=val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',slot)
 before=tuple(val('SELECT count(*) FROM marketplace.'+t) for t in ('orders','stock_reservations','payments','inventory_movements'))
 def read(pin='456001',limit=12,wrong_scope=False,bad_mac=False,expired=False,deny=False):
  admin();db.execute('SAVEPOINT guest_offer_request')
  try:
   db.execute('SET SESSION AUTHORIZATION '+lane)
   ch=val('SELECT gramsetu_pickup_offer_runtime.challenge()');assert ch['profile_sha256']==profile_sha and ch['allowlist_sha256']=='0b0e5cd63c5cdf4be0b9f84537d9893070c5b2160af1a82dc7716af67268424f'
   sc=uuid4() if wrong_scope else scope;expiry=int(time.time())+(-1 if expired else 15)
   fs=['GS-TEST-PICKUP-OFFER-v1',profile_sha,ch['deployment_id'],ch['project'],ch['branch'],ch['database'],ch['lane'],ch['key_id'],ch['transport_review_sha256'],ch['role_review_sha256'],ch['allowlist_sha256'],ch['xid'],str(ch['pid']),str(sc),pin,str(limit),str(expiry)]
   mac='0'*64 if bad_mac else hmac.new(offer_key,'|'.join(fs).encode(),'sha256').hexdigest()
   v=val('SELECT gramsetu_pickup_offer_runtime.read_offer(%s,%s,%s,%s,%s)',sc,pin,limit,expiry,mac);assert not deny
   admin();db.execute('RELEASE SAVEPOINT guest_offer_request');return v
  except DBError as e:
   assert deny and e.sqlstate=='42501';db.execute('ROLLBACK TO SAVEPOINT guest_offer_request');db.execute('RELEASE SAVEPOINT guest_offer_request');admin();return None
 try:
  db.execute('INSERT INTO gramsetu_pickup_offer_private.keys VALUES(%s,decode(%s,\'hex\'))',profile_id,offer_key.hex())
  assert read(deny=True) is None
  expiry=int(time.time())+600;msg='|'.join(['GS-TEST-PICKUP-OFFER-ADMISSION-v1',profile_sha,lane,str(scope),'456001','12',str(expiry)])
  mac=[hmac.new(k,msg.encode(),'sha256').hexdigest() for k in auth_keys]
  db.execute('SAVEPOINT wrong_dual');db.execute('INSERT INTO gramsetu_pickup_offer_private.admissions VALUES(%s,%s,%s,%s,%s,%s)',profile_id,scope,'456001',expiry,'0'*64,mac[1]);assert read(deny=True) is None;db.execute('ROLLBACK TO SAVEPOINT wrong_dual');db.execute('RELEASE SAVEPOINT wrong_dual')
  db.execute('INSERT INTO gramsetu_pickup_offer_private.admissions VALUES(%s,%s,%s,%s,%s,%s)',profile_id,scope,'456001',expiry,*mac)
  v=read();assert len(v)==1 and v[0]['id']==str(scope) and v[0]['mode']=='test' and v[0]['unit_price_minor']==2500 and v[0]['pickup_fee_minor']==500 and v[0]['max_quantity']==1
  assert set(v[0])=={'id','revision','mode','sale_model','category_class','unit_price_minor','tax_per_unit_minor','pickup_fee_minor','max_quantity','product_name','sku_code','net_quantity','quantity_unit','public_name','district','village','activity_claim','location_name'}
  assert read()==v and read(pin='456003',deny=True) is None and read(limit=20,deny=True) is None and read(wrong_scope=True,deny=True) is None and read(bad_mac=True,deny=True) is None and read(expired=True,deny=True) is None
  db.execute('SAVEPOINT unavailable');db.execute('UPDATE marketplace.city_commercial_offer_scopes SET sales_enabled=false WHERE id=%s',scope);assert read()==[];db.execute('ROLLBACK TO SAVEPOINT unavailable');db.execute('RELEASE SAVEPOINT unavailable')
  db.execute('SAVEPOINT unavailable_slot');db.execute('UPDATE marketplace.assisted_pickup_slots SET slot_status=\'CLOSED\' WHERE id=%s',slot);assert read()==[];db.execute('ROLLBACK TO SAVEPOINT unavailable_slot');db.execute('RELEASE SAVEPOINT unavailable_slot')
  db.execute('INSERT INTO gramsetu_pickup_offer_private.revocations(profile_id) VALUES(%s)',profile_id);assert read(deny=True) is None
  assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',lot)==stock and val('SELECT remaining_capacity FROM marketplace.assisted_pickup_slots WHERE id=%s',slot)==cap
  assert tuple(val('SELECT count(*) FROM marketplace.'+t) for t in ('orders','stock_reservations','payments','inventory_movements'))==before
  print('PASS exact native guest TEST offer, current quote price/stock, no actor/foreign/mode/expiry/dual scope bypass, revoke and no mutations',file=sys.stderr,flush=True)
 finally:db.execute('ROLLBACK TO SAVEPOINT guest_offer_branch');db.execute('RELEASE SAVEPOINT guest_offer_branch');admin()
'''
needle='def worker(role,query,*args):';assert s.count(needle)==1;s=s.replace(needle,helper+'\n'+needle)
needle="quote=yield corestage(customer,c,'read_my_city_commercial_pickup_quote'";assert s.count(needle)==1;s=s.replace(needle,"guest_pickup_offer_test(scope,slot,lot)\n  "+needle)
if os.environ.get('GS_CURRENT_SOURCE_ONLY')=='1':compile(s,'exact-scoped-offer-fixture','exec');print('PASS guest offer source syntax');raise SystemExit(0)
sys.path.insert(0,str(S.parent));exec(compile(s,'exact-scoped-offer-fixture','exec'),{'__file__':str(S),'__name__':'__main__'})
