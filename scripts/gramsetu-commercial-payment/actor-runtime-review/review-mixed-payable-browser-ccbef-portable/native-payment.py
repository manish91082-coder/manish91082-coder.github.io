from uuid import uuid4,UUID
from hashlib import sha256
from secrets import token_bytes
from hmac import new as hmac_new
import time,sys,json,subprocess,os
from pathlib import Path
P=Path(__file__).resolve().parent
from review_local_errors import DBError,Jsonb
S='ccbef46f28315c0eec73a9c640e77781ff9c5298';A='52e4f31ff26a4d84c00378307ee0266de28376d8b2216eabccbee9535fc47ae1'
def digest(x):return sha256(x.encode()).hexdigest()
def exercise_payment_group(db,f,group,po,ho,stage):
 def run(s,*a):return db.execute(s,a)
 def one(s,*a):return run(s,*a).fetchone()[0]
 def trusted():run('SET SESSION AUTHORIZATION postgres');run('RESET ROLE')
 buyer,other,rv,ops=(f[k] for k in ('buyer','other','verifier','ops'))
 trusted()
 assert not one("SELECT has_schema_privilege('authenticated','gs_mixed_payment_runtime','USAGE')")
 assert not one("SELECT has_table_privilege('gs_test_mixed_payment','gs_mixed_payment_private.consents','INSERT,UPDATE,DELETE,SELECT')")
 assert not one("SELECT has_function_privilege('gs_test_mixed_payment','marketplace.commercial_gateway_claim_intent(uuid,uuid,text,text)','EXECUTE')")
 dbname=one('SELECT current_database()')
 def merchant(o,journey):
  table='marketplace.city_commercial_checkout_orders' if journey=='PICKUP' else 'marketplace.city_commercial_home_checkout_orders'
  return one("SELECT jsonb_build_object('scope',h.merchant_scope_id,'account',a.id,'provider',a.provider_account_id,'amount',h.amount_minor) FROM "+table+" h JOIN marketplace.commercial_merchant_seller_scopes s ON s.id=h.merchant_scope_id JOIN marketplace.commercial_merchant_accounts a ON a.id=s.merchant_account_id WHERE h.order_id=%s",o)
 pm=merchant(po,'PICKUP');hm=merchant(ho,'HOME');assert pm['account']!=hm['account'] and pm['provider']!=hm['provider'] and (pm['amount'],hm['amount'])==(3000,3200)
 keys=['id','actor','session','op','group','order','scope','account','amount','source','archive','db','reviewer','approver','expiry']
 def issue(op='READ',order=None,m=None,u=buyer,wrong_review=False,sid=None):
  trusted();p=dict(id=uuid4(),actor=u,session=sid or digest(str(uuid4())),op=op,group=group,order=order,scope=m['scope'] if m else None,account=m['account'] if m else None,amount=m['amount'] if m else None,source=S,archive=A,db=dbname,reviewer=rv,approver=ops,expiry=int(time.time())+240,key=token_bytes(32),rk=token_bytes(32),ak=token_bytes(32))
  vals=[p[k] if p[k] is not None else '-' for k in keys];msg='|'.join(map(str,['GS-MIXED-PAYMENT-PROFILE-v1',*vals,sha256(p['key']).hexdigest()])).encode();mac=[hmac_new(p[k],msg,'sha256').hexdigest() for k in ('rk','ak')]
  if wrong_review:mac[0]='a'*64
  run('INSERT INTO gs_mixed_payment_private.profile VALUES('+','.join(['%s']*len(keys))+',decode(%s,%s),decode(%s,%s),decode(%s,%s),%s,%s)',*[p[k] for k in keys],p['key'].hex(),'hex',p['rk'].hex(),'hex',p['ak'].hex(),'hex',*mac)
  return p
 def call(p,a,*,deny=None,wrong_actor=False,wrong_session=False,expired=False,wrong_mac=False,nonce=None,op=None):
  trusted();d=digest(one('SELECT gramsetu_actor_private.canonical_arg(%s::jsonb)',Jsonb(a)));n=nonce or uuid4();exp=int(time.time())+(-1 if expired else 15);o=op or p['op']
  try:
   with db.transaction(force_rollback=deny is not None):
    run('SET SESSION AUTHORIZATION gs_test_mixed_payment');c=one('SELECT gs_mixed_payment_runtime.challenge(%s)',p['id'])
    assert c['groupRequest']==str(group) and c['source']==S and c['session']==p['session']
    sig=hmac_new(p['key'],'|'.join(map(str,['GS-MIXED-PAYMENT-CALL-v1',p['id'],p['actor'],p['session'],S,A,dbname,c['xid'],c['pid'],o,d,n,exp])).encode(),'sha256').hexdigest()
    z=one('SELECT gs_mixed_payment_runtime.execute(%s,%s,%s,%s,%s::jsonb,%s,%s,%s)',p['id'],uuid4() if wrong_actor else p['actor'],'a'*64 if wrong_session else p['session'],o,Jsonb(a),n,exp,'a'*64 if wrong_mac else sig)
    if deny:raise AssertionError('unexpected per-line payment')
    return z
  except DBError as e:
   if not deny:raise
   assert e.sqlstate==deny,(e.sqlstate,deny,str(e))
  finally:trusted()
 def args(o,m):return {'groupRequest':str(group),'orderId':str(o),'requestId':str(uuid4()),'amountMinor':m['amount'],'confirmed':True}
 read={'groupRequest':str(group)};pr=issue()
 def status():
  v=call(pr,read);assert v['status']=='SEPARATE_LINE_STATUS' and v['originalMinor']==6200 and v['originalFeeMinor']==700 and v['aggregateChargeAllowed'] is False
  assert sum(v[k] for k in ('pendingSellerMinor','declinedMinor','cancelledMinor','unresolvedMinor','payableMinor','capturedMinor'))==6200
  assert [x['orderId'] for x in v['lines']]==[str(po),str(ho)] and not any(k in str(v) for k in ('merchant_account','providerOrderId','buyerUserId'))
  return v
 def by(v):return {x['journey']:x for x in v['lines']}
 def count(o):return one('SELECT count(*) FROM marketplace.payments WHERE order_id=%s',o)
 def state(o):
  return one("SELECT jsonb_build_object('order',(SELECT to_jsonb(o) FROM marketplace.orders o WHERE id=%s),'payments',(SELECT coalesce(jsonb_agg(to_jsonb(p)),'[]'::jsonb) FROM marketplace.payments p WHERE order_id=%s),'intent',(SELECT to_jsonb(i) FROM marketplace.commercial_payment_intents i WHERE order_id=%s),'journal',(SELECT coalesce(jsonb_agg(to_jsonb(j)),'[]'::jsonb) FROM marketplace.commercial_capture_journal j JOIN marketplace.payments p ON p.id=j.payment_id WHERE p.order_id=%s))",o,o,o,o)
 def denied_any(sql,*a):
  try:
   with db.transaction(force_rollback=True):one(sql,*a)
  except DBError:return
  raise AssertionError('wrong canonical merchant/provider operation allowed')
 def claim(o,m,sid=None,request_id=None):
  p=issue('CLAIM',o,m,sid=sid);b=args(o,m);
  if request_id:b['requestId']=request_id
  n=uuid4();v=call(p,b,nonce=n)
  assert v=={'status':'TEST_CLAIM_RECORDED_STATUS_ONLY','orderId':str(o),'amountMinor':m['amount'],'mode':'test','retryAllowed':False,'aggregateChargeAllowed':False}
  call(p,b,nonce=n,deny='42501');call(p,b,deny='55000');assert count(o)==1
  row=one("SELECT jsonb_build_object('pid',i.payment_id,'claim',i.claim_id,'receipt',i.receipt,'state',i.state) FROM marketplace.commercial_payment_intents i JOIN marketplace.payments p ON p.id=i.payment_id WHERE i.order_id=%s AND p.amount*100=%s AND i.merchant_account_id=%s",o,m['amount'],m['account'])
  assert row['state']=='CLAIMED';return row
 def capture(o,m,other_m,z):
  complete='SELECT marketplace.commercial_gateway_complete_intent(%s,%s,%s,%s,%s,%s,%s)'
  record='SELECT marketplace.commercial_gateway_record_evidence(%s,%s,%s,%s,%s,%s,%s,%s)'
  pr='order_QA'+uuid4().hex;pay='pay_QA'+uuid4().hex;edge='evt_'+uuid4().hex;proof=digest(str(uuid4()))
  denied_any(complete,z['pid'],z['claim'],other_m['provider'],'test',pr,'created',z['receipt'])
  assert one(complete,z['pid'],z['claim'],m['provider'],'test',pr,'created',z['receipt'])['state']=='OPEN'
  event={'providerPaymentId':pay,'providerOrderId':pr,'amountMinor':m['amount'],'currency':'INR','providerState':'captured','captured':True,'amountRefundedMinor':0,'captureCandidate':False}
  denied_any(record,other_m['provider'],'test','PAYMENT_FETCH',edge,proof,z['pid'],o,Jsonb(event))
  # Incorrect amount must not become an allocated capture; review branch is
  # tested in nested rollback so original correct provider evidence is intact.
  with db.transaction(force_rollback=True):
   bad={**event,'amountMinor':event['amountMinor']+1}
   try:r=one(record,m['provider'],'test','PAYMENT_FETCH','evt_'+uuid4().hex,digest('bad amount '+str(uuid4())),z['pid'],o,Jsonb(bad));assert r['result']!='COMMITTED'
   except DBError:pass
  v=one(record,m['provider'],'test','PAYMENT_FETCH',edge,proof,z['pid'],o,Jsonb(event));assert v['result']=='COMMITTED'
  assert one(record,m['provider'],'test','PAYMENT_FETCH',edge,proof,z['pid'],o,Jsonb(event))['result']=='DUPLICATE'
  assert one("SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=%s AND merchant_account_id=%s AND amount_minor=%s AND credit_account='ORDER_FUNDS_PENDING_ALLOCATION'",z['pid'],m['account'],m['amount'])==1
  assert count(o)==1
 v=status()
 if stage=='PENDING':
  assert v['pendingSellerMinor']==6200 and v['payableMinor']==0
  call(issue('CLAIM',po,pm),args(po,pm),deny='55000');call(issue('CLAIM',ho,hm),args(ho,hm),deny='55000')
  assert count(po)==count(ho)==0
  foreign=call(issue(u=other),read);assert foreign=={'groupRequest':str(group),'status':'NO_MATCH','retryAllowed':False}
  call(pr,read,wrong_actor=True,deny='42501');call(pr,read,wrong_session=True,deny='42501');call(pr,read,expired=True,deny='42501');call(pr,read,wrong_mac=True,deny='42501');call(issue(wrong_review=True),read,deny='42501')
  print('PASS mixed payment pending both lines never payable; current owner projection/foreign and signed transport denial')
 elif stage=='DECLINED':
  assert v['payableMinor']==3000 and v['declinedMinor']==3200 and by(v)['HOME']['newPaymentAllowed'] is False and by(v)['PICKUP']['newPaymentAllowed'] is True
  call(issue('CLAIM',ho,hm),args(ho,hm),deny='55000')
  prior=state(ho);z=claim(po,pm);capture(po,pm,hm,z);v=status()
  assert v['capturedMinor']==3000 and v['declinedMinor']==3200 and v['payableMinor']==0 and state(ho)==prior and count(ho)==0
  print('PASS mixed rejected HOME no payment; only independently accepted pickup mock capture3000, exact separate merchant, HOME unchanged')
 elif stage=='ACCEPTED':
  assert v['payableMinor']==6200 and v['capturedMinor']==0
  # Nested browser test: same exact mixed native group, real local HTTPS,
  # separate explicit line confirmation, uncertain pickup remains untouched.
  with db.transaction(force_rollback=True):
   before_pickup,before_home=state(po),state(ho);admitted={};views={};claims=set();pickup_unknown=None;proc=None
   def canonical(v):return json.dumps(v,sort_keys=True,ensure_ascii=False,separators=(',',':'))
   try:
    proc=subprocess.Popen(['node',str(P/'browser-driver.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
    def send(v):proc.stdin.write(json.dumps(v,ensure_ascii=False,default=str)+'\n');proc.stdin.flush()
    send({'owner':str(buyer),'other':str(other),'groupRequest':str(group),'pickupOrder':str(po),'homeOrder':str(ho)})
    while True:
     line=proc.stdout.readline();assert line,'mixed payable browser closed without outcome'
     m=json.loads(line);kind=m['kind']
     if kind=='result':
      assert claims=={po,ho} and m['claims']==2 and m['ownerRead'] and m['foreignDenied']
      v=status();assert v['unresolvedMinor']==3000 and v['capturedMinor']==3200 and v['payableMinor']==0
      assert state(po)==pickup_unknown and count(po)==count(ho)==1
      break
     try:
      u=UUID(m['actor']);sid=m['sid'];assert u in (buyer,other) and len(sid)==64 and all(x in 'abcdef0123456789' for x in sid)
      if kind=='admit':
       o=m['operation'];assert o in ('CLAIM','READ') and (o!='CLAIM' or u==buyer)
       admitted[(u,sid)]=o;send({'value':True});continue
      if kind=='status':
       assert (u,sid) in admitted and m['groupRequest']==str(group)
       profile=issue('READ',u=u,sid=sid);v=call(profile,read);views[(u,sid)]=(v,digest(canonical(v)))
       if u!=buyer:assert v=={'groupRequest':str(group),'status':'NO_MATCH','retryAllowed':False}
       send({'value':v});continue
      if kind=='claim':
       x=m['args'];assert set(x)=={'groupRequest','orderId','amountMinor','requestId','confirmed','statusDigest'} and u==buyer and admitted.get((u,sid))=='CLAIM' and x['groupRequest']==str(group) and x['confirmed'] is True
       old,ds=views.pop((u,sid));assert x['statusDigest']==ds
       order=UUID(x['orderId']);assert order in (po,ho) and order not in claims and UUID(x['requestId'])
       merchant=pm if order==po else hm;other_m=hm if order==po else pm
       l=next(z for z in old['lines'] if z['orderId']==str(order));assert l['state']=='AWAITING_SEPARATE_CONFIRMATION' and l['payableMinor']==x['amountMinor']==merchant['amount']
       claims.add(order);paid=claim(order,merchant,sid,x['requestId'])
       if order==po:
        one('SELECT marketplace.commercial_gateway_mark_ambiguous(%s,%s,%s,%s,NULL)',paid['pid'],paid['claim'],merchant['provider'],'test');pickup_unknown=state(po)
       else:
        assert pickup_unknown is not None;capture(order,merchant,other_m,paid);assert state(po)==pickup_unknown
       send({'value':{'status':'TEST_STATUS_CHECK_REQUIRED','orderId':str(order),'amountMinor':merchant['amount'],'mode':'test'}});continue
      raise AssertionError('unexpected typed payment bridge operation')
     except DBError as e:send({'error':e.sqlstate})
    proc.stdin.close();assert proc.wait(timeout=15)==0
   finally:
    if proc and proc.poll() is None:proc.terminate();proc.wait(timeout=15)
   print('PASS actual rich-shell private original review derivative TLS typed per-line mixed payments: unknown pickup status-only, HOME independently confirmed canonical mock capture, fresh owner read and foreign denied')
  assert state(po)==before_pickup and state(ho)==before_home
  print('PASS joined mixed payable browser native branch rollback before existing native allocation tests')

  cp=issue('CLAIM',po,pm);b=args(po,pm)
  call(cp,{**b,'amountMinor':6200},deny='42501');call(cp,{**b,'confirmed':False},deny='42501');call(cp,{**b,'orderId':str(ho)},deny='42501')
  call(issue('CLAIM',po,{**pm,'account':hm['account']}),b,deny='42501');call(issue('CLAIM',po,pm,u=other),b,deny='42501')
  with db.transaction(force_rollback=True):
   run('INSERT INTO gs_mixed_payment_private.revocations VALUES(%s)',cp['id']);call(cp,b,deny='42501')
  with db.transaction(force_rollback=True):
   z=claim(po,pm);one('SELECT marketplace.commercial_gateway_mark_ambiguous(%s,%s,%s,%s,NULL)',z['pid'],z['claim'],pm['provider'],'test')
   v=status();assert v['unresolvedMinor']==3000 and v['payableMinor']==3200 and by(v)['PICKUP']['state']=='STATUS_ONLY_UNKNOWN'
   old=state(po);call(issue('CLAIM',po,pm),args(po,pm),deny='55000');zh=claim(ho,hm);capture(ho,hm,pm,zh);v=status()
   assert v['unresolvedMinor']==3000 and v['capturedMinor']==3200 and v['payableMinor']==0 and state(po)==old
   print('PASS independently payable HOME mock capture3200 while pickup remains exact ambiguous STATUS_ONLY_UNKNOWN3000; no second claim')
  # Separate native branch both accepted; one exact claim/capture per merchant.
  z=claim(po,pm);capture(po,pm,hm,z);v=status();assert v['capturedMinor']==3000 and v['payableMinor']==3200
  zh=claim(ho,hm);capture(ho,hm,pm,zh);v=status();assert v['capturedMinor']==6200 and v['payableMinor']==0 and v['unresolvedMinor']==0
  assert count(po)==count(ho)==1
  assert one('SELECT count(DISTINCT merchant_account_id) FROM marketplace.commercial_payment_intents WHERE order_id IN(%s,%s)',po,ho)==2
  assert one('SELECT count(*) FROM gs_mixed_payment_private.consents WHERE order_id IN(%s,%s)',po,ho)==2
  assert one("SELECT count(*) FROM marketplace.city_commercial_settlement_allocations WHERE order_id IN(%s,%s)",po,ho)==0
  print('PASS both separately confirmed canonical mock captures3000+3200, distinct merchants and journals, wrong merchant/amount/foreign/replay denied, no aggregate charge or payout')
 else:raise AssertionError(stage)
 trusted()
