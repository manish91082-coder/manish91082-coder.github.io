"""Current HOME UI drives actual native fixture order, no real auth or payment provider."""
from pathlib import Path
from hashlib import sha256
from uuid import UUID,uuid4
from secrets import token_bytes
from hmac import new as hmac_new
import time
from contextlib import redirect_stdout
import sys,json,re,types
P=Path(__file__).resolve().parent
for folder in [P.parent/'increment-0219',P.parent/'increment-0215-0217',P.parent/'increment-0213-0214',P.parent]:sys.path.append(str(folder))
from review_bridge import DB
from review_local_errors import Jsonb,DBError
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
SIGNED=None
def native_signed(db,actor,name,args,*,wrong=False,expired=False,nonce=None,session=None,deny=False):
    global SIGNED
    p=SIGNED;assert p and actor==p['actor']
    op={'list_my_city_commercial_home_work':'WORK','list_my_city_commercial_home_address_reviews':'ADDRESSES','list_my_city_commercial_home_checkout_options':'OPTIONS','read_my_city_commercial_home_quote':'QUOTE','submit_my_city_commercial_home_checkout':'SUBMIT'}[name]
    db.execute('RESET ROLE');digest=one(db,'SELECT gramsetu_actor_private.canonical_arg(%s::jsonb)',Jsonb(args))
    nonce=nonce or uuid4();exp=int(time.time())+15 if not expired else int(time.time())-1;ss=session or p['session']
    try:
      with db.transaction(force_rollback=deny):
        db.execute('SET SESSION AUTHORIZATION gs_test_home_buyer')
        ch=one(db,'SELECT gramsetu_home_buyer_runtime.challenge(%s)',p['id'])
        assert ch['actor']==str(actor) and ch['session']==p['session'] and ch['contract']==str(p['contract']) and ch['runtime']==p['runtime'] and ch['manifest']==p['manifest']
        vals=['GS-TEST-HOME-BUYER-CALL-v1',p['id'],actor,p['session'],p['source'],p['archive'],p['runtime'],p['manifest'],p['origin'],p['db'],ch['xid'],ch['pid'],op,sha256(digest.encode()).hexdigest(),nonce,exp]
        sig=hmac_new(p['key'],'|'.join(map(str,vals)).encode(),'sha256').hexdigest()
        result=one(db,'SELECT gramsetu_home_buyer_runtime.execute(%s,%s,%s,%s,%s::jsonb,%s,%s,%s)',p['id'],uuid4() if wrong else actor,ss,op,Jsonb(args),nonce,exp,sig)
        if deny:raise AssertionError('unexpected signed positive')
        return result
    except DBError as e:
      if not deny:raise
      assert e.sqlstate=='42501',(e.sqlstate,e)
    finally:
      db.execute('SET SESSION AUTHORIZATION postgres');db.execute('RESET ROLE');db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(actor,));db.execute('SET LOCAL ROLE authenticated')
def provision_signed(db,buyer,scope,slot,addr,contract):
    global SIGNED
    db.execute('RESET ROLE')
    reviewer=one(db,"SELECT user_id FROM marketplace.platform_roles WHERE platform_role='VERIFIER' AND revoked_at IS NULL ORDER BY user_id LIMIT 1")
    approver=one(db,"SELECT user_id FROM marketplace.platform_roles WHERE platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL ORDER BY user_id LIMIT 1")
    p=dict(id=uuid4(),actor=buyer,session=sha256(str(uuid4()).encode()).hexdigest(),scope=scope,slot=slot,contract=contract,address=addr,source='39decd8fe7eca5fa67db680830ea5000cacdbf33',archive='00d7e2c4cdea51c0929092ab1aa041f7694730d58126d3ab9a105626259bbc8d',runtime='2090bf15026feb965a124408188790d55b0c32418b2f763167b688ac1bbde51b',manifest='340464ced4d45b8e1fff6fa19316e7e4004e7a3afe3e8fd9a68daa91a6388708',origin='https://gramsetu-home-fixture.invalid',db=one(db,'SELECT current_database()'),reviewer=reviewer,approver=approver,expiry=int(time.time())+600,key=token_bytes(32),rk=token_bytes(32),ak=token_bytes(32))
    vals=['GS-TEST-HOME-BUYER-PROFILE-v1',*[p[x] for x in ('id','actor','session','scope','slot','contract','address','source','archive','runtime','manifest','origin','db','reviewer','approver','expiry')],sha256(p['key']).hexdigest()]
    msg='|'.join(map(str,vals)).encode();macs=[hmac_new(p[k],msg,'sha256').hexdigest() for k in ('rk','ak')]
    db.execute('INSERT INTO gramsetu_home_buyer_private.profile VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,decode(%s,%s),decode(%s,%s),decode(%s,%s),%s,%s)',[p[x] for x in ('id','actor','session','scope','slot','contract','address','source','archive','runtime','manifest','origin','db','reviewer','approver','expiry')]+[p['key'].hex(),'hex',p['rk'].hex(),'hex',p['ak'].hex(),'hex',*macs])
    assert not one(db,"SELECT rolcanlogin OR rolinherit OR rolbypassrls OR rolsuper FROM pg_roles WHERE rolname='gs_test_home_buyer'")
    assert not one(db,"SELECT has_table_privilege('gs_test_home_buyer','marketplace.city_commercial_home_checkout_orders','SELECT,INSERT,UPDATE,DELETE')")
    assert not one(db,"SELECT has_function_privilege('gs_test_home_buyer','marketplace.submit_my_city_commercial_home_checkout(uuid,uuid,uuid,integer,jsonb,text,boolean)','EXECUTE')")
    SIGNED=p
    db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(buyer,));db.execute('SET LOCAL ROLE authenticated')
    args={'p_role':'BUYER','p_limit':20}
    native_signed(db,buyer,'list_my_city_commercial_home_work',args,wrong=True,deny=True)
    native_signed(db,buyer,'list_my_city_commercial_home_work',args,expired=True,deny=True)
    native_signed(db,buyer,'list_my_city_commercial_home_work',args,session='a'*64,deny=True)
    n=uuid4();native_signed(db,buyer,'list_my_city_commercial_home_work',args,nonce=n);native_signed(db,buyer,'list_my_city_commercial_home_work',args,nonce=n,deny=True)
    print('PASS signed native HOME buyer role/session/expiry/nonce denial and no raw grants',file=sys.stderr)
    return p


STAFF=None
STAFFOPS={'list_my_city_commercial_home_work':'WORK','read_my_city_commercial_home_destination':'DESTINATION','accept_city_commercial_home_order':'ACCEPT','pack_city_commercial_home':'PACK','offer_city_commercial_home_dispatch':'OFFER','accept_city_commercial_home_custody':'RECEIVE','handover_city_commercial_home':'HANDOVER'}
def staff_native(db,actor,name,args,*,wrong=False,expired=False,nonce=None,session=None,deny=False,other_lane=False,other_profile=None):
    p=other_profile or STAFF;assert p and actor==UUID(p['actor'])
    op=STAFFOPS[name];db.execute('RESET ROLE');digest=one(db,'SELECT gramsetu_actor_private.canonical_arg(%s::jsonb)',Jsonb(args))
    nonce=nonce or uuid4();exp=int(time.time())+15 if not expired else int(time.time())-1;ss=session or p['session']
    lane='gs_test_home_seller' if p['role']=='SELLER' else 'gs_test_home_courier'
    if other_lane:lane='gs_test_home_courier' if lane=='gs_test_home_seller' else 'gs_test_home_seller'
    try:
      with db.transaction(force_rollback=deny):
        db.execute('SET SESSION AUTHORIZATION '+lane)
        ch=one(db,'SELECT gramsetu_home_staff_runtime.challenge(%s)',p['id'])
        assert ch['actor']==str(actor) and ch['session']==p['session'] and ch['order']==p['order'] and ch['role']==p['role'] and ch['runtime']==p['runtime'] and ch['manifest']==p['manifest']
        vals=['GS-TEST-HOME-STAFF-CALL-v1',p['id'],actor,p['session'],p['source'],p['archive'],p['runtime'],p['manifest'],p['origin'],p['db'],ch['xid'],ch['pid'],op,sha256(digest.encode()).hexdigest(),nonce,exp]
        sig=hmac_new(p['key'],'|'.join(map(str,vals)).encode(),'sha256').hexdigest()
        result=one(db,'SELECT gramsetu_home_staff_runtime.execute(%s,%s,%s,%s,%s::jsonb,%s,%s,%s)',p['id'],uuid4() if wrong else actor,ss,op,Jsonb(args),nonce,exp,sig)
        if deny:raise AssertionError('unexpected signed staff success')
        return result
    except DBError as e:
      if not deny:raise
      assert e.sqlstate=='42501',(e.sqlstate,e)
    finally:
      db.execute('SET SESSION AUTHORIZATION postgres');db.execute('RESET ROLE');db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(actor,));db.execute('SET LOCAL ROLE authenticated')
def insert_staff_profile(db,p):
    b={k:v for k,v in p.items() if k not in ('key','rk','ak')}
    canon=one(db,'SELECT gramsetu_actor_private.canonical_arg(%s::jsonb)',Jsonb(b))
    msg=('GS-TEST-HOME-STAFF-PROFILE-v1|'+canon).encode();macs=[hmac_new(p[k],msg,'sha256').hexdigest() for k in ('rk','ak')]
    db.execute('INSERT INTO gramsetu_home_staff_private.profile VALUES(%s,%s::jsonb,decode(%s,%s),decode(%s,%s),decode(%s,%s),%s,%s)',(p['id'],Jsonb(b),p['key'].hex(),'hex',p['rk'].hex(),'hex',p['ak'].hex(),'hex',*macs))
def provision_staff(db,actor,role,action,order,public,raw):
    global STAFF
    db.execute('RESET ROLE')
    reviewer=one(db,"SELECT user_id FROM marketplace.platform_roles WHERE platform_role='VERIFIER' AND revoked_at IS NULL ORDER BY user_id LIMIT 1")
    approver=one(db,"SELECT user_id FROM marketplace.platform_roles WHERE platform_role='OPERATIONS_ADMIN' AND revoked_at IS NULL ORDER BY user_id LIMIT 1")
    scope,slot,contract,addr,route=db.execute('SELECT home_scope_id,slot_id,contract_id,address_review_id,route_id FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=%s',(order,)).fetchone()
    auth=public.get('p_authorization')
    if action in ('OFFER','RECEIVE','HANDOVER'):auth=str(one(db,'SELECT authorization_id FROM marketplace.city_commercial_home_pack_evidence WHERE order_id=%s',order))
    assignment=str(one(db,'SELECT assignment_id FROM marketplace.city_commercial_home_courier_receipts WHERE order_id=%s',order)) if action=='HANDOVER' else None
    rolelane='gs_test_home_seller' if role=='SELLER' else 'gs_test_home_courier'
    assert not one(db,"SELECT rolcanlogin OR rolinherit OR rolbypassrls OR rolsuper FROM pg_roles WHERE rolname=%s",rolelane)
    assert not one(db,"SELECT has_table_privilege(%s,'marketplace.city_commercial_home_checkout_orders','SELECT,INSERT,UPDATE,DELETE')",rolelane)
    assert not one(db,"SELECT has_function_privilege(%s,'marketplace.pack_city_commercial_home(uuid,uuid,uuid,integer,text,text,boolean)','EXECUTE')",rolelane)
    key=token_bytes(32)
    p=dict(id=str(uuid4()),actor=str(actor),session=sha256(str(uuid4()).encode()).hexdigest(),role=role,action=action,order=str(order),scope=str(scope),slot=str(slot),contract=str(contract),address=str(addr),route=str(route),authorization=auth,assignment=assignment,expected=public,proofSha=sha256(raw.encode()).hexdigest() if raw else None,source='39decd8fe7eca5fa67db680830ea5000cacdbf33',archive='00d7e2c4cdea51c0929092ab1aa041f7694730d58126d3ab9a105626259bbc8d',runtime='2090bf15026feb965a124408188790d55b0c32418b2f763167b688ac1bbde51b',manifest='340464ced4d45b8e1fff6fa19316e7e4004e7a3afe3e8fd9a68daa91a6388708',origin='https://gramsetu-home-fixture.invalid',db=one(db,'SELECT current_database()'),reviewer=str(reviewer),approver=str(approver),expiry=int(time.time())+600,keySha=sha256(key).hexdigest(),key=key,rk=token_bytes(32),ak=token_bytes(32))
    insert_staff_profile(db,p);STAFF=p
    db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(actor,));db.execute('SET LOCAL ROLE authenticated')
    args={'p_role':role,'p_limit':20};name='list_my_city_commercial_home_work'
    staff_native(db,actor,name,args,wrong=True,deny=True);staff_native(db,actor,name,args,expired=True,deny=True);staff_native(db,actor,name,args,session='a'*64,deny=True);staff_native(db,actor,name,args,other_lane=True,deny=True)
    n=uuid4();staff_native(db,actor,name,args,nonce=n);staff_native(db,actor,name,args,nonce=n,deny=True)
    if action!='ACCEPT':
        db.execute('RESET ROLE')
        with db.transaction(force_rollback=True):
            db.execute("UPDATE marketplace.city_commercial_home_dispatch_authorizations SET enabled=false,revoked_at=clock_timestamp() WHERE id=%s",(p['authorization'],))
            db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(actor,));db.execute('SET LOCAL ROLE authenticated')
            staff_native(db,actor,name,args,deny=True)
        db.execute('RESET ROLE');db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(actor,));db.execute('SET LOCAL ROLE authenticated')
        print('PASS actual revoked current dispatch authorization denied '+action,file=sys.stderr)

    if action=='HANDOVER':
        db.execute('RESET ROLE');bp={**p,'id':str(uuid4()),'assignment':str(uuid4())};insert_staff_profile(db,bp);db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(actor,));db.execute('SET LOCAL ROLE authenticated');staff_native(db,actor,name,args,other_profile=bp,deny=True)
        print('PASS independent signed wrong courier assignment denied',file=sys.stderr)
    print('PASS separate signed HOME staff '+action+' wrong actor/session/lane/expiry/nonce and no raw grants',file=sys.stderr)
    return p
def revoke_staff(db,actor):
    global STAFF
    db.execute('RESET ROLE');db.execute('INSERT INTO gramsetu_home_staff_private.revocations VALUES(%s)',(STAFF['id'],));db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(actor,));db.execute('SET LOCAL ROLE authenticated')
    staff_native(db,actor,'list_my_city_commercial_home_work',{'p_role':STAFF['role'],'p_limit':20},deny=True);STAFF=None

def typed(db,actor,name,args,sql,*vals):
    guard(db,actor);request(actor,name,args)
    v=native_signed(db,actor,name,args) if SIGNED and actor==SIGNED['actor'] else staff_native(db,actor,name,args) if STAFF and str(actor)==STAFF['actor'] else one(db,sql,*vals);emit({'value':v});return v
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
    guard(db,buyer);p=provision_signed(db,buyer,scope,slot,addr,contract);emit({'stage':{'actor':str(buyer),'role':'BUYER','action':'CHECKOUT','scope':str(scope),'contract':str(contract),'amountMinor':3200,'session':p['session'],'profile':str(p['id']),'slot':str(slot),'address':str(addr),'runtime':p['runtime'],'manifest':p['manifest']}})
    _,addresses,opts=load(db,buyer,'BUYER')
    assert any(a['review_id']==str(addr) and a['confirmed'] and a['review_current'] for a in addresses)
    assert any(o['contract_id']==str(contract) and o['scope_id']==str(scope) and o['slot_id']==str(slot) for o in opts['rows'])
    quote_args={'p_scope_id':str(scope),'p_slot_id':str(slot),'p_address_review_id':str(addr),'p_quantity':1}
    native_signed(db,buyer,'read_my_city_commercial_home_quote',{**quote_args,'p_slot_id':str(uuid4())},deny=True)
    quote=typed(db,buyer,'read_my_city_commercial_home_quote',quote_args,'SELECT marketplace.read_my_city_commercial_home_quote(%s,%s,%s,1)',scope,slot,addr)
    assert quote['status']=='REVIEW_ONLY_NOT_BOOKABLE' and quote['total_minor']==3200 and not quote['reserved']
    args=request(buyer,'submit_my_city_commercial_home_checkout')
    assert set(args)=={'p_request','p_contract','p_address_review','p_quantity','p_quote','p_proof_sha256','p_confirmed'}
    assert args['p_contract']==str(contract) and args['p_address_review']==str(addr) and args['p_quantity']==1 and args['p_confirmed'] is True and args['p_quote']==quote
    proof=args['p_proof_sha256'];assert re.fullmatch('[0-9a-f]{64}',proof);req=UUID(args['p_request'])
    native_signed(db,buyer,'submit_my_city_commercial_home_checkout',{**args,'p_address_review':str(uuid4())},deny=True)
    order=UUID(native_signed(db,buyer,'submit_my_city_commercial_home_checkout',args));assert native_signed(db,buyer,'submit_my_city_commercial_home_checkout',args)==str(order)
    native_signed(db,buyer,'submit_my_city_commercial_home_checkout',{**args,'p_request':str(uuid4())},deny=True)
    emit({'value':order})
    q,_,_=load(db,buyer,'BUYER')
    assert any(x['order_id']==str(order) and x['order_status']=='ORDER_CREATED' and x['total_minor']==3200 for x in q['rows'])
    p=request(buyer,'fixture-proof-handover')
    assert set(p)=={'order','raw'} and p['order']==str(order) and re.fullmatch('[0-9a-f]{64}',p['raw']) and sha256(p['raw'].encode()).hexdigest()==proof
    emit({'value':{'testOnly':True}})
    db.execute('RESET ROLE');db.execute('INSERT INTO gramsetu_home_buyer_private.revocations VALUES(%s)',(SIGNED['id'],));db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(buyer,));db.execute('SET LOCAL ROLE authenticated')
    native_signed(db,buyer,'list_my_city_commercial_home_work',{'p_role':'BUYER','p_limit':20},deny=True)
    print('PASS signed HOME native revoked profile denied after actual order',file=sys.stderr)
    globals()['SIGNED']=None
    return order,req,quote,proof,p['raw']
def ui_action(db,actor,role,action,order,sql,expected,raw=None):
    guard(db,actor)
    public={k:str(v) if isinstance(v,UUID) else v for k,v in expected.items()}
    p=provision_staff(db,actor,role,action,order,public,raw);emit({'stage':{'actor':str(actor),'role':role,'action':action,'order':str(order),'fields':public,**{k:p[k] for k in ('session','scope','contract','slot','address','runtime','manifest')},'profile':p['id']}})
    q=load(db,actor,role)
    row=next(x for x in q['rows'] if x['order_id']==str(order));assert row['action']==action
    if action=='HANDOVER':
        d=typed(db,actor,'read_my_city_commercial_home_destination',{'p_order':str(order)},'SELECT marketplace.read_my_city_commercial_home_destination(%s)',order)
        assert d['address_review_id']==public['p_destination_review'] and d['test_only'] and d['private_address_access_required']
    method={'ACCEPT':'accept_city_commercial_home_order','PACK':'pack_city_commercial_home','OFFER':'offer_city_commercial_home_dispatch','RECEIVE':'accept_city_commercial_home_custody','HANDOVER':'handover_city_commercial_home'}[action]
    args=request(actor,method);signed_args=dict(args);req=UUID(args.pop('p_request'))
    if action=='HANDOVER':
        assert args.pop('p_raw_proof')==raw
    assert args==dict(p_order=str(order),p_confirmed=True,**public)
    if action=='ACCEPT':vals=(order,req)
    elif action=='PACK':vals=(order,expected['p_authorization'],req,expected['p_quantity'],expected['p_seal'],expected['p_evidence'])
    elif action=='OFFER':vals=(order,req,expected['p_evidence'])
    elif action=='RECEIVE':vals=(order,req,expected['p_quantity'],expected['p_seal'],expected['p_evidence'])
    else:vals=(order,req,raw,expected['p_destination_review'],expected['p_evidence'])
    staff_native(db,actor,method,{**signed_args,'p_order':str(uuid4())},deny=True)
    v=UUID(staff_native(db,actor,method,signed_args));assert staff_native(db,actor,method,signed_args)==str(v)
    staff_native(db,actor,method,{**signed_args,'p_request':str(uuid4())},deny=True)
    emit({'value':v})
    current=load(db,actor,role)
    assert not any(x['order_id']==str(order) and x['action']==action for x in current['rows']);revoke_staff(db,actor)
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
# New independent availability hook in the exact unchanged center-return fixture.
from importlib.util import spec_from_file_location,module_from_spec
spec=spec_from_file_location('home_reverse_availability_test',P/'home-reverse-availability-test.py')
av=module_from_spec(spec);spec.loader.exec_module(av)
name='gramsetu_city_commercial_home_return_refund_test';q=P.parent/'increment-0213-0214'/f'{name}.py'
s=pinned(q,'c94d819ef339e425ecfc0400ca2cd5afff690c3cfe1effe8f67af0946085d615')
needle='    from gramsetu_city_commercial_home_release_test import exercise_city_commercial_home_release'
assert s.count(needle)==1;s=s.replace(needle,'    availability_check(db,order,buyer,other,contract)\n'+needle)
m=types.ModuleType(name);m.__file__=str(q);m.__dict__.update(availability_check=av.exercise);exec(compile(s,'exact-home-return-availability-check','exec'),m.__dict__);sys.modules[name]=m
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
