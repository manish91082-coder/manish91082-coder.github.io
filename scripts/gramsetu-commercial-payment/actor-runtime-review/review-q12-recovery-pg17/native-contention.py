"""Private exact Q12 v2 PG17 contention review, synthetic fixture only."""
from pathlib import Path
from hashlib import sha256
from uuid import uuid4
from concurrent.futures import ThreadPoolExecutor
import argparse,json,os,stat,threading,time
HERE=Path(__file__).resolve().parent
PINS={'baseline-sha256.json':'c27335e2dd0a4f88341c8015e51904dda4bc1cb781a2929623df84d7c3c00290','complaint-photo.sql':'a89e80180f9ba4dbd445f93ac8282dab382ea147c16b05340f86c866c0000cc1','durable-photo-review.sql':'a3e3c8869fc518df8996731df1c1da46507cb1cc71993811f832fbdc7087351d'}
def pinned(p,h):
 b=p.read_bytes();assert sha256(b).hexdigest()==h,p.name;return b.decode()
def plan(root):
 base=json.loads(pinned(HERE/'baseline-sha256.json',PINS['baseline-sha256.json']));assert base['commit']=='7b8e179e8fdbce47b08e1633dc6b1db4e3424154' and len(base['files'])==132
 return [pinned(root/'gramsetu/marketplace/db'/f['path'],f['sha256']) for f in base['files']]+[pinned(HERE/x,PINS[x]) for x in ['complaint-photo.sql','durable-photo-review.sql']]
def one(c,s,*args):return c.execute(s,args).fetchone()[0]
def connect(socket,db):
 return psycopg.connect(host=str(socket),port=5432,user='postgres',dbname=db,connect_timeout=3,sslmode='disable',password='',passfile='/dev/null',autocommit=True,options='-c statement_timeout=12000 -c lock_timeout=7000 -c idle_in_transaction_session_timeout=15000')
def actor(c,a):one(c,"SELECT set_config('request.jwt.claim.sub',%s,false)",str(a))
def request(c,t,r,h):return one(c,"SELECT gramsetu_complaint_photo_test.create_intent(%s,%s,'image/png',1,%s,true)",t,r,h)
def recovery(c,t):return one(c,'SELECT gramsetu_complaint_photo_test.read_my_intent_recovery(%s)',t)
def digest(x):return sha256(x.encode()).hexdigest()
def deny(fn,code):
 try:fn()
 except psycopg.Error as e:assert e.sqlstate==code,e.sqlstate
 else:raise AssertionError('expected denial '+code)
def race(socket,db,observer,owner,t,r1,r2,h1,h2,label,expected,rollback=False,timeout=False):
 with connect(socket,db) as a,connect(socket,db) as b,ThreadPoolExecutor(max_workers=1) as pool:
  pa,pb=one(a,'SELECT pg_backend_pid()'),one(b,'SELECT pg_backend_pid()');assert pa!=pb and pa!=one(observer,'SELECT pg_backend_pid()') and pb!=one(observer,'SELECT pg_backend_pid()')
  actor(a,owner);actor(b,owner);a.execute('BEGIN ISOLATION LEVEL READ COMMITTED');first=request(a,t,r1,h1);assert first['status']=='AWAITING_PRIVATE_UPLOAD';started=threading.Event()
  def worker():
   b.execute('BEGIN ISOLATION LEVEL READ COMMITTED')
   if timeout:b.execute("SET LOCAL lock_timeout='1500ms'")
   try:
    started.set();v=request(b,t,r2,h2);b.execute('COMMIT');return 'OK',v
   except psycopg.Error as e:b.execute('ROLLBACK');return e.sqlstate,None
  f=pool.submit(worker)
  try:
   assert started.wait(2);until=time.monotonic()+1.2 if timeout else time.monotonic()+3;blocked=False
   while time.monotonic()<until:
    assert not f.done(),label+' early completion'
    if pa in one(observer,'SELECT pg_blocking_pids(%s)',pb):blocked=True;break
    time.sleep(.02)
   assert blocked,label+' no actual blocker'
   if timeout:
    state,v=f.result(timeout=5);assert state=='55P03' and v is None,(label,state);a.execute('ROLLBACK')
   else:
    a.execute('ROLLBACK' if rollback else 'COMMIT');state,v=f.result(timeout=8);assert state==expected,(label,state,expected)
    if state=='OK':
     assert v['status']=='AWAITING_PRIVATE_UPLOAD';assert (v['intentId']!=first['intentId']) is rollback
   return first
  finally:
   if a.info.transaction_status!=psycopg.pq.TransactionStatus.IDLE:a.execute('ROLLBACK')
def main():
 p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);p.add_argument('--socket',type=Path);p.add_argument('--validate-source-only',action='store_true');a=p.parse_args();sql=plan(a.source_root.resolve());assert len(sql)==134
 if a.validate_source_only:print('PASS exact132 canonical migration bytes plus Q12 predecessor/V2 SQL; PG17 unexecuted');return
 global psycopg
 import psycopg
 sock=a.socket;assert sock and sock.is_absolute() and sock==sock.resolve() and sock.name=='socket' and sock.parent.parent==Path('/tmp') and sock.parent.name.startswith('gs-q12-pg17.') and stat.S_ISSOCK((sock/'.s.PGSQL.5432').stat().st_mode)
 db='gramsetu_stock_test_'+uuid4().hex[:12]
 with connect(sock,'postgres') as admin:
  assert one(admin,'SHOW server_version_num')=='170012' and one(admin,'SHOW listen_addresses')=='' and one(admin,'SELECT inet_server_addr() IS NULL') is True and one(admin,'SELECT current_user')=='postgres'
  directories=[x.strip() for x in one(admin,'SHOW unix_socket_directories').split(',')];assert directories==[str(sock)] or len(directories)==2 and set(directories)=={'/var/run/postgresql','/socket'}
  assert one(admin,"SELECT count(*) FROM pg_database WHERE datname NOT IN ('postgres','template0','template1')")==0 and one(admin,"SELECT to_regnamespace('marketplace') IS NULL") is True and one(admin,"SELECT count(*) FROM pg_roles WHERE rolname IN ('authenticated','anonymous','gs_test_complaint_photo')")==0,'fresh cluster only'
  admin.execute('CREATE DATABASE '+db)
  try:
   with connect(sock,db) as c:
    c.execute('''CREATE ROLE authenticated NOLOGIN;CREATE ROLE anonymous NOLOGIN;CREATE SCHEMA neon_auth;CREATE TABLE neon_auth."user"(id uuid PRIMARY KEY,"emailVerified" boolean,email text);CREATE SCHEMA auth;CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;''')
    for i,s in enumerate(sql):
     try:c.execute(s,prepare=False)
     except psycopg.Error as e:raise RuntimeError(f'PG17 exact migration index {i+1} SQLSTATE {e.sqlstate}') from None
    assert one(c,'SHOW transaction_isolation')=='read committed';print('PASS genuine PG17.12 exact132 + Q12 predecessor/V2, socket-only fresh DB')
    owner,outsider=uuid4(),uuid4()
    for u in [owner,outsider]:c.execute('INSERT INTO neon_auth."user"(id) VALUES(%s)',(u,))
    for u in [owner,outsider]:c.execute('INSERT INTO marketplace.customer_profiles(user_id) VALUES(%s)',(u,))
    c.execute("INSERT INTO marketplace.city_commercial_support_policies(mode,enabled,approval_sha256,effective_at) VALUES('test',true,%s,clock_timestamp())",(digest('synthetic support'),))
    actor(c,owner);tickets=[]
    for n in range(4):
     t=one(c,"SELECT marketplace.open_my_city_commercial_support(%s,NULL,'OTHER','QA synthetic photo contention',true)",uuid4());tickets.append(t)
     c.execute("INSERT INTO gramsetu_complaint_photo_test.policy(ticket_id,owner_id,approval_sha256,enabled,expires_at,retention_until) VALUES(%s,%s,%s,true,clock_timestamp()+interval '15 minutes',clock_timestamp()+interval '20 minutes')",(t,owner,digest('synthetic policy')))
    h1,h2=digest('A'),digest('B');r1,r2=uuid4(),uuid4()
    first=race(sock,db,c,owner,tickets[0],r1,r2,h1,h2,'DISTINCT','55000');assert recovery(c,tickets[0])['attempts'][0]['intentId']==first['intentId'];assert len(recovery(c,tickets[0])['attempts'])==1
    print('PASS concurrent distinct requests one active; observed backend blocker and second 55000')
    r=uuid4();first=race(sock,db,c,owner,tickets[1],r,r,h1,h1,'IDENTICAL','OK');assert recovery(c,tickets[1])['attempts'][0]['intentId']==first['intentId'];assert len(recovery(c,tickets[1])['attempts'])==1
    print('PASS concurrent exact request replay same intent; observed backend blocker')
    first=race(sock,db,c,owner,tickets[2],uuid4(),uuid4(),h1,h2,'ROLLBACK_FIRST','OK',rollback=True);rows=recovery(c,tickets[2])['attempts'];assert len(rows)==1 and rows[0]['intentId']!=first['intentId'];print('PASS first transaction rollback allows second exact one active')
    race(sock,db,c,owner,tickets[3],uuid4(),uuid4(),h1,h2,'BOUNDED_TIMEOUT','55P03',timeout=True);assert recovery(c,tickets[3])=={'attempts':[],'absenceIsNotProof':True};print('PASS observed lock timeout 55P03 and first rollback leave zero on timeout ticket')
    actor(c,outsider);deny(lambda:recovery(c,tickets[0]),'42501');deny(lambda:request(c,tickets[0],uuid4(),h1),'42501');actor(c,owner)
    for r in ['anonymous','authenticated','gs_test_complaint_photo']:assert not one(c,"SELECT has_function_privilege(%s,'gramsetu_complaint_photo_test.read_my_intent_recovery(uuid)','EXECUTE')",r)
    assert one(c,'SELECT count(*) FROM gramsetu_complaint_photo_test.intent')==3 and one(c,'SELECT count(*) FROM gramsetu_complaint_photo_test.receipt')==0
    assert one(c,'SELECT count(*) FROM marketplace.orders')==0 and one(c,'SELECT count(*) FROM marketplace.payments')==0
    print('PASS foreign actor, unauthorized role, no receipt/commerce; exact total three retained attempts')
  finally:
   admin.execute('DROP DATABASE '+db+' WITH (FORCE)');assert one(admin,'SELECT count(*) FROM pg_database WHERE datname=%s',db)==0;print('PASS disposable database dropped')
if __name__=='__main__':
 try:main()
 except Exception as e:print('NATIVE_CONTENTION_FAILURE',type(e).__name__,getattr(e,'sqlstate',''),str(e).splitlines()[0][:180]);raise SystemExit(1)
