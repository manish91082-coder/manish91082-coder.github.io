"""Pinned canonical 0246 fixture, buyer owner reads before/after true signed TEST decline."""
from pathlib import Path
from hashlib import sha256
import os,sys,json,re
P=Path(__file__).resolve().parent
sys.path.insert(0,str(P.parent))
from review_bridge import DB
src=(P.parent/'0246-fixture.py').read_bytes()
assert sha256(src).hexdigest()=='2840f84cb7cfcb5f224995c3501d9134e3eadba121f1ab44c1646f0e3e856c3a'
for name,d in {'gramsetu_city_commercial_fixture.py':'2d992870887b59134809c81ab1b96af1b777f8e8b1707ab7d27778576e8e3509','review_bridge.py':'dabaedfbf9d497c4d0729d77398b354897afd253f62e10734a4e3c36458fb651','review_local_errors.py':'6ad607f8bca62acbe32ce823fdd64fd914bf5fdf0ca1e6ec9424370960909195','0210-local-db-adapter.mjs':'30397a3c678e0fbc47abd5693788983213917e05d48196258888461e2d2b6920'}.items():
    assert sha256((P.parent/name).read_bytes()).hexdigest()==d
s=src.decode()
start='        before_pay=snapshot()'
assert s.count(start)==1
s=s.replace(start,start+'''
        actor(buyer)
        before_receipt=val(read_batch,(req,))
        before_rows=val('SELECT marketplace.list_my_city_commercial_orders(20)')
        trusted()
        assert before_receipt==result
        assert {o['order_status'] for o in before_rows}=={'ORDER_CREATED','SELLER_ACCEPTED'}
''')
after="            after_decline=snapshot()"
assert s.count(after)==1
s=s.replace(after,after+'''
            actor(buyer)
            current_receipt=val(read_batch,(req,))
            current_rows=val('SELECT marketplace.list_my_city_commercial_orders(20)')
            trusted()
            assert current_receipt==before_receipt
            assert {o['order_status'] for o in current_rows}=={'SELLER_ACCEPTED','SELLER_REJECTED'}
            assert all(o['payment_status']=='NOT_STARTED' for o in current_rows)
            assert all(o['amount_minor']==next(line['total_minor'] for line in current_receipt['orders'] if line['order_id']==o['order_id']) for o in current_rows)
            denied={}
            for foreign in [other,staff,f['seller_user']]:
                actor(foreign)
                assert val(read_batch,(req,)) is None
                assert val('SELECT marketplace.list_my_city_commercial_orders(20)')==[]
                denied[str(foreign)]={'receipt':None,'orders':[]}
                trusted()
            with db.transaction(force_rollback=True):
                approved=val('SELECT marketplace.commercial_gateway_claim_intent(%s,%s,%s,%s)',(buyer,a,account,'test'))
                assert approved['amountMinor']==3000 and approved['currency']=='INR'
                assert val('SELECT count(*) FROM marketplace.commercial_payment_intents')==after_decline[-1][1]+1
                deny('SELECT marketplace.commercial_gateway_claim_intent(%s,%s,%s,%s)',(buyer,b,account_b,'test'),'55000')
            assert snapshot()==after_decline
            export_fixture(dict(buyer=str(buyer),accepted=str(a),declined=str(b),batchRequest=str(req),original=before_receipt,before=before_rows,after=current_rows,denied=denied))
            print('PASS canonical owner receipt immutable; current buyer order rows show accepted/declined; other buyer and both sellers denied; canonical accepted ₹30 payment intent remains claimable only in rollback, declined claim denied')
''')
def export_fixture(obj):
    # Test-created private temp path only; no key/proof/provider credentials.
    root=Path(os.environ['GS_REVIEW_TEMP_ROOT'])
    dest=Path(os.environ['GS_E05_CONTROLLED_OUTPUT']).resolve()
    assert root.resolve()==root and dest.parent==root and re.fullmatch(r'gs-e05-browser-[a-zA-Z0-9_.-]+\.json',dest.name)
    assert not dest.exists()
    # Data comes only from exact synthetic canonical owner reads after role change.
    dest.write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':')))
    os.chmod(dest,0o600)
namespace={'export_fixture':export_fixture}
exec(compile(s,'pinned-0246-fixture-buyer-read-evaluation','exec'),namespace)
db=DB()
try:
    namespace['exercise_city_commercial_pickup_batch'](db)
    for t in ['marketplace.orders','marketplace.payments','marketplace.commercial_payment_intents','gramsetu_decline_private.decisions']:
        assert db.execute('SELECT count(*) FROM '+t).fetchone()[0]==0
    print('PASS canonical fixture outer rollback and zero persistent payments/orders/decisions')
finally:db.close()
