"""Six distinct synthetic actors, exact 0227 signed lanes, actual V8 browser operations."""
from pathlib import Path
from hashlib import sha256
import os,sys,json
P=Path(__file__).resolve().parent.parent
SRC=P/'increment-0227/actual-delivery.py'
assert sha256(SRC.read_bytes()).hexdigest()=='4f00c0d4345240aa7c8deb9cf87c8e9510c179d8d9f6c63b91157a7ffdf84949'
s=SRC.read_text()
marker=" notice='GRAMSETU-REGISTRATION-PRIVACY-1.0';terms=digest('terms');privacy=digest('privacy')"
assert s.count(marker)==1
s=s.split(marker)[0]
s=s.replace("try:\n assert val('SELECT current_database()')",'''roles=('BUYER','PRODUCER','SELLER','FRANCHISE','DISTRIBUTOR','DELIVERY')
applicants={role:uuid4() for role in roles}
contract.update(json.loads((D.parent/'0210-operational-external-routes.json').read_text()))
contract.update(json.loads((D.parent/'increment-0223/0223-route-manifest.json').read_text()))
AB,AS,AC=['gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc']
PAY='gs_payment_buyer_preflight'
try:
 assert val('SELECT current_database()')''')
assert s.count("for u in (applicant,outsider,verifier,ops,independent_v,independent_o):")==1
s=s.replace("for u in (applicant,outsider,verifier,ops,independent_v,independent_o):","for u in (*applicants.values(),outsider,verifier,ops,independent_v,independent_o):")
s=s.replace("actors={APP:[applicant,outsider],VER:[verifier],OPS:[ops]}","actors={APP:[*applicants.values(),outsider],VER:[verifier],OPS:[ops],S:[applicants['SELLER']],P:[applicants['PRODUCER']],V:[verifier],O:[ops],R:[applicants['SELLER']],I:[verifier],DSP:[applicants['SELLER']],RCV:[applicants['DISTRIBUTOR'],applicants['FRANCHISE']],CO:[applicants['BUYER'],outsider],SELL:[applicants['SELLER']],AB:[applicants['BUYER'],outsider],AS:[applicants['SELLER']],AC:[applicants['FRANCHISE']],PAY:[applicants['BUYER'],outsider],ISS:[]}")
# Exact current source identity, not actual hosted archive grant.
s=s.replace("'source_sha':digest('local source')[:40]","'source_sha':'c13e0adec6e2424a416834f6f28167cd5285134e'")
# Add only the independently scoped catalogue/source-lot lanes BEFORE dual signing.
old="keys={l:secrets.token_bytes(32) for l in (APP,VER,OPS)}";assert s.count(old)==1;s=s.replace(old,"keys={l:secrets.token_bytes(32) for l in (APP,VER,OPS,S,P,V,O,R,I,DSP,RCV,CO,SELL,'gs_ops_aftercare_buyer_rpc','gs_ops_aftercare_seller_rpc','gs_ops_aftercare_counter_rpc','gs_payment_buyer_preflight')}")
old=' for l in [APP,VER,OPS]:';assert s.count(old)==1;s=s.replace(old,' for l in [APP,VER,OPS,S,P,V,O,R,I,DSP,RCV,AB,AS,AC]:')
old="'archive_sha256':digest('local archive')";assert s.count(old)==1;s=s.replace(old,"'archive_sha256':'153b927689c407a3fabd667b8652e53d8cdd8e2f1526947d2577b1a27c81934a'")
# Emit synthetic TEST core and private payment keys only under the independently signed scope.
s+='''
 for l in (CO,SELL):db.execute("INSERT INTO gramsetu_test_private.core_keys VALUES(%s,%s,decode(%s,'hex'))",(profid,l,keys[l].hex()))

'''
# Bind per independently current synthetic mapping's opaque managed session and generation.
assert s.count("sid=digest('local verified synthetic subject '+str(user))")==1
s=s.replace("sid=digest('local verified synthetic subject '+str(user))","sid=digest('local verified synthetic subject '+str(user)+'|'+current_sessions.get(str(user),'native-negative-only'))")
# Exact outer transaction always rolled back, no live gate override.
s+='''\n sys.path.insert(0,str(Path(__file__).resolve().parent))
 from transport_native import exercise
 exercise(globals())
 admin();db.execute('ROLLBACK')
 assert val('SELECT count(*) FROM marketplace.city_commercial_enrollments')==0
 assert val('SELECT count(*) FROM marketplace.city_commercial_membership_documents')==0
 assert val('SELECT count(*) FROM gramsetu_test_private.profiles')==0
 assert val('SELECT count(*) FROM marketplace.city_commercial_catalogue_submissions')==0
 assert val('SELECT count(*) FROM marketplace.inventory_lots')==0
 assert val('SELECT count(*) FROM marketplace.orders')==0
 assert val('SELECT count(*) FROM marketplace.payments')==0
 for table in ('commercial_payment_intents','commercial_capture_journal','city_commercial_customer_receipts','city_commercial_offer_scopes','city_commercial_live_launch_releases','inventory_transfer_dispatches','inventory_transfer_receipts','city_commercial_pickup_pack_evidence','assisted_pickup_handovers','inventory_movements','stock_reservations'):
  assert val('SELECT count(*) FROM marketplace.'+table)==0
 print('PASS joined six-role browser enrollment, catalogue/stock fixture rolled back zero enrollment/docs/profile/draft/lot/order/payment')
finally:db.close()
'''
current_sessions={}
# original fixture must resolve local adapter relative to original location
ns={'__file__':str(SRC),'__name__':'__main__','current_sessions':current_sessions}
# transport module path remains in temporary review folder, not original fixture directory
sys.path.insert(0,str(Path(__file__).resolve().parent))
exec(compile(s,str(SRC),'exec'),ns)
