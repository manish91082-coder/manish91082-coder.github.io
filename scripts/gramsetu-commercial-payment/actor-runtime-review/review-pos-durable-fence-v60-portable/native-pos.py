from pathlib import Path
from hashlib import sha256
from secrets import token_bytes
from hmac import new as mac
from uuid import uuid4
import sys,time,subprocess,json
P=Path(__file__).resolve().parent
for path in [P.parent/'increment-0219',P.parent/'increment-0215-0217',P.parent/'increment-0213-0214',P.parent]:sys.path.append(str(path))
from review_bridge import DB
from review_local_errors import DBError,Jsonb
S='72975fa90604c6e550518d8f64f4971e88adb976';A='03f4b68e25f1123a061949b4ebf72acdfe92c4485059fa225192f58360e26fb7';M='23d9880cd9bf99dfc9dc12f34a92b9ec9db5a9bd5c8d2b3c3b83b117b5e09241';O='https://gs-pos-reviewed.invalid'
def digest(x):return sha256(x.encode()).hexdigest()
def exercise_pos(db,f):
 def run(s,*a):return db.execute(s,a)
 def one(s,*a):return run(s,*a).fetchone()[0]
 def trusted():run('SET SESSION AUTHORIZATION postgres');run('RESET ROLE')
 def actor(u):trusted();run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(u));run('SET LOCAL ROLE authenticated')
 def deny(sql,*a,code=None):
  try:
   with db.transaction(force_rollback=True):one(sql,*a)
  except DBError as e:
   if code:assert e.sqlstate==code,(e.sqlstate,code,str(e))
   return
  raise AssertionError('unexpected allowed '+sql)
 buyer,other,verifier,ops,scope,title,operator,member,listing,slot,lot=(f[k] for k in ('buyer','other','verifier','ops','retail_scope','title','operator','member','listing','slot','lot'))
 trusted()
 assert not one("SELECT has_schema_privilege('authenticated','gs_pos_review_runtime','USAGE')")
 assert not one("SELECT has_table_privilege('gs_test_pos_review','gs_pos_review_private.packets','SELECT,INSERT,UPDATE,DELETE')")
 assert not one("SELECT has_function_privilege('gs_test_pos_review','marketplace.confirm_city_commercial_pos_test_reconciliation(uuid,uuid,integer,integer,integer,uuid,text,boolean)','EXECUTE')")
 assert one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',title)==1
 dbname=one('SELECT current_database()');terminal,marker,allot,req=(uuid4() for _ in range(4))
 run('INSERT INTO marketplace.city_pos_test_terminals(id,operator_user_id) VALUES(%s,%s)',terminal,operator)
 one('SELECT marketplace.enroll_city_pos_test_terminal_queue(%s,%s,%s)',operator,terminal,marker)
 grant=one("INSERT INTO marketplace.city_commercial_pos_test_authorizations(offer_scope_id,title_lot_id,terminal_id,operator_member_id,verifier_id,ops_id,permission_sha256,approved_at,valid_until,max_quantity,enabled) VALUES(%s,%s,%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 hour',1,true) RETURNING id",scope,title,terminal,member,verifier,ops,digest('gate'))
 assert one('SELECT marketplace.allocate_city_commercial_pos_test(%s,%s,%s,%s,%s,%s,1,true)',allot,req,grant,operator,terminal,marker)==allot
 assert one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',title)==0
 old_lot=one('SELECT to_jsonb(x) FROM marketplace.inventory_lots x WHERE id=%s',lot)
 actor(buyer);deny('SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)',scope,slot,code='55000');trusted()
 packet,close,evidence=uuid4(),uuid4(),uuid4();exp=int(time.time())+240
 run('INSERT INTO gs_pos_review_private.packets VALUES(%s,%s,%s,%s,%s,%s,%s,1,0,1,%s)',packet,allot,ops,verifier,close,evidence,digest('reviewed physical count'),exp)
 psha=one('SELECT gs_pos_review_private.packet_digest(x) FROM gs_pos_review_private.packets x WHERE id=%s',packet)
 def issue(u,role,operation='READ',bad=False,expiry=None,session=None):
  trusted();p=dict(id=uuid4(),actor=u,session=session or digest(str(uuid4())),role=role,operation=operation,allot=allot,packet=packet if operation=='CLOSE' else None,packetsha=psha if operation=='CLOSE' else '0'*64,source=S,archive=A,manifest=M,origin=O,db=dbname,reviewer=verifier,approver=ops,expiry=expiry or exp,key=token_bytes(32),rk=token_bytes(32),ak=token_bytes(32))
  keys=['id','actor','session','role','operation','allot','packet','packetsha','source','archive','manifest','origin','db','reviewer','approver','expiry']
  msg='|'.join(map(str,['GS-POS-PROFILE-v1',*[p[k] if p[k] is not None else '-' for k in keys],sha256(p['key']).hexdigest()])).encode()
  sig=[mac(p[k],msg,'sha256').hexdigest() for k in ('rk','ak')]
  if bad:sig[0]='a'*64
  run('INSERT INTO gs_pos_review_private.profiles VALUES('+','.join(['%s']*len(keys))+',decode(%s,%s),decode(%s,%s),decode(%s,%s),%s,%s)',*[p[k] for k in keys],p['key'].hex(),'hex',p['rk'].hex(),'hex',p['ak'].hex(),'hex',*sig)
  return p
 def call(p,op,args,want=None,nonce=None,wrong=False):
  trusted();n=nonce or uuid4();ex=int(time.time())+15;d=digest(one('SELECT gramsetu_actor_private.canonical_arg(%s::jsonb)',Jsonb(args)))
  try:
   with db.transaction(force_rollback=want is not None):
    run('SET SESSION AUTHORIZATION gs_test_pos_review');c=one('SELECT gs_pos_review_runtime.challenge(%s)',p['id'])
    sig=mac(p['key'],'|'.join(map(str,['GS-POS-CALL-v1',p['id'],p['actor'],p['session'],S,A,M,O,dbname,c['xid'],c['pid'],op,d,n,ex])).encode(),'sha256').hexdigest()
    v=one('SELECT gs_pos_review_runtime.execute(%s,%s,%s,%s,%s::jsonb,%s,%s,%s)',p['id'],p['actor'],'a'*64 if wrong else p['session'],op,Jsonb(args),n,ex,sig)
    if want:raise AssertionError('unexpected success')
    return v
  except DBError as e:
   if not want:raise
   assert e.sqlstate==want,(e.sqlstate,want,str(e))
  finally:trusted()
 sp=issue(operator,'SELLER');op=issue(ops,'OPS','CLOSE');foreign=issue(other,'SELLER')
 assert call(sp,'LIST',{})['rows'][0]['packet'] is None
 assert call(foreign,'LIST',{})['rows']==[]
 args={'packetId':str(packet),'confirmed':True};q=call(op,'LIST',{})['rows'][0]
 assert q['packet']['packetId']==str(packet) and q['packet']['counted']==1 and q['held']==1 and q['closeId'] is None
 assert all(k not in str(q) for k in ('evidence_ref','evidence_sha256','terminal_id'))
 call(sp,'CLOSE',args,'42501');call(op,'CLOSE',{**args,'confirmed':False},'42501');call(op,'CLOSE',{**args,'evidence_ref':str(uuid4())},'42501');call(op,'CLOSE',{**args,'packetId':str(uuid4())},'42501');call(op,'CLOSE',args,'42501',wrong=True);call(issue(ops,'OPS','CLOSE',bad=True),'CLOSE',args,'42501')
 with db.transaction(force_rollback=True):
  run('INSERT INTO gs_pos_review_private.packet_revocations VALUES(%s)',packet);call(op,'CLOSE',args,'42501')
 with db.transaction(force_rollback=True):
  run('INSERT INTO gs_pos_review_private.revocations VALUES(%s)',op['id']);call(op,'CLOSE',args,'42501')
 with db.transaction(force_rollback=True):
  # Actual recorded sale makes pre-reviewed remaining quantity stale. No stock restore.
  one('SELECT marketplace.replay_city_commercial_pos_test_receipt(%s,%s,%s,%s,%s,1)',uuid4(),allot,operator,terminal,marker)
  assert call(op,'LIST',{})['rows'][0]['packet'] is None
  call(op,'CLOSE',args,'55000')
 assert one('SELECT count(*) FROM marketplace.city_pos_test_closures WHERE allotment_id=%s',allot)==0
 # Actual canonical native typed request route; independently durable issuer
 # store remains outside the nested disposable canonical fixture.
 for outcome in ('ROLLED_BACK','COMMITTED','ACK_BEFORE_NATIVE'):
  with db.transaction(force_rollback=True):
   profiles={};closes=0;proc=None
   try:
    proc=subprocess.Popen(['node',str(P/'native-driver.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
    def send(x):proc.stdin.write(json.dumps(x,default=str,ensure_ascii=False)+'\n');proc.stdin.flush()
    send(dict(ops=ops,operator=operator,other=other,allotmentId=allot,packetId=packet,packetSha256=psha,closeId=close,evidenceSha256=digest('reviewed physical count'),database=dbname,validUntilMs=exp*1000,outcome=outcome))
    while True:
     raw=proc.stdout.readline();assert raw,'native bridge ended unexpectedly';m=json.loads(raw);kind=m['kind']
     if kind=='result':
      assert m['closes']==closes==(0 if outcome=='ACK_BEFORE_NATIVE' else 1)
      assert one('SELECT count(*) FROM marketplace.city_pos_test_closures WHERE allotment_id=%s',allot)==(1 if outcome=='COMMITTED' else 0)
      assert one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',title)==(1 if outcome=='COMMITTED' else 0)
      assert one('SELECT count(*) FROM marketplace.payments')==0
      assert one('SELECT to_jsonb(x) FROM marketplace.inventory_lots x WHERE id=%s',lot)==old_lot
      break
     try:
      u=m['actor'];sid=m['sid'];assert u in map(str,(ops,operator,other)) and len(sid)==64 and all(c in '0123456789abcdef' for c in sid)
      if kind=='admit':
       role=m['role'];operation=m['operation'];assert role==('OPS' if u==str(ops) else 'SELLER') and operation in ('READ','CLOSE') and (operation!='CLOSE' or u==str(ops))
       profiles[(u,sid)]=issue(u,role,operation,session=sid);send({'value':True});continue
      profile=profiles[(u,sid)]
      if kind=='list':send({'value':call(profile,'LIST',{})});continue
      if kind=='verify':
       assert u==str(ops) and profile['operation']=='CLOSE'
       assert m['packetSha256']==psha and m['evidenceSha256']==digest('reviewed physical count')
       assert m['args']==args
       row=call(profile,'LIST',{})['rows'][0]
       send({'value':row['packet']['packetId']==str(packet) and row['packet']['counted']==1 and row['held']==1});continue
      if kind=='close':
       assert u==str(ops) and profile['operation']=='CLOSE' and m['args']==args and closes==0
       nonce=m['nativeNonce'];assert len(nonce)==36
       if outcome=='ROLLED_BACK':
        with db.transaction(force_rollback=True):
         v=call(profile,'CLOSE',m['args'],nonce=nonce);assert v['closeId']==str(close)
        closes+=1;send({'error':'simulated native transaction rollback'});continue
       v=call(profile,'CLOSE',m['args'],nonce=nonce);closes+=1;assert v['closeId']==str(close) and v['returned']==1
       send({'value':v});continue
      raise AssertionError('unexpected native POS bridge action')
     except DBError as e:send({'error':e.sqlstate})
    proc.stdin.close();assert proc.wait(timeout=15)==0
   finally:
    if proc and proc.poll() is None:proc.terminate();proc.wait(timeout=15)
   print('PASS actual typed POS canonical native',outcome,'durable one dispatch, same/fresh session and handler restart status-only; exact stock and zero payment')
 assert one('SELECT count(*) FROM marketplace.city_pos_test_closures WHERE allotment_id=%s',allot)==0
 assert one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',title)==0
 n=uuid4();v=call(op,'CLOSE',args,nonce=n);assert v=={'status':'CLOSE_RECORDED_STATUS_ONLY','mode':'test','allotmentId':str(allot),'packetId':str(packet),'closeId':str(close),'returned':1,'recorded':0,'paymentRecorded':False,'retryAllowed':False}
 call(op,'CLOSE',args,'42501',nonce=n);call(op,'CLOSE',args,'55000')
 fresh=issue(ops,'OPS');z=call(fresh,'LIST',{})['rows'][0];assert z['state']=='CLOSED' and z['closeId']==str(close) and z['returned']==1 and z['held']==0 and z['packet'] is None
 call(fresh,'CLOSE',args,'42501')
 assert one('SELECT count(*) FROM marketplace.city_pos_test_closures WHERE allotment_id=%s',allot)==1
 assert one('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',title)==1
 assert one('SELECT to_jsonb(x) FROM marketplace.inventory_lots x WHERE id=%s',lot)==old_lot
 assert one('SELECT count(*) FROM marketplace.payments')==0
 assert one('SELECT count(*) FROM marketplace.city_pos_synthetic_receipts WHERE allotment_id=%s',allot)==0
 print('PASS actual title-owned POS reserve blocks online, signed seller read / foreign denial, independent private count packet close once; stale sale/role/packet/replay denied; fresh read-only exact close, one stock restore, independent seller lot unchanged, no money')
 trusted()

# Exact current canonical business-chain fixture prefix through both title custody lots.
p=P.parent/'increment-0219/gramsetu_city_commercial_franchise_owned_retail_test.py';s=p.read_text();assert sha256(s.encode()).hexdigest()=='d7959dbafdd74514444c456541b5925aa1609f33de37f0b144c5173aa1f0f13f'
marker="        print('SKIP unrelated POS and browser stock dashboards; native transfer verified')"
assert s.count(marker)==1
s=s[:s.index(marker)]+"""        exercise_pos(db,dict(buyer=buyer,other=other,verifier=verifier,ops=ops,retail_scope=scope_f,title=child,operator=val('SELECT user_id FROM marketplace.organisation_members WHERE id=%s',(member,)),member=member,listing=listing_f,slot=slot,lot=lot))
"""
ns={'exercise_pos':exercise_pos};exec(compile(s,'exact-title-prefix-reviewed-pos','exec'),ns);db=DB()
try:
 ns['exercise_city_commercial_franchise_owned_retail'](db)
 for t in ('marketplace.city_pos_test_closures','marketplace.city_commercial_pos_test_reconciliations','marketplace.city_pos_synthetic_receipts','marketplace.payments','gs_pos_review_private.packets','gs_pos_review_private.profiles','gs_pos_review_private.used_nonce'):
  assert db.execute('SELECT count(*) FROM '+t).fetchone()[0]==0,t
 print('PASS complete reviewed POS disposable rollback')
finally:db.close()
