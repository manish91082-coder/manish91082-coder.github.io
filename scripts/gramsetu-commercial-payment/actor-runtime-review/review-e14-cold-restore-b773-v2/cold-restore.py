#!/usr/bin/env python3
"""E14 cold physical backup/restore of a disposable, socket-only PG17 TEST cluster. No network."""
from pathlib import Path
from hashlib import sha256
from uuid import uuid4,UUID
import tempfile,types,subprocess,shutil,os,sys,json,re,stat,time,contextlib
import psycopg
from psycopg import sql
from psycopg.types.json import Jsonb
if not __debug__:raise RuntimeError('assertions mandatory')
sys.dont_write_bytecode=True
COMMIT=os.environ.get('GS_SOURCE_COMMIT','b7731b8591033ca3e15242943635e056bdaa7e41');assert re.fullmatch('[0-9a-f]{40}',COMMIT)
TREE='9e66998d8d2e0ba6206289bbeef66decf9eaade2'
ROOT=Path(os.environ['GS_REPO_ROOT']).resolve();BIN=Path(os.environ['GS_PG_BIN']).resolve();LIB=BIN.parent/'lib'
ENV={'PATH':'/usr/bin:/bin','LD_LIBRARY_PATH':str(LIB),'LANG':'C','LC_ALL':'C','TZ':'UTC','HOME':'/tmp'}
# Source anchor is immutable Git. No user-supplied DSN or socket path accepted.
def git(*a):return subprocess.check_output(['git','-C',str(ROOT),*a]).decode().strip()
def h(b):return sha256(b).hexdigest()
def run(*args):return subprocess.run(list(map(str,args)),env=ENV,check=True,capture_output=True,text=True)
def one(c,q,*a):return c.execute(q,a).fetchone()[0]
def conn(sock,db):
 assert sock.name=='socket' and sock.parent.name in ('primary','restored') and sock.parent.parent.parent==Path('/tmp') and sock.parent.parent.name.startswith('gs-e14-cold-') and not sock.is_symlink()
 assert stat.S_ISSOCK((sock/'.s.PGSQL.15433').stat().st_mode)
 assert db=='postgres' or re.fullmatch(r'gramsetu_stock_test_[a-f0-9]{12}',db)
 c=psycopg.connect(host=str(sock),port=15433,user='postgres',dbname=db,connect_timeout=3,sslmode='disable',password='',passfile='/dev/null',autocommit=True,options='-c statement_timeout=20000 -c lock_timeout=5000 -c idle_in_transaction_session_timeout=30000')
 assert one(c,"SELECT current_setting('server_version_num')")=='170012' and one(c,'SHOW listen_addresses')=='' and one(c,'SELECT inet_server_addr() IS NULL') is True and one(c,'SHOW unix_socket_directories')==str(sock)
 assert Path(one(c,'SHOW data_directory')).resolve()==sock.parent/'data';return c

def source_module():
 assert git('rev-parse',COMMIT+'^{tree}')==TREE
 path=ROOT/'scripts/gramsetu-commercial-payment/actor-runtime-review/review-home-cod-pg17/native_contention.py'
 rel=str(path.relative_to(ROOT));expected=subprocess.check_output(['git','-C',str(ROOT),'show',COMMIT+':'+rel]);assert path.read_bytes()==expected
 m=types.ModuleType('pinned_native_fixture');m.__file__=str(path);sys.modules[m.__name__]=m;exec(compile(expected,str(path),'exec'),m.__dict__);m.psycopg=psycopg
 for n,d in m.pins().items():
  p=m.P/n;m.pin(p,d);assert h(subprocess.check_output(['git','-C',str(ROOT),'show',COMMIT+':'+str(p.relative_to(ROOT))]))==d
 plan=m.plan();assert len(plan)==179
 for p,d in plan:m.pin(p,d);assert h(subprocess.check_output(['git','-C',str(ROOT),'show',COMMIT+':'+str(p.relative_to(ROOT))]))==d
 return m,plan,m.fixtures()

def start(base):
 sock=base/'socket';sock.mkdir(mode=0o700);data=base/'data';assert not (data/'postmaster.pid').exists()
 try:run(BIN/'pg_ctl','-D',data,'-l',base/'postgres.log','-o',f"-h '' -k {sock} -p 15433 -c shared_buffers=32MB -c max_connections=12",'-w','-t','30','start')
 except subprocess.CalledProcessError as e:
  print('startup diagnostic',e.stdout,e.stderr);print((base/'postgres.log').read_text()[-2500:] if (base/'postgres.log').exists() else 'no server log');raise
 return sock

def stop(base):
 run(BIN/'pg_ctl','-D',base/'data','-m','fast','-w','-t','30','stop');assert not (base/'data'/'postmaster.pid').exists()

def file_digest(root):
 out={}
 for f in sorted(root.rglob('*')):
  assert not f.is_symlink(),'symlink in cold backup'
  if f.is_file():out[str(f.relative_to(root))]=(f.stat().st_size,h(f.read_bytes()))
 assert out and 'PG_VERSION' in out and 'global/pg_control' in out
 return out

def snapshot(c):
 tables=c.execute("""SELECT n.nspname,p.relname FROM pg_class p JOIN pg_namespace n ON n.oid=p.relnamespace WHERE (n.nspname IN ('marketplace','neon_auth') OR n.nspname LIKE 'gramsetu_%') AND p.relkind='r' ORDER BY 1,2""").fetchall();assert tables
 out={};rows=0
 for n,t in tables:
  r=c.execute(sql.SQL('SELECT to_jsonb(x)::text FROM {} AS x ORDER BY 1').format(sql.Identifier(n,t))).fetchall();rows+=len(r);out[n+'.'+t]=(len(r),h(json.dumps(r,ensure_ascii=False).encode()))
 # Includes private schemas, normalized function definitions, relation ACL/RLS and policies, role privileges and memberships (never passwords).
 meta=["""SELECT nspname,pg_get_userbyid(nspowner),coalesce(nspacl,acldefault('n',nspowner))::text FROM pg_namespace WHERE nspname IN('marketplace','auth','neon_auth') OR nspname LIKE 'gramsetu_%' ORDER BY 1""","""SELECT n.nspname,p.relname,p.relkind,p.relrowsecurity,p.relforcerowsecurity,pg_get_userbyid(p.relowner),coalesce(p.relacl,acldefault('r',p.relowner))::text FROM pg_class p JOIN pg_namespace n ON n.oid=p.relnamespace WHERE (n.nspname IN('marketplace','auth','neon_auth') OR n.nspname LIKE 'gramsetu_%') AND p.relkind IN('r','v','S') ORDER BY 1,2""","""SELECT n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),p.prosecdef,p.proconfig,pg_get_userbyid(p.proowner),coalesce(p.proacl,acldefault('f',p.proowner))::text,pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN('marketplace','auth','neon_auth') OR n.nspname LIKE 'gramsetu_%' ORDER BY 1,2,3""","""SELECT schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check FROM pg_policies WHERE schemaname IN('marketplace','auth','neon_auth') OR schemaname LIKE 'gramsetu_%' ORDER BY 1,2,3""","""SELECT rolname,rolsuper,rolcreaterole,rolcreatedb,rolcanlogin,rolbypassrls,rolinherit FROM pg_roles ORDER BY rolname""","""SELECT r.rolname,m.rolname,g.rolname,a.admin_option,a.inherit_option,a.set_option FROM pg_auth_members a JOIN pg_roles r ON r.oid=a.roleid JOIN pg_roles m ON m.oid=a.member JOIN pg_roles g ON g.oid=a.grantor ORDER BY 1,2,3"""]
 for i,q in enumerate(meta):out['metadata'+str(i)]=h(json.dumps(c.execute(q).fetchall(),default=str,ensure_ascii=False).encode())
 return out,len(tables),rows

def role(c,uid):c.execute('SET LOCAL ROLE authenticated');one(c,"SELECT set_config('request.jwt.claim.sub',%s,true)",str(uid))
def health(c,uid,kind,limit=50):
 with c.transaction():role(c,uid);return one(c,"SELECT marketplace.read_city_commercial_ops_health('test',%s,%s)",kind,limit)
def deny(c,uid,q,*a,code='42501'):
 try:
  with c.transaction():role(c,uid);c.execute(q,a)
 except psycopg.Error as e:assert e.sqlstate==code,e.sqlstate
 else:raise AssertionError('unexpected unauthorized access')
UNBOUND_BAD_REF="pay_E14_PRIVATE_SYNTHETIC"
UNBOUND_OK_REF="pay_E14PRIVATESYNTHETIC"
UNBOUND_EVENT="payment.dispute.opened"
def unbound_fixture(c,account):
 q="SELECT marketplace.commercial_gateway_record_evidence(%s,'test','UNBOUND_PROVIDER_EVENT',%s,%s,NULL,NULL,%s)"
 before=one(c,"SELECT count(*) FROM marketplace.commercial_provider_evidence")
 try:
  with c.transaction():one(c,q,account,"evt_"+uuid4().hex,h(b"E14 rejected synthetic event"),Jsonb({"event":UNBOUND_EVENT,"providerPaymentId":UNBOUND_BAD_REF}))
 except psycopg.Error as e:assert e.sqlstate=="P0001" and e.diag.message_primary=="commercial_unbound_review_invalid"
 else:raise AssertionError("invalid unbound provider reference accepted")
 assert one(c,"SELECT count(*) FROM marketplace.commercial_provider_evidence")==before
 evt="evt_"+uuid4().hex;digest=h(b"E14 undispatched synthetic event");payload=Jsonb({"event":UNBOUND_EVENT,"providerPaymentId":UNBOUND_OK_REF})
 assert one(c,q,account,evt,digest,payload)["result"]=="REVIEW"
 assert one(c,q,account,evt,digest,payload)["result"]=="DUPLICATE"
 assert one(c,"SELECT count(*) FROM marketplace.commercial_provider_evidence")==before+1
 print("PASS exact canonical unbound ABI negative, one REVIEW, exact replay DUPLICATE; no provider call")
def health_checks(c,f,ticket,merchant,finance,staff):
 ops=health(c,f['ops'],'OPERATIONS_ADMIN');fin=health(c,finance,'FINANCE');limit=health(c,f['ops'],'OPERATIONS_ADMIN',1)
 assert ops['enabled'] and fin['enabled'] and ops['readOnly'] and fin['readOnly'];oc={x['code'] for x in ops['items']};fc={x['code'] for x in fin['items']}
 assert {'PROVIDER_UNBOUND_REVIEW_EVIDENCE','ORDER_SUPPORT_OVERDUE'}<=oc and 'PROVIDER_UNBOUND_REVIEW_EVIDENCE' in fc and 'ORDER_SUPPORT_OVERDUE' not in fc
 assert limit['truncated'] and len(limit['items'])==1 and limit['totalSignals']==ops['totalSignals'];assert all(x['action']=='MANUAL_REVIEW_ONLY' for x in ops['items']+fin['items']);assert all(marker not in json.dumps(view) for marker in ('E14_PRIVATE_SYNTHETIC',UNBOUND_OK_REF) for view in (ops,fin))
 deny(c,f['buyer'],"SELECT marketplace.read_city_commercial_ops_health('test','OPERATIONS_ADMIN',30)");deny(c,f['ops'],"SELECT marketplace.read_city_commercial_ops_health('live','OPERATIONS_ADMIN',30)");deny(c,f['ops'],"SELECT marketplace.read_city_commercial_ops_health('test','OPERATIONS_ADMIN',0)")
 deny(c,f['buyer'],'UPDATE marketplace.commercial_merchant_accounts SET sales_enabled=true WHERE id=%s',merchant)
 with c.transaction():role(c,f['ops']);r=c.execute('SELECT ticket_id,assigned_to FROM marketplace.support_triage_queue(50) WHERE ticket_id=%s',(ticket,)).fetchone();assert r==(ticket,staff);assert c.execute('SELECT subject FROM marketplace.support_tickets WHERE id=%s',(ticket,)).fetchone() is None
 with c.transaction():role(c,staff);assert one(c,'SELECT subject FROM marketplace.support_tickets WHERE id=%s',ticket)=='E14_PRIVATE_SYNTHETIC'
 with c.transaction():role(c,f['other']);assert c.execute('SELECT subject FROM marketplace.support_tickets WHERE id=%s',(ticket,)).fetchone() is None
 assert one(c,"SELECT NOT sales_enabled AND verification_enabled FROM marketplace.commercial_merchant_accounts WHERE id=%s",merchant) is True
 assert one(c,"SELECT count(*) FROM marketplace.commercial_capture_journal")==0 and one(c,"SELECT count(*) FROM marketplace.commercial_refund_journal")==0 and one(c,"SELECT count(*) FROM marketplace.city_commercial_live_launch_releases")==0
 assert one(c,"SELECT count(*) FROM marketplace.commercial_payment_intents WHERE state='CLAIMED'")==1
 assert one(c,"SELECT count(*) FROM marketplace.commercial_provider_evidence WHERE result='REVIEW'")==1
 print('PASS E14 read-only Ops + finance filtered/manual review, role/limit/LIVE/raw stop/outsider denial, stopped merchant and unknown claim preserved; zero ledger capture/refund')

def main():
 m,plan,codes=source_module();print('PASS exact b773 immutable 179 reviewed SQL and fixture pins (current source subset)')
 if sys.argv[1:]==['--validate-source-only']:
  abi=['0144_commercial_payment_bridge.sql','0174_city_commercial_home_payment_adapter.sql','0180_city_commercial_home_return_refund.sql']
  for n in abi:
   rel='gramsetu/marketplace/db/proposed/'+n;src=subprocess.check_output(['git','-C',str(ROOT),'show',COMMIT+':'+rel]).decode()
   pat=re.search(r"p_data->>'providerPaymentId',''\) !~ '([^']+)'",src);assert pat and pat.group(1)==r'^pay_[A-Za-z0-9]{1,100}$' and 'commercial_unbound_review_invalid' in src
   assert not re.fullmatch(pat.group(1),UNBOUND_BAD_REF) and re.fullmatch(pat.group(1),UNBOUND_OK_REF)
   assert re.fullmatch(r'[a-z.]{1,64}',UNBOUND_EVENT) and "'UNBOUND_PROVIDER_EVENT','PROVIDER_REVIEW'" in src
  print('PASS all three immutable unbound ABI definitions reject original underscore ref and accept corrected alphanumeric shape; actual REVIEW pending native CI')
  return
 assert sys.argv[1:]==[] and run(BIN/'postgres','--version').stdout.strip()=='postgres (PostgreSQL) 17.12'
 with tempfile.TemporaryDirectory(prefix='gs-e14-cold-',dir='/tmp') as d:
  base=Path(d);assert base.stat().st_mode&0o777==0o700;primary=base/'primary';restored=base/'restored';primary.mkdir(mode=0o700);restored.mkdir(mode=0o700);backup=base/'backup';live=None
  try:
   run(BIN/'initdb','-D',primary/'data','-U','postgres','--auth=trust','--no-locale','--encoding=UTF8');sock=start(primary);live=primary
   with conn(sock,'postgres') as admin:
    assert one(admin,"SELECT count(*) FROM pg_database WHERE NOT datistemplate")==1 and one(admin,"SELECT to_regnamespace('marketplace') IS NULL") is True
    admin.execute('CREATE ROLE authenticated NOLOGIN; CREATE ROLE anonymous NOLOGIN',prepare=False);db='gramsetu_stock_test_'+uuid4().hex[:12];admin.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(db)))
   with conn(sock,db) as c:
    c.execute("""CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user"(id uuid PRIMARY KEY,"emailVerified" boolean,email text); CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;""",prepare=False)
    for p,digest in plan:c.execute(m.pin(p,digest),prepare=False)
    f=m.prepare(c,codes);assert one(c,'SELECT count(*) FROM marketplace.orders')==4
    f['other']=one(c,'SELECT user_id FROM marketplace.customer_profiles WHERE user_id<>%s ORDER BY user_id LIMIT 1',f['buyer']);assert f['other']!=f['buyer']
    order=f['orders'][0];claim=m.claim(c,f,order);assert claim['state']=='CLAIMED';account=one(c,"SELECT a.provider_account_id FROM marketplace.city_commercial_home_checkout_orders h JOIN marketplace.commercial_merchant_seller_scopes s ON s.id=h.merchant_scope_id JOIN marketplace.commercial_merchant_accounts a ON a.id=s.merchant_account_id WHERE h.order_id=%s",order);merchant=one(c,"SELECT id FROM marketplace.commercial_merchant_accounts WHERE provider_account_id=%s",account)
    unbound_fixture(c,account)
    staff,finance=uuid4(),uuid4();c.execute('INSERT INTO neon_auth."user"(id) VALUES(%s),(%s)',(staff,finance));c.execute("INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,'SUPPORT'),(%s,'FINANCE')",(staff,finance));verifier=one(c,"SELECT user_id FROM marketplace.platform_roles WHERE platform_role='VERIFIER' ORDER BY user_id LIMIT 1")
    ticket=one(c,"INSERT INTO marketplace.support_tickets(created_by,order_id,subject,description,ticket_status,assigned_to,created_at) VALUES(%s,%s,'E14_PRIVATE_SYNTHETIC','E14_PRIVATE_SYNTHETIC','ASSIGNED',%s,clock_timestamp()-interval '2 days') RETURNING id",f['buyer'],order,staff)
    c.execute("INSERT INTO marketplace.city_commercial_ops_health_policies(mode,enabled,verifier_id,ops_id,reviewed_sha256,reviewed_at,valid_until,order_wait_minutes,intent_wait_minutes,refund_wait_minutes,cash_wait_minutes,aftercare_wait_minutes) VALUES('test',true,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 day',5,1,5,5,30)",(verifier,f['ops'],h(b'E14 synthetic health review')))
    c.execute("UPDATE marketplace.commercial_merchant_accounts SET sales_enabled=false WHERE id=%s AND mode='test'",(merchant,));health_checks(c,f,ticket,merchant,finance,staff);before=snapshot(c)
    assert all(one(c,'SELECT email IS NULL FROM neon_auth."user" WHERE id=%s',uid) for uid in (staff,finance));c.execute('CHECKPOINT')
   stop(primary);live=None;started=time.monotonic_ns();assert (primary/'data'/'PG_VERSION').read_text().strip()=='17';files=file_digest(primary/'data');shutil.copytree(primary/'data',backup);assert file_digest(backup)==files;backup_ms=(time.monotonic_ns()-started)//1_000_000
   start_restore=time.monotonic_ns();shutil.copytree(backup,restored/'data');assert file_digest(restored/'data')==files;assert primary/'data'!=restored/'data';sock2=start(restored);live=restored
   with conn(sock2,db) as c:
    assert snapshot(c)==before;health_checks(c,f,ticket,merchant,finance,staff);assert snapshot(c)==before
   restore_ms=(time.monotonic_ns()-start_restore)//1_000_000;stop(restored);live=None
   print('PASS cold physical backup + restored separate data path; exact',before[1],'tables,',before[2],'rows and schema/function/ACL/RLS/role metadata; copied files',len(files),'backup_ms',backup_ms,'restore_verify_ms',restore_ms,'no public artifact; disposable cleanup follows')
  finally:
   if live is not None:
    stop(live)
 print('PASS private source/backup/restore deleted, no provider or hosted operation')
if __name__=='__main__':main()
