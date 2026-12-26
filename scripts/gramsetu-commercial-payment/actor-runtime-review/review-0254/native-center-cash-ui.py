"""Exact native center cash fixture with current component actions delivered over stdio."""
from pathlib import Path
from hashlib import sha256
from uuid import UUID
from contextlib import redirect_stdout
import sys,json,types
P=Path(__file__).resolve().parent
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
def req(actor,name,args=None):
    v=json.loads(sys.stdin.readline())
    assert set(v)=={'actor','name','args'} and v['actor']==str(actor) and v['name']==name
    if args is not None:assert v['args']==args
    return v['args']
def one(db,s,*a):return db.execute(s,a).fetchone()[0]
def guard(db,actor):
    assert one(db,'SELECT current_user')=='authenticated'
    assert one(db,"SELECT current_setting('request.jwt.claim.sub',true)::uuid")==actor
    assert one(db,"SELECT current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$'")
def queue(db,actor,role):
    guard(db,actor);req(actor,'list_my_city_commercial_center_cash_work',{'p_role':role,'p_limit':20})
    v=one(db,'SELECT marketplace.list_my_city_commercial_center_cash_work(%s,20)',role)
    assert v['test_only'] and v['actor_id']==str(actor) and v['role']==role
    emit({'value':v})
    return v
def ui_action(db,actor,role,method,order,resource,expected_amount,observed=None):
    guard(db,actor)
    emit({'stage':{'actor':str(actor),'role':role,'method':method,'order':str(order),'amountMinor':expected_amount,'observedMinor':observed}})
    current=queue(db,actor,role)
    row=next(x for x in current['rows'] if x['order_id']==str(order))
    assert row['total_minor']==expected_amount
    if method=='choose_my_city_commercial_center_cash':
        assert row['state']=='CHOOSE' and row['authorization_id']==str(resource)
        args=req(actor,method)
        assert set(args)=={'p_order','p_authorization','p_request','p_confirmed'}
        assert args['p_order']==str(order) and args['p_authorization']==str(resource) and args['p_confirmed'] is True
        value=one(db,'SELECT marketplace.choose_my_city_commercial_center_cash(%s,%s,%s,true)',order,resource,UUID(args['p_request']))
    else:
        assert row['state']=='APPLY_PACKET' and row['packet_id']==str(resource) and row['stage']==role and row['observed_minor']==observed
        args=req(actor,method)
        assert set(args)=={'p_packet','p_request','p_confirmed'} and args['p_packet']==str(resource) and args['p_confirmed'] is True
        value=one(db,'SELECT marketplace.apply_my_city_commercial_center_cash_packet(%s,%s,true)',resource,UUID(args['p_request']))
        assert value['test_only'] and value['order_id']==str(order) and value['packet_id']==str(resource)
    guard(db,actor);emit({'value':value})
    after=queue(db,actor,role)
    assert not any(x['order_id']==str(order) and x['state'] in ('APPLY_PACKET','CHOOSE') for x in after['rows'])
    return value

def ui_receipt(db,buyer,order):
    guard(db,buyer);emit({'stage':{'actor':str(buyer),'role':'BUYER','method':'receipt','order':str(order),'amountMinor':3000}})
    current=queue(db,buyer,'BUYER')
    assert any(x['order_id']==str(order) and x['state']=='MATCHED_TEST' for x in current['rows'])
    req(buyer,'read_my_city_commercial_center_cash_liability_receipt',{'p_order':str(order)})
    v=one(db,'SELECT marketplace.read_my_city_commercial_center_cash_liability_receipt(%s)',order)
    assert v['order_id']==str(order) and v['test_only'] and not v['real_cash'] and not v['tax_invoice'] and not v['payout_created'] and v['amount_minor']==3000
    emit({'value':v})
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
body=body.replace("native actor sequence (browser not run)","native actor sequence (controlled exact UI actions drove positive fixture calls)")
module=types.ModuleType('gramsetu_city_commercial_center_cash_packet_test')
module.__file__=str(cash);module.__dict__.update(ui_action=ui_action,ui_receipt=ui_receipt)
exec(compile(body,'pinned-canonical-cash-ui-fixture','exec'),module.__dict__)
sys.modules[module.__name__]=module
# Exact 0219 source, all native role/merchant/stock/quote tests retained.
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
