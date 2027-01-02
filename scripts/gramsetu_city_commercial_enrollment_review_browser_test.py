"""Fixed actor, existing disposable fixture only; no managed Auth/provider/host.

Reuses hardened common loopback and GUC protections; only two literal SQL
methods for one assigned seller enrollment, no generic RPC.
"""
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from uuid import UUID
import json, os, re, subprocess, threading
import psycopg
from psycopg.pq import TransactionStatus
from gramsetu_city_commercial_actual_browser_test import ENABLED, CSP, JoinedFixtureServer, read_body, require_disposable_fixture, GUC_NAMES, is_uuid

ROOT=Path(__file__).resolve().parents[1]
LIST='list_my_city_commercial_enrollment_review_work'
ACT='act_my_city_commercial_enrollment_review'
ACTIONS={'ATTEST','BIND_PENDING','ACTIVATE'}
def plan(f,p):
    if (type(f) is not dict or set(f)!={'actor','assignment','enrollment','phase'} or not all(is_uuid(f[k]) for k in ('actor','assignment','enrollment'))
        or f['phase'] not in ACTIONS|{'DENY','REVOKED'} or type(p) is not dict or set(p)!={'name','args'} or type(p['args']) is not dict):
        raise ValueError('fixture scope')
    n,a=p['name'],p['args']
    if n==LIST and a=={'p_limit':50}:return n,(50,)
    expected={'DENY':'ATTEST','REVOKED':'ACTIVATE'}.get(f['phase'],f['phase'])
    if n==ACT and set(a)=={'p_assignment','p_request_id','p_action','p_confirmed'} and a['p_assignment']==f['assignment'] and is_uuid(a['p_request_id']) and a['p_action']==expected and a['p_confirmed'] is True:
        return n,(a['p_assignment'],a['p_request_id'],a['p_action'],True)
    raise ValueError('method scope')

def rpc(db,f,p):
    name,values=plan(f,p)
    with db.transaction():
        if db.info.transaction_status!=TransactionStatus.INTRANS or db.execute('SELECT current_user=session_user').fetchone()[0] is not True:raise RuntimeError('fixture role')
        prior=tuple(db.execute('SELECT current_setting(%s,true)',(k,)).fetchone()[0] for k in GUC_NAMES)
        for k,v in zip(GUC_NAMES,(f['actor'],'','5000','1000')):db.execute('SELECT set_config(%s,%s,true)',(k,v))
        if db.execute('SELECT auth.uid()::text').fetchone()[0]!=f['actor']:raise RuntimeError('fixture identity')
        db.execute('SET LOCAL ROLE authenticated')
        # Distinct literal SQL strings; no arbitrary method, arguments bound.
        sql='SELECT marketplace.list_my_city_commercial_enrollment_review_work(%s)' if name==LIST else 'SELECT marketplace.act_my_city_commercial_enrollment_review(%s,%s,%s,%s)'
        result=db.execute(sql,values).fetchone()[0]
        db.execute('RESET ROLE')
        for k,v in zip(GUC_NAMES,prior):db.execute('SELECT set_config(%s,%s,true)',(k,v or ''))
        after=tuple(db.execute('SELECT current_setting(%s,true)',(k,)).fetchone()[0] for k in GUC_NAMES)
        if tuple(v or '' for v in prior)!=tuple(v or '' for v in after) or db.execute('SELECT current_user=session_user').fetchone()[0] is not True:raise RuntimeError('fixture role restore')
        return result

def run_phase(db,f):
    if not ENABLED:raise RuntimeError('explicit actual component opt-in required')
    require_disposable_fixture(db);plan(f,{'name':LIST,'args':{'p_limit':50}})
    module=(ROOT/'gramsetu/marketplace/city-commercial-enrollment-review.js').read_bytes()
    mutex=threading.Lock();calls=[];denials=[]
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):pass
        def respond(self,status,value,ctype='application/json'):
            b=json.dumps(value,default=str).encode() if ctype=='application/json' else value
            self.send_response(status);self.send_header('Content-Type',ctype);self.send_header('Content-Length',str(len(b)));self.send_header('Cache-Control','no-store');self.send_header('Content-Security-Policy',CSP);self.send_header('X-Content-Type-Options','nosniff');self.end_headers();self.wfile.write(b)
        def local(self):
            return self.headers.get('Host')==f'127.0.0.1:{self.server.server_port}' and not self.headers.get('Authorization') and not self.headers.get('Cookie')
        def do_GET(self):
            if not self.local():return self.respond(403,{})
            if self.path=='/gramsetu/marketplace/':return self.respond(200,b'<!doctype html><html lang="hi"><meta charset="utf-8"><body></body></html>','text/html; charset=utf-8')
            if self.path=='/gramsetu/marketplace/city-commercial-enrollment-review.js':return self.respond(200,module,'text/javascript; charset=utf-8')
            return self.respond(404,{})
        def do_POST(self):
            try:
                if not self.local() or self.path!='/qa/review-rpc' or self.headers.get('Origin')!=f'http://127.0.0.1:{self.server.server_port}' or self.headers.get('Content-Type','').split(';')[0].lower()!='application/json':return self.respond(403,{})
                raw=self.headers.get('Content-Length','')
                if not re.fullmatch(r'[0-9]{1,4}',raw) or not 0<int(raw)<=2048:return self.respond(400,{})
                payload=json.loads(read_body(self.rfile,self.connection,int(raw)));plan(f,payload)
                with mutex:
                    try:result=rpc(db,f,payload)
                    except psycopg.Error as e:denials.append((payload['name'],e.sqlstate));return self.respond(403 if e.sqlstate=='42501' else 409,{'code':e.sqlstate})
                    calls.append(payload)
                return self.respond(200,result)
            except (ValueError,KeyError,TypeError,OverflowError):return self.respond(400,{})
            except TimeoutError:self.close_connection=True;return
            except RuntimeError:return self.respond(409,{'code':'FIXTURE_STATE_DENIED'})
    srv=JoinedFixtureServer(('127.0.0.1',0),Handler);worker=threading.Thread(target=srv.serve_forever,daemon=False);worker.start()
    try:
        env={k:os.environ[k] for k in ('PATH','HOME','CI','TMPDIR','LANG','LC_ALL','PLAYWRIGHT_BROWSERS_PATH','NODE_PATH') if k in os.environ}
        env.update(GRAMSETU_BASE_URL=f'http://127.0.0.1:{srv.server_port}',GS_ENROLLMENT_REVIEW_FIXTURE=json.dumps(f))
        subprocess.run(['node',str(ROOT/'gramsetu/marketplace/e2e/city-commercial-enrollment-review-restore.cjs')],env=env,check=True,timeout=90)
    finally:
        srv.shutdown();worker.join();srv.server_close()
        with mutex:pass
    if f['phase'] in ('DENY','REVOKED'):
        assert [p['name'] for p in calls]==[LIST] and denials==[(ACT,'42501')]
        return None
    assert [p['name'] for p in calls]==[LIST,LIST,ACT,LIST,LIST] and denials==[]
    return UUID(calls[2]['args']['p_request_id'])

if __name__=='__main__':
    from uuid import uuid4
    u=lambda:str(uuid4())
    f=dict(actor=u(),assignment=u(),enrollment=u(),phase='ATTEST')
    p=dict(name=ACT,args=dict(p_assignment=f['assignment'],p_request_id=u(),p_action='ATTEST',p_confirmed=True))
    assert plan(f,p)==(ACT,(f['assignment'],p['args']['p_request_id'],'ATTEST',True))
    for bad in [dict(p,actor=u()),dict(p,name='activate_city_commercial_business_role'),dict(p,args=dict(p['args'],p_assignment=u())),dict(p,args=dict(p['args'],p_action='ACTIVATE')),dict(p,args=dict(p['args'],p_confirmed=1)),dict(p,args=dict(p['args'],p_request_id='bad'))]:
        try:plan(f,bad)
        except ValueError:pass
        else:raise AssertionError('unexpected broad scope')
    assert plan(dict(f,actor=u(),phase='DENY'),p)[0]==ACT
    assert plan(dict(f,phase='REVOKED'),dict(p,args=dict(p['args'],p_action='ACTIVATE')))[0]==ACT
    print('PASS fixed assignment, actor, action and explicit confirmation; injected actor, generic RPC, wrong assignment/action/request denied')
