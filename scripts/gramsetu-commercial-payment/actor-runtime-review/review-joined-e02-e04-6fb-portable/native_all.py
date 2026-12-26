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
try:
 assert val('SELECT current_database()')''')
assert s.count("for u in (applicant,outsider,verifier,ops,independent_v,independent_o):")==1
s=s.replace("for u in (applicant,outsider,verifier,ops,independent_v,independent_o):","for u in (*applicants.values(),outsider,verifier,ops,independent_v,independent_o):")
s=s.replace("actors={APP:[applicant,outsider],VER:[verifier],OPS:[ops]}","actors={APP:[*applicants.values(),outsider],VER:[verifier],OPS:[ops],S:[applicants['SELLER']],P:[applicants['PRODUCER']],V:[verifier],O:[ops],R:[applicants['SELLER']],I:[verifier],ISS:[]}")
# Exact current source identity, not actual hosted archive grant.
s=s.replace("'source_sha':digest('local source')[:40]","'source_sha':'6fb96c959eec04e383549c2bc5b451204e1801d8'")
# Add only the independently scoped catalogue/source-lot lanes BEFORE dual signing.
old="keys={l:secrets.token_bytes(32) for l in (APP,VER,OPS)}";assert s.count(old)==1;s=s.replace(old,"keys={l:secrets.token_bytes(32) for l in (APP,VER,OPS,S,P,V,O,R,I)}")
old=' for l in [APP,VER,OPS]:';assert s.count(old)==1;s=s.replace(old,' for l in [APP,VER,OPS,S,P,V,O,R,I]:')
old="'archive_sha256':digest('local archive')";assert s.count(old)==1;s=s.replace(old,"'archive_sha256':'6016e9d6beece65a8191e023a0be225db14fd08bb9a6845f378a7c8c10b0d283'")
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
 print('PASS joined six-role browser enrollment, catalogue/stock fixture rolled back zero enrollment/docs/profile/draft/lot/order/payment')
finally:db.close()
'''
current_sessions={}
# original fixture must resolve local adapter relative to original location
ns={'__file__':str(SRC),'__name__':'__main__','current_sessions':current_sessions}
# transport module path remains in temporary review folder, not original fixture directory
sys.path.insert(0,str(Path(__file__).resolve().parent))
exec(compile(s,str(SRC),'exec'),ns)
