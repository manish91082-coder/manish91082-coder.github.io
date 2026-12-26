"""Actual native disposable support component: exact order/ticket and synthetic fixed actor.
No raw identity, outbound messages, photos/voice claim, provider or real orders.
"""
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from uuid import UUID,uuid4
import json,os,re,subprocess,threading
import psycopg
from psycopg.pq import TransactionStatus
from gramsetu_city_commercial_actual_browser_test import ENABLED,CSP,JoinedFixtureServer,read_body,require_disposable_fixture,GUC_NAMES,is_uuid

ROOT=Path(__file__).resolve().parents[1]
LIST='list_my_city_commercial_support'
ORDERS='list_my_city_commercial_orders'
READ='read_my_city_commercial_support_case'
ASSIGNEES='list_city_commercial_support_assignees'
OPEN='open_my_city_commercial_support'
ACT='act_my_city_commercial_support'
SQL={LIST:('p_limit',),ORDERS:('p_limit',),READ:('p_ticket_id',),ASSIGNEES:('p_ticket_id',),
 OPEN:('p_request_id','p_order_id','p_category','p_message','p_confirmed'),
 ACT:('p_ticket_id','p_request_id','p_expected_revision','p_action','p_message','p_assignee_id','p_confirmed')}
PHASES={'OPEN','DENY','ASSIGN','RESOLVE','ESCALATE'}
MESSAGE='QA synthetic order concern'
# Explicit two-module allowlist: the current support component imports the
# existing local-only speech helper. No general static file serving.
SUPPORT_MODULES={
    '/gramsetu/marketplace/city-commercial-support.js': 'city-commercial-support.js',
    '/gramsetu/marketplace/local-hindi-speech.js': 'local-hindi-speech.js',
}
def support_module_bytes(root=ROOT):
    base=root/'gramsetu/marketplace'
    return {route:(base/name).read_bytes() for route,name in SUPPORT_MODULES.items()}
def plan(f,p):
    if (type(f) is not dict or set(f)!={'actor','order','other_order','ticket','staff','conflicted','phase'} or f['phase'] not in PHASES
        or not all(is_uuid(f[k]) for k in ('actor','order','other_order')) or f['order']==f['other_order']
        or (f['ticket'] is None and f['phase']!='OPEN') or (f['ticket'] is not None and not is_uuid(f['ticket']))
        or (f['phase']=='ASSIGN' and not (is_uuid(f['staff']) and is_uuid(f['conflicted']) and f['staff']!=f['conflicted']))
        or type(p) is not dict or set(p)!={'name','args'} or type(p['name']) is not str or p['name'] not in SQL or type(p['args']) is not dict or set(p['args'])!=set(SQL[p['name']])):
        raise ValueError('fixture scope')
    n,a=p['name'],p['args'];phase=f['phase']
    if n==LIST and a=={'p_limit':30}:pass
    elif n==ORDERS and phase in ('OPEN','DENY','ESCALATE') and a=={'p_limit':50}:pass
    elif n==READ and f['ticket'] is not None and a['p_ticket_id']==f['ticket']:pass
    elif n==ASSIGNEES and phase=='ASSIGN' and a['p_ticket_id']==f['ticket']:pass
    elif n==OPEN and phase in ('OPEN','DENY') and a['p_order_id']==f['order'] and a['p_category']=='PRODUCT' and a['p_message']==MESSAGE and is_uuid(a['p_request_id']) and a['p_confirmed'] is True:pass
    elif n==ACT and phase in ('ASSIGN','RESOLVE','ESCALATE') and a['p_ticket_id']==f['ticket'] and is_uuid(a['p_request_id']) and type(a['p_expected_revision']) is int and a['p_confirmed'] is True and (a['p_expected_revision'],a['p_action'],a['p_message'],a['p_assignee_id'])=={'ASSIGN':(0,'ASSIGN',None,f['staff']),'RESOLVE':(4,'RESOLVE','QA reviewed issue',None),'ESCALATE':(5,'ESCALATE','QA independent recheck',None)}[phase]:pass
    else:raise ValueError('method scope')
    return n,tuple(a[k] for k in SQL[n])
def rpc(db,f,p):
    name,values=plan(f,p)
    with db.transaction():
        if db.info.transaction_status!=TransactionStatus.INTRANS or db.execute('SELECT current_user=session_user').fetchone()[0] is not True:raise RuntimeError('fixture role')
        prior=tuple(db.execute('SELECT current_setting(%s,true)',(k,)).fetchone()[0] for k in GUC_NAMES)
        for k,v in zip(GUC_NAMES,(f['actor'],'','5000','1000')):db.execute('SELECT set_config(%s,%s,true)',(k,v))
        if db.execute('SELECT auth.uid()::text').fetchone()[0]!=f['actor']:raise RuntimeError('fixture identity')
        db.execute('SET LOCAL ROLE authenticated')
        result=db.execute('SELECT marketplace.'+name+'('+','.join(['%s']*len(values))+')',values).fetchone()[0]
        db.execute('RESET ROLE')
        for k,v in zip(GUC_NAMES,prior):db.execute('SELECT set_config(%s,%s,true)',(k,v or ''))
        after=tuple(db.execute('SELECT current_setting(%s,true)',(k,)).fetchone()[0] for k in GUC_NAMES)
        if tuple(v or '' for v in prior)!=tuple(v or '' for v in after) or db.execute('SELECT current_user=session_user').fetchone()[0] is not True:raise RuntimeError('fixture role restore')
        return result
def run_phase(db,f):
    if not ENABLED:raise RuntimeError('actual component opt-in')
    require_disposable_fixture(db);f=dict(f);plan(f,{'name':LIST,'args':{'p_limit':30}})
    modules=support_module_bytes();mutex=threading.Lock();calls=[];denials=[]
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):pass
        def respond(self,status,value,ctype='application/json'):
            b=json.dumps(value,default=str).encode() if ctype=='application/json' else value
            self.send_response(status);self.send_header('Content-Type',ctype);self.send_header('Content-Length',str(len(b)));self.send_header('Cache-Control','no-store');self.send_header('Content-Security-Policy',CSP);self.send_header('X-Content-Type-Options','nosniff');self.end_headers();self.wfile.write(b)
        def local(self):return self.headers.get('Host')==f'127.0.0.1:{self.server.server_port}' and not self.headers.get('Authorization') and not self.headers.get('Cookie')
        def do_GET(self):
            if not self.local():return self.respond(403,{})
            if self.path=='/gramsetu/marketplace/':return self.respond(200,b'<!doctype html><html lang="hi"><meta charset="utf-8"><body></body></html>','text/html; charset=utf-8')
            if self.path in modules:return self.respond(200,modules[self.path],'text/javascript; charset=utf-8')
            return self.respond(404,{})
        def do_POST(self):
            try:
                if not self.local() or self.path!='/qa/support-rpc' or self.headers.get('Origin')!=f'http://127.0.0.1:{self.server.server_port}' or self.headers.get('Content-Type','').split(';')[0].lower()!='application/json':return self.respond(403,{})
                raw=self.headers.get('Content-Length','')
                if not re.fullmatch(r'[0-9]{1,4}',raw) or not 0<int(raw)<=4096:return self.respond(400,{})
                p=json.loads(read_body(self.rfile,self.connection,int(raw)))
                with mutex:
                    plan(f,p)
                    # A phase admits at most one UI write, exact native replay
                    # exercised separately by the original fixture test.
                    if p['name'] in (OPEN,ACT) and any(q['name'] in (OPEN,ACT) for q,_ in calls):raise ValueError('one phase mutation')
                    try:result=rpc(db,f,p)
                    except psycopg.Error as e:denials.append((p['name'],e.sqlstate));return self.respond(403 if e.sqlstate=='42501' else 409,{'code':e.sqlstate})
                    if p['name']==OPEN and f['phase']=='OPEN':
                        if not isinstance(result,UUID):raise RuntimeError('ticket result')
                        f['ticket']=str(result)
                    calls.append((p,result))
                return self.respond(200,result)
            except (ValueError,KeyError,TypeError,OverflowError):return self.respond(400,{})
            except TimeoutError:self.close_connection=True;return
            except RuntimeError:return self.respond(409,{'code':'FIXTURE_STATE_DENIED'})
    srv=JoinedFixtureServer(('127.0.0.1',0),Handler);worker=threading.Thread(target=srv.serve_forever,daemon=False);worker.start()
    try:
        env={k:os.environ[k] for k in ('PATH','HOME','CI','TMPDIR','LANG','LC_ALL','PLAYWRIGHT_BROWSERS_PATH','NODE_PATH') if k in os.environ}
        env.update(GRAMSETU_BASE_URL=f'http://127.0.0.1:{srv.server_port}',GS_SUPPORT_FIXTURE=json.dumps(f))
        subprocess.run(['node',str(ROOT/'gramsetu/marketplace/e2e/city-commercial-support-restore.cjs')],env=env,check=True,timeout=90)
    finally:
        srv.shutdown();worker.join();srv.server_close()
        with mutex:pass
    writes=[(q,r) for q,r in calls if q['name'] in (OPEN,ACT)]
    if f['phase']=='DENY':
        assert not writes and denials==[(OPEN,'42501')] and any(q['name']==READ and r is None for q,r in calls)
        return None
    assert not denials and len(writes)==1 and writes[0][0]['name']==(OPEN if f['phase']=='OPEN' else ACT)
    q,r=writes[0];return UUID(q['args']['p_request_id']),r
if __name__=='__main__':
    modules=support_module_bytes()
    assert set(modules)=={'/gramsetu/marketplace/city-commercial-support.js','/gramsetu/marketplace/local-hindi-speech.js'}
    assert b'from "./local-hindi-speech.js"' in modules['/gramsetu/marketplace/city-commercial-support.js']
    assert b'processLocally' in modules['/gramsetu/marketplace/local-hindi-speech.js']
    assert not any(path in modules for path in ('/gramsetu/marketplace/../AGENTS.md','/gramsetu/marketplace/local-hindi-speech.js?x=1','/gramsetu/marketplace/index.html'))
    u=lambda:str(uuid4());f=dict(actor=u(),order=u(),other_order=u(),ticket=None,staff=None,conflicted=None,phase='OPEN')
    p=dict(name=OPEN,args=dict(p_request_id=u(),p_order_id=f['order'],p_category='PRODUCT',p_message=MESSAGE,p_confirmed=True))
    assert plan(f,p)[0]==OPEN
    for bad in [dict(p,actor=u()),dict(p,name='commercial_gateway_claim_intent'),dict(p,args=dict(p['args'],p_order_id=f['other_order'])),dict(p,args=dict(p['args'],p_confirmed=1)),dict(p,args=dict(p['args'],p_message='changed'))]:
        try:plan(f,bad)
        except ValueError:pass
        else:raise AssertionError('unexpected scope')
    print('PASS fixed actor and exact ticket/order/revision/phase, no generic refund/payment or changed inputs')
