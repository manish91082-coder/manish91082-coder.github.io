"""Current HOME UI drives actual native fixture order, no real auth or payment provider."""
from pathlib import Path
from hashlib import sha256
from uuid import UUID
from contextlib import redirect_stdout
import sys,json,re,types
P=Path(__file__).resolve().parent
for folder in [P.parent/'increment-0219',P.parent/'increment-0215-0217',P.parent/'increment-0213-0214',P.parent]:sys.path.append(str(folder))
from review_bridge import DB
from review_local_errors import Jsonb
def pinned(p,h):
    b=p.read_bytes();assert sha256(b).hexdigest()==h,p.name
    return b.decode()
def emit(v):print(json.dumps(v,default=str,ensure_ascii=False),file=sys.__stdout__,flush=True)
def request(actor,name,args=None):
    v=json.loads(sys.stdin.readline());assert set(v)=={'actor','name','args'} and v['actor']==str(actor) and v['name']==name
    if args is not None:assert v['args']==args
    return v['args']
def one(db,s,*a):return db.execute(s,a).fetchone()[0]
def guard(db,actor):
    assert one(db,'SELECT current_user')=='authenticated' and one(db,"SELECT current_setting('request.jwt.claim.sub',true)::uuid")==actor
    assert one(db,"SELECT current_database()~'^gramsetu_stock_test_[0-9a-f]{12}$'")
def typed(db,actor,name,args,sql,*vals):
    guard(db,actor);request(actor,name,args)
    v=one(db,sql,*vals);emit({'value':v});return v
def load(db,actor,role):
    q=typed(db,actor,'list_my_city_commercial_home_work',{'p_role':role,'p_limit':20},'SELECT marketplace.list_my_city_commercial_home_work(%s,20)',role)
    assert q['mode']=='test' and q['actor_id']==str(actor) and q['role']==role
    if role=='BUYER':
        a=typed(db,actor,'list_my_city_commercial_home_address_reviews',{},'SELECT marketplace.list_my_city_commercial_home_address_reviews()')
        op=typed(db,actor,'list_my_city_commercial_home_checkout_options',{'p_limit':20},'SELECT marketplace.list_my_city_commercial_home_checkout_options(20)')
        assert op['actor_id']==str(actor) and op['mode']=='test' and op['role']=='BUYER'
        return q,a,op
    return q
def ui_checkout(db,buyer,scope,slot,addr,contract):
    guard(db,buyer);emit({'stage':{'actor':str(buyer),'role':'BUYER','action':'CHECKOUT','scope':str(scope),'contract':str(contract),'amountMinor':3200}})
    _,addresses,opts=load(db,buyer,'BUYER')
    assert any(a['review_id']==str(addr) and a['confirmed'] and a['review_current'] for a in addresses)
    assert any(o['contract_id']==str(contract) and o['scope_id']==str(scope) and o['slot_id']==str(slot) for o in opts['rows'])
    quote_args={'p_scope_id':str(scope),'p_slot_id':str(slot),'p_address_review_id':str(addr),'p_quantity':1}
    quote=typed(db,buyer,'read_my_city_commercial_home_quote',quote_args,'SELECT marketplace.read_my_city_commercial_home_quote(%s,%s,%s,1)',scope,slot,addr)
    assert quote['status']=='REVIEW_ONLY_NOT_BOOKABLE' and quote['total_minor']==3200 and not quote['reserved']
    args=request(buyer,'submit_my_city_commercial_home_checkout')
    assert set(args)=={'p_request','p_contract','p_address_review','p_quantity','p_quote','p_proof_sha256','p_confirmed'}
    assert args['p_contract']==str(contract) and args['p_address_review']==str(addr) and args['p_quantity']==1 and args['p_confirmed'] is True and args['p_quote']==quote
    proof=args['p_proof_sha256'];assert re.fullmatch('[0-9a-f]{64}',proof);req=UUID(args['p_request'])
    order=one(db,'SELECT marketplace.submit_my_city_commercial_home_checkout(%s,%s,%s,1,%s,%s,true)',req,contract,addr,Jsonb(quote),proof)
    emit({'value':order})
    q,_,_=load(db,buyer,'BUYER')
    assert any(x['order_id']==str(order) and x['order_status']=='ORDER_CREATED' and x['total_minor']==3200 for x in q['rows'])
    p=request(buyer,'fixture-proof-handover')
    assert set(p)=={'order','raw'} and p['order']==str(order) and re.fullmatch('[0-9a-f]{64}',p['raw']) and sha256(p['raw'].encode()).hexdigest()==proof
    emit({'value':{'testOnly':True}})
    return order,req,quote,proof,p['raw']
def ui_action(db,actor,role,action,order,sql,expected,raw=None):
    guard(db,actor)
    public={k:str(v) if isinstance(v,UUID) else v for k,v in expected.items()}
    emit({'stage':{'actor':str(actor),'role':role,'action':action,'order':str(order),'fields':public}})
    q=load(db,actor,role)
    row=next(x for x in q['rows'] if x['order_id']==str(order));assert row['action']==action
    if action=='HANDOVER':
        d=typed(db,actor,'read_my_city_commercial_home_destination',{'p_order':str(order)},'SELECT marketplace.read_my_city_commercial_home_destination(%s)',order)
        assert d['address_review_id']==public['p_destination_review'] and d['test_only'] and d['private_address_access_required']
    method={'ACCEPT':'accept_city_commercial_home_order','PACK':'pack_city_commercial_home','OFFER':'offer_city_commercial_home_dispatch','RECEIVE':'accept_city_commercial_home_custody','HANDOVER':'handover_city_commercial_home'}[action]
    args=request(actor,method);req=UUID(args.pop('p_request'))
    if action=='HANDOVER':
        assert args.pop('p_raw_proof')==raw
    assert args==dict(p_order=str(order),p_confirmed=True,**public)
    if action=='ACCEPT':vals=(order,req)
    elif action=='PACK':vals=(order,expected['p_authorization'],req,expected['p_quantity'],expected['p_seal'],expected['p_evidence'])
    elif action=='OFFER':vals=(order,req,expected['p_evidence'])
    elif action=='RECEIVE':vals=(order,req,expected['p_quantity'],expected['p_seal'],expected['p_evidence'])
    else:vals=(order,req,raw,expected['p_destination_review'],expected['p_evidence'])
    v=one(db,sql,*vals);emit({'value':v})
    current=load(db,actor,role)
    assert not any(x['order_id']==str(order) and x['action']==action for x in current['rows'])
    return v,req

# Native reviewed exact checkout with only positive buyer/SELLER_ACCEPT replaced.
name='gramsetu_city_commercial_home_checkout_test';p=P.parent/'increment-0213-0214'/f'{name}.py'
s=pinned(p,'0f7538076adf6554b99b383bab911aa64ca49909462b2682578efcde53523a42')
for old,new in [
 ("actor(buyer);o=one(submit,req,contract,addr,Jsonb(q),proof);assert one(submit,req,contract,addr,Jsonb(q),proof)==o","actor(buyer);o,req,q,proof,raw_proof=ui_checkout(db,buyer,scope,slot,addr,contract);assert one(submit,req,contract,addr,Jsonb(q),proof)==o"),
 ("actor(seller_actor);a=uuid4();assert one(accept,o,a)==o;assert one(accept,o,a)==o","actor(seller_actor);v,a=ui_action(db,seller_actor,'SELLER','ACCEPT',o,accept,{});assert v==o;assert one(accept,o,a)==o")
]:
    assert s.count(old)==1,old;s=s.replace(old,new)
# Current exact delivered branch now checks actual canonical immutable owner
# receipt in a nested independent transaction, before settlement/return.
old="print('SKIP browser-only receipt restoration')"
assert s.count(old)==1
s=s.replace(old,"exercise_city_commercial_customer_receipt(db,o,buyer,other,'HOME',3200)")
m=types.ModuleType(name);m.__file__=str(p);m.__dict__.update(ui_checkout=ui_checkout,ui_action=ui_action);exec(compile(s,'exact-reviewed-home-checkout-ui','exec'),m.__dict__);sys.modules[name]=m
# Current reviewed 0247 recovery-corrected fixture, same immutable native denial and replay.
name='gramsetu_city_commercial_home_fulfilment_test';p=P.parent/'review-0247'/f'{name}.py'
s=pinned(p,'7de4ab003043f2b8be23a7c77c4873d78b7fba9a6eb69bae5828255e495edb97')
for old,new in [
 ("assert one(pack,o,grant,req,1,seal,evidence)==o;assert one(pack,o,grant,req,1,seal,evidence)==o","v,req=ui_action(db,seller,'SELLER','PACK',o,pack,dict(p_authorization=grant,p_quantity=1,p_seal=seal,p_evidence=evidence));assert v==o;assert one(pack,o,grant,req,1,seal,evidence)==o"),
 ("r=uuid4();assert one(offer,o,r,digest('offered'))==o;assert one(offer,o,r,digest('offered'))==o","v,r=ui_action(db,seller,'SELLER','OFFER',o,offer,dict(p_evidence=digest('offered')));assert v==o;assert one(offer,o,r,digest('offered'))==o"),
 ("assignment=one(custody,o,r,1,seal,digest('received'));assert one(custody,o,r,1,seal,digest('received'))==assignment","assignment,r=ui_action(db,courier,'COURIER','RECEIVE',o,custody,dict(p_quantity=1,p_seal=seal,p_evidence=digest('received')));assert one(custody,o,r,1,seal,digest('received'))==assignment"),
 ("r=uuid4();assert one(handover,o,r,raw,addr,digest('proof'))==o;assert one(handover,o,r,raw,addr,digest('proof'))==o","v,r=ui_action(db,courier,'COURIER','HANDOVER',o,handover,dict(p_destination_review=addr,p_evidence=digest('proof')),raw);assert v==o;assert one(handover,o,r,raw,addr,digest('proof'))==o")
]:
    assert s.count(old)==1,old;s=s.replace(old,new)
m=types.ModuleType(name);m.__file__=str(p);m.__dict__.update(ui_action=ui_action);exec(compile(s,'exact-reviewed-home-fulfilment-ui','exec'),m.__dict__);sys.modules[name]=m
# One order fixture only; do not change any existing test: isolated new review
# runs first full home checkout, not additional unrelated alternate fee/cash case.
name='gramsetu_city_commercial_home_quote_test';p=P.parent/'increment-0213-0214'/f'{name}.py'
s=pinned(p,'c393d4e22c45ee159f81c349ef7f600988b49ce4c9e345bfcb29712fda421403')
old="    with db.transaction(force_rollback=True):\n        exercise_city_commercial_home_checkout(db,dict(buyer=buyer,other=other,verifier=verifier,ops=ops,scope=scope,slot=slot,addr=addr_review,lot=f['lot'],fee_rule='ON_FULL_ORDER_RETURN'))"
assert s.count(old)==1;s=s.replace(old,"    print('SKIP unrelated alternate fee rule in independent HOME UI case; existing canonical fixture untouched')")
m=types.ModuleType(name);m.__file__=str(p);exec(compile(s,'exact-reviewed-home-quote-one-ui-order','exec'),m.__dict__);sys.modules[name]=m
p=P.parent/'increment-0219/gramsetu_city_commercial_franchise_owned_retail_test.py'
s=pinned(p,'d7959dbafdd74514444c456541b5925aa1609f33de37f0b144c5173aa1f0f13f')
marker='        secrets_by_order={}'
assert s.count(marker)==1;s=s[:s.index(marker)]+"        print('PASS isolated UI HOME fixture; prior unrelated pickup/cash tests unchanged')\n"
ns={};exec(compile(s,'exact-reviewed-franchise-native-home-prefix','exec'),ns)
db=DB()
try:
    with redirect_stdout(sys.stderr):
        ns['exercise_city_commercial_franchise_owned_retail'](db)
        assert one(db,'SELECT count(*) FROM marketplace.orders')==0 and one(db,'SELECT count(*) FROM marketplace.payments')==0
        assert one(db,'SELECT count(*) FROM marketplace.city_commercial_home_handovers')==0
        assert one(db,'SELECT count(*) FROM marketplace.city_commercial_home_recovery_events')==0
        assert not one(db,'SELECT gramsetu_ops_private.reviewed_wiring()')
    emit({'done':True,'rolledBack':True})
finally:db.close()
