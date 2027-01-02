"""Exact already-reviewed synthetic settlement packet, actual disposable UI only.
Assigned Finance/Ops isolated contexts; no private bank data, payout or provider.
"""
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from uuid import UUID,uuid4
import json,os,re,subprocess,threading
import psycopg
from psycopg.pq import TransactionStatus
from gramsetu_city_commercial_actual_browser_test import ENABLED,CSP,JoinedFixtureServer,read_body,require_disposable_fixture,GUC_NAMES,is_uuid

ROOT=Path(__file__).resolve().parents[1]
LIST='list_my_city_commercial_settlement_packets'
PREP='prepare_my_city_commercial_settlement_packet'
CONF='confirm_my_city_commercial_settlement_packet'
SQL={LIST:('p_mode','p_limit'),PREP:('p_packet_id','p_mode','p_confirmed'),CONF:('p_packet_id','p_mode','p_confirmed')}
def plan(f,p):
    if (type(f) is not dict or set(f)!={'actor','order','packet','batch','phase','net'} or f['phase'] not in ('FINANCE','OPS','DENY','READ')
        or not all(is_uuid(f[k]) for k in ('actor','order','packet')) or (f['phase'] in ('OPS','READ') and not is_uuid(f['batch'])) or type(f['net']) is not int or f['net']!=2882
        or type(p) is not dict or set(p)!={'name','args'} or type(p['name']) is not str or p['name'] not in SQL or type(p['args']) is not dict or set(p['args'])!=set(SQL[p['name']])):
        raise ValueError('fixture scope')
    n,a=p['name'],p['args']
    if n==LIST and a=={'p_mode':'test','p_limit':30}:pass
    elif (n==PREP and f['phase'] in ('FINANCE','DENY') or n==CONF and f['phase'] in ('OPS','DENY')) and a=={'p_packet_id':f['packet'],'p_mode':'test','p_confirmed':True} and a['p_confirmed'] is True:pass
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
    require_disposable_fixture(db);f=dict(f);plan(f,{'name':LIST,'args':{'p_mode':'test','p_limit':30}})
    module=(ROOT/'gramsetu/marketplace/city-commercial-finance.js').read_bytes();mutex=threading.Lock();calls=[];denials=[]
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):pass
        def respond(self,status,value,ctype='application/json'):
            b=json.dumps(value,default=str).encode() if ctype=='application/json' else value
            self.send_response(status);self.send_header('Content-Type',ctype);self.send_header('Content-Length',str(len(b)));self.send_header('Cache-Control','no-store');self.send_header('Content-Security-Policy',CSP);self.send_header('X-Content-Type-Options','nosniff');self.end_headers();self.wfile.write(b)
        def local(self):return self.headers.get('Host')==f'127.0.0.1:{self.server.server_port}' and not self.headers.get('Authorization') and not self.headers.get('Cookie')
        def do_GET(self):
            if not self.local():return self.respond(403,{})
            if self.path=='/gramsetu/marketplace/':return self.respond(200,b'<!doctype html><html lang="hi"><meta charset="utf-8"><body></body></html>','text/html; charset=utf-8')
            if self.path=='/gramsetu/marketplace/city-commercial-finance.js':return self.respond(200,module,'text/javascript; charset=utf-8')
            return self.respond(404,{})
        def do_POST(self):
            try:
                if not self.local() or self.path!='/qa/settlement-rpc' or self.headers.get('Origin')!=f'http://127.0.0.1:{self.server.server_port}' or self.headers.get('Content-Type','').split(';')[0].lower()!='application/json':return self.respond(403,{})
                raw=self.headers.get('Content-Length','')
                if not re.fullmatch(r'[0-9]{1,4}',raw) or not 0<int(raw)<=2048:return self.respond(400,{})
                p=json.loads(read_body(self.rfile,self.connection,int(raw)))
                with mutex:
                    plan(f,p)
                    if p['name']!=LIST and any(q['name']!=LIST for q,_ in calls):raise ValueError('one phase mutation')
                    try:result=rpc(db,f,p)
                    except psycopg.Error as e:denials.append((p['name'],e.sqlstate));return self.respond(403 if e.sqlstate=='42501' else 409,{'code':e.sqlstate})
                    calls.append((p,result))
                return self.respond(200,result)
            except (ValueError,KeyError,TypeError,OverflowError):return self.respond(400,{})
            except TimeoutError:self.close_connection=True;return
            except RuntimeError:return self.respond(409,{'code':'FIXTURE_STATE_DENIED'})
    srv=JoinedFixtureServer(('127.0.0.1',0),Handler);worker=threading.Thread(target=srv.serve_forever,daemon=False);worker.start()
    try:
        env={k:os.environ[k] for k in ('PATH','HOME','CI','TMPDIR','LANG','LC_ALL','PLAYWRIGHT_BROWSERS_PATH','NODE_PATH') if k in os.environ}
        env.update(GRAMSETU_BASE_URL=f'http://127.0.0.1:{srv.server_port}',GS_SETTLEMENT_FIXTURE=json.dumps(f))
        subprocess.run(['node',str(ROOT/'gramsetu/marketplace/e2e/city-commercial-settlement-restore.cjs')],env=env,check=True,timeout=90)
    finally:
        srv.shutdown();worker.join();srv.server_close()
        with mutex:pass
    if f['phase']=='DENY':
        assert not calls and denials==[(LIST,'42501'),(PREP,'42501'),(CONF,'42501')]
        return None
    if f['phase']=='READ':
        assert [q['name'] for q,_ in calls]==[LIST] and not denials
        return None
    expected=PREP if f['phase']=='FINANCE' else CONF
    assert not denials and [q['name'] for q,_ in calls]==[LIST,expected,LIST]
    return calls[1][1]
if __name__=='__main__':
    u=lambda:str(uuid4());f=dict(actor=u(),order=u(),packet=u(),batch=None,phase='FINANCE',net=2882)
    p=dict(name=PREP,args=dict(p_packet_id=f['packet'],p_mode='test',p_confirmed=True));assert plan(f,p)[0]==PREP
    for bad in [dict(p,actor=u()),dict(p,name=CONF),dict(p,name='commercial_gateway_claim_intent'),dict(p,args=dict(p['args'],p_packet_id=u())),dict(p,args=dict(p['args'],p_mode='live')),dict(p,args=dict(p['args'],p_confirmed=1))]:
        try:plan(f,bad)
        except ValueError:pass
        else:raise AssertionError('unexpected scope')
    print('PASS exact fixed actor/pinned packet, test mode, prepare/confirm role and affirmative consent; no money/payout method')
