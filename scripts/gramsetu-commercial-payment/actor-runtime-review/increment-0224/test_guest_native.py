"""Actual disposable canonical approved source, no browser/hosted changes."""
from uuid import UUID,uuid4
from review_local_errors import DBError
def exercise_collection_page(db,scope):
 def run(q,*a):return db.execute(q,a)
 def one(q,*a):return run(q,*a).fetchone()[0]
 def deny(q,*a):
  with db.transaction(force_rollback=True):
   try:one(q,*a)
   except DBError as e:assert e.sqlstate in ('22023','42501'),repr(e)
   else:raise AssertionError('unexpected allowed')
 sql="SELECT marketplace.list_city_commercial_pickup_collection_page(%s,%s,%s,%s,%s,%s,%s)"
 def page(coll='ALL',search='',origin='ANY',cursor=None,limit=5,pin='456001',mode='test'):
  return one(sql,pin,coll,mode,search,origin,cursor,limit)
 def clone(id,revision,category,invalid=False):
  run("""INSERT INTO marketplace.city_commercial_offer_scopes
  SELECT (jsonb_populate_record(NULL::marketplace.city_commercial_offer_scopes,
   to_jsonb(s)||jsonb_build_object('id',%s::uuid,'revision',%s::bigint,'category_class',%s::text,'unit_price_minor',CASE WHEN %s::boolean THEN s.unit_price_minor+1 ELSE s.unit_price_minor END))).*
  FROM marketplace.city_commercial_offer_scopes s WHERE s.id=%s""",id,revision,category,invalid,scope)
 with db.transaction(force_rollback=True):
  assert one('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',scope)
  assert one('SELECT marketplace.city_commercial_scope_source_current(%s)',scope)
  expected={str(scope)}
  # More than first 80 active-but-ineligible candidates. Stable UUID order.
  for i in range(1,82):clone(UUID(int=i),i+1,'MP_ART_HANDLOOM',True)
  for i in range(83,97):
   x=uuid4();clone(x,i,'MP_ART_HANDLOOM');expected.add(str(x))
  village=uuid4();clone(village,97,'VILLAGE_NONFOOD')
  cow=uuid4();clone(cow,98,'VILLAGE_COW_BASED') # synthetic misclassified ART must not be shown
  food=uuid4();clone(food,99,'MP_FOOD_SPECIALTY') # ART is not food

  from hashlib import sha256
  import json,time,subprocess,os
  tech,ops=uuid4(),uuid4()
  run('INSERT INTO neon_auth."user"(id) VALUES(%s),(%s)',tech,ops)
  run("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'SUPER_ADMIN'),(%s,'OPERATIONS_ADMIN')",tech,ops)
  binding=uuid4();scopes=[{'pin':'456001','collection':x} for x in ['MP_ART_HANDLOOM','VILLAGE_ORIGIN','MP_LOCAL_FOOD','VILLAGE_COW_BASED','ALL']]
  scope_sha=sha256('|'.join(sorted(x['pin']+':'+x['collection'] for x in scopes)).encode()).hexdigest()
  now=int(time.time()*1000)
  pin=dict(origin='https://collection-review.invalid',mode='test',sourceSha='7b8e179e8fdbce47b08e1633dc6b1db4e3424154',database=one('SELECT current_database()'),branch='br-local-synthetic',project='local-synthetic-project',reviewSha='a'*64,role='gs_public_collection_rpc',bindingId=str(binding),scopeSha=scope_sha,scopes=scopes,expiresAtMs=now+600000)
  pin_sha=sha256(json.dumps(dict(sorted(pin.items())),separators=(',',':')).encode()).hexdigest()
  run("INSERT INTO gramsetu_public_collection_runtime.review_bindings(id,mode,database_name,project_id,branch_id,source_sha,binding_sha,scope_sha,review_sha,tech_reviewer_id,ops_approver_id,valid_until) VALUES(%s,'test',current_database(),%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp()+interval '15 minutes')",binding,pin['project'],pin['branch'],pin['sourceSha'],pin_sha,scope_sha,pin['reviewSha'],tech,ops)
  for x in scopes:run("INSERT INTO gramsetu_public_collection_runtime.review_scopes(binding_id,pincode,collection) VALUES(%s,%s,%s)",binding,x['pin'],x['collection'])
  # Set up separate invalid review fixtures before downgrading this local
  # disposable session; PGlite RESET SESSION AUTHORIZATION may not restore
  # its original privileges in nested savepoints, so no privileged action
  # after the one narrow runtime role switch.
  drift,revoked=uuid4(),uuid4()
  for bad in (drift,revoked):
   run("INSERT INTO gramsetu_public_collection_runtime.review_bindings SELECT (jsonb_populate_record(NULL::gramsetu_public_collection_runtime.review_bindings,to_jsonb(b)||jsonb_build_object('id',%s::uuid))).* FROM gramsetu_public_collection_runtime.review_bindings b WHERE b.id=%s",bad,binding)
   for x in scopes:run("INSERT INTO gramsetu_public_collection_runtime.review_scopes(binding_id,pincode,collection) VALUES(%s,%s,%s)",bad,x['pin'],x['collection'])
  run("INSERT INTO gramsetu_public_collection_runtime.review_scopes(binding_id,pincode,collection) VALUES(%s,'456002','MP_ART_HANDLOOM')",drift)
  run("UPDATE gramsetu_public_collection_runtime.review_bindings SET revoked_at=clock_timestamp() WHERE id=%s",revoked)
  # No generic direct browser page after 0224; dedicated runtime only.
  for role in ['anonymous','authenticated','gs_public_collection_rpc']:
   assert not one("SELECT has_function_privilege(%s,'marketplace.list_city_commercial_pickup_collection_page(text,text,text,text,text,text,integer)','EXECUTE')",role)
  assert not one("SELECT has_table_privilege('gs_public_collection_rpc','marketplace.city_commercial_offer_scopes','SELECT')")
  assert not one("SELECT has_table_privilege('gs_public_collection_rpc','gramsetu_public_collection_runtime.review_bindings','SELECT')")
  wrapper="SELECT gramsetu_public_collection_runtime.collection_page(%s,%s,%s,%s,%s,%s,%s,%s,%s)"
  run("SET SESSION AUTHORIZATION gs_public_collection_rpc")
  assert one('SELECT session_user')=='gs_public_collection_rpc'
  def wrapper_call(a):return one(wrapper,*a)
  args=[binding,pin_sha,'456001','MP_ART_HANDLOOM','test','','ANY',None,3]
  central=wrapper_call(args);assert not central['offers'] and central['limited'];raw=central['next_cursor']
  deny("SELECT count(*) FROM marketplace.city_commercial_offer_scopes")
  deny("SELECT count(*) FROM gramsetu_public_collection_runtime.review_bindings")
  deny(sql,'456001','ALL','test','','ANY',None,3)
  deny(wrapper,binding,pin_sha,'456002','MP_ART_HANDLOOM','test','','ANY',None,3)
  deny(wrapper,drift,*args[1:])
  deny(wrapper,revoked,*args[1:])
  deny(wrapper,uuid4(),*args[1:])
  # Node Request -> exact route -> actual native dedicated role. Stdio only;
  # no socket, browser process or external network, never raw SQL from client.
  child=subprocess.Popen(['node',os.path.join(os.path.dirname(__file__),'guest-route-native-requests.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
  child.stdin.write(json.dumps(dict(pin=pin,pinSha=pin_sha,internalCursor=raw,now=now))+'\n');child.stdin.flush()
  try:
   while True:
    line=child.stdout.readline()
    if not line:raise AssertionError('route test exited')
    msg=json.loads(line)
    if msg.get('failure'):raise AssertionError(msg)
    if msg.get('done'):
     assert msg['calls']>=3 and msg['rates']>=5;break
    assert msg['sql']=="SELECT gramsetu_public_collection_runtime.collection_page($1::uuid,$2::text,$3::text,$4::text,$5::text,$6::text,$7::text,$8::text,$9::integer) AS value"
    try:
     with db.transaction(force_rollback=True):v=wrapper_call(msg['args'])
     reply={'rows':[{'value':v}]}
    except DBError as e:reply={'code':e.sqlstate}
    child.stdin.write(json.dumps(reply,default=str)+'\n');child.stdin.flush()
  finally:
   child.stdin.close();assert child.wait(timeout=10)==0
 print('PASS 0224 exact dedicated native role + actual same-origin Web Request route; 81 ineligible then cursor page, Hindi search, raw/tamper/context/expiry/foreign/private/rate/review denied, no nearby fallback, scope digest drift and revocation denied')
