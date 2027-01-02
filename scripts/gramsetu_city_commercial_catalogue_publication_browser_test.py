"""Bounded actual native fixture browser: author/consent/publish; review fails
closed without trusted bytes. Independent verifier mutation remains existing SQL.
No photo fabrication, managed Auth, provider, live grants or hosted operations.
"""
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from uuid import UUID,uuid4
from hashlib import sha256
import json,os,re,subprocess,threading
import psycopg
from psycopg.pq import TransactionStatus
from gramsetu_city_commercial_actual_browser_test import ENABLED,CSP,JoinedFixtureServer,read_body,require_disposable_fixture,GUC_NAMES,is_uuid
ROOT=Path(__file__).resolve().parents[1]
TERMS='synthetic catalogue QA terms'
CONTEXT='read_my_city_commercial_catalogue_context'
LIST='list_my_city_commercial_catalogue_work'
PERMISSIONS='read_my_city_commercial_catalogue_permissions'
EVIDENCE='read_city_commercial_catalogue_review_evidence'
SUBMIT='submit_city_commercial_catalogue_draft'
CONSENT='confirm_city_commercial_catalogue_producer'
PUBLISH='publish_city_commercial_catalogue'
SQL={
 CONTEXT:("p_category","p_search","p_limit"),
 LIST:("p_limit",),
 PERMISSIONS:("p_draft",),
 EVIDENCE:("p_draft","p_manifest"),
 SUBMIT:("p_draft","p_policy","p_location","p_family","p_producer_site","p_name","p_variant","p_quantity","p_unit","p_materials","p_activity","p_price_minor","p_confirmed"),
 CONSENT:("p_draft","p_terms_sha256","p_request","p_confirmed"),
 PUBLISH:("p_draft","p_request","p_confirmed"),
}
PHASES={'AUTHOR','CONSENT','REVIEW_CLOSED','PUBLISH','DENY'}
def plan(f,p):
    if (type(f) is not dict or set(f)!={'actor','phase','draft','policy','location','family','source','manifest'} or f['phase'] not in PHASES or not all(is_uuid(f[k]) for k in ('actor','policy','location','family','source'))
        or (f['draft'] is None and f['phase']!='AUTHOR') or (f['draft'] is not None and not is_uuid(f['draft'])) or (f['phase']=='REVIEW_CLOSED' and not is_uuid(f['manifest']))
        or type(p) is not dict or set(p)!={'name','args'} or type(p['name']) is not str or p['name'] not in SQL or type(p['args']) is not dict or set(p['args'])!=set(SQL[p['name']])):
        raise ValueError('fixture scope')
    n,a=p['name'],p['args'];phase=f['phase']
    if n==CONTEXT and a in ({'p_category':'ART','p_search':'','p_limit':30},{'p_category':'ART','p_search':'QA commercial art','p_limit':30}) and (not a['p_search'] or phase=='AUTHOR'):pass
    elif n==LIST and a=={'p_limit':30}:pass
    elif n==PERMISSIONS and f['draft'] is not None and a['p_draft']==f['draft']:pass
    elif n==EVIDENCE and phase=='REVIEW_CLOSED' and a=={'p_draft':f['draft'],'p_manifest':f['manifest']}:pass
    elif n==SUBMIT and phase=='AUTHOR' and (f['draft'] is None or a['p_draft']==f['draft']) and is_uuid(a['p_draft']) and a['p_policy']==f['policy'] and a['p_location']==f['location'] and a['p_family']==f['family'] and a['p_producer_site']==f['source'] and (a['p_name'],a['p_variant'],a['p_quantity'],a['p_unit'],a['p_materials'],a['p_activity'],a['p_price_minor'])==('QA woven item','blue',1,'piece','QA cotton','MADE',2500) and type(a['p_quantity']) is int and type(a['p_price_minor']) is int and a['p_confirmed'] is True:pass
    elif n==CONSENT and phase in ('CONSENT','DENY') and a['p_draft']==f['draft'] and a['p_terms_sha256']==sha256(TERMS.encode()).hexdigest() and is_uuid(a['p_request']) and a['p_confirmed'] is True:pass
    elif n==PUBLISH and phase=='PUBLISH' and a['p_draft']==f['draft'] and is_uuid(a['p_request']) and a['p_confirmed'] is True:pass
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
    module=(ROOT/'gramsetu/marketplace/city-commercial-catalogue.js').read_bytes()
    mutex=threading.Lock();calls=[];denials=[]
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):pass
        def respond(self,status,value,ctype='application/json'):
            b=json.dumps(value,default=str).encode() if ctype=='application/json' else value
            self.send_response(status);self.send_header('Content-Type',ctype);self.send_header('Content-Length',str(len(b)));self.send_header('Cache-Control','no-store');self.send_header('Content-Security-Policy',CSP);self.send_header('X-Content-Type-Options','nosniff');self.end_headers();self.wfile.write(b)
        def local(self):return self.headers.get('Host')==f'127.0.0.1:{self.server.server_port}' and not self.headers.get('Authorization') and not self.headers.get('Cookie')
        def do_GET(self):
            if not self.local():return self.respond(403,{})
            if self.path=='/gramsetu/marketplace/':return self.respond(200,b'<!doctype html><html lang="hi"><meta charset="utf-8"><body></body></html>','text/html; charset=utf-8')
            if self.path=='/gramsetu/marketplace/city-commercial-catalogue.js':return self.respond(200,module,'text/javascript; charset=utf-8')
            return self.respond(404,{})
        def do_POST(self):
            try:
                if not self.local() or self.path!='/qa/catalogue-publication-rpc' or self.headers.get('Origin')!=f'http://127.0.0.1:{self.server.server_port}' or self.headers.get('Content-Type','').split(';')[0].lower()!='application/json':return self.respond(403,{})
                raw=self.headers.get('Content-Length','')
                if not re.fullmatch(r'[0-9]{1,4}',raw) or not 0<int(raw)<=4096:return self.respond(400,{})
                p=json.loads(read_body(self.rfile,self.connection,int(raw)))
                with mutex:
                    plan(f,p)
                    try:result=rpc(db,f,p)
                    except psycopg.Error as e:denials.append((p['name'],e.sqlstate));return self.respond(403 if e.sqlstate=='42501' else 409,{'code':e.sqlstate})
                    if p['name']==SUBMIT:
                        if result!=UUID(p['args']['p_draft']):raise RuntimeError('draft mismatch')
                        f['draft']=p['args']['p_draft']
                    calls.append((p,result))
                return self.respond(200,result)
            except (ValueError,KeyError,TypeError,OverflowError):return self.respond(400,{})
            except TimeoutError:self.close_connection=True;return
            except RuntimeError:return self.respond(409,{'code':'FIXTURE_STATE_DENIED'})
    srv=JoinedFixtureServer(('127.0.0.1',0),Handler);worker=threading.Thread(target=srv.serve_forever,daemon=False);worker.start()
    try:
        env={k:os.environ[k] for k in ('PATH','HOME','CI','TMPDIR','LANG','LC_ALL','PLAYWRIGHT_BROWSERS_PATH','NODE_PATH') if k in os.environ}
        env.update(GRAMSETU_BASE_URL=f'http://127.0.0.1:{srv.server_port}',GS_CATALOGUE_PUBLICATION_FIXTURE=json.dumps(f))
        subprocess.run(['node',str(ROOT/'gramsetu/marketplace/e2e/city-commercial-catalogue-publication-restore.cjs')],env=env,check=True,timeout=90)
    finally:
        srv.shutdown();worker.join();srv.server_close()
        with mutex:pass
    mutations=[(p,r) for p,r in calls if p['name'] in (SUBMIT,CONSENT,PUBLISH)]
    if f['phase']=='DENY':
        assert not mutations and denials==[(CONSENT,'42501')]
        return None
    if f['phase']=='REVIEW_CLOSED':
        assert not mutations and not denials and sum(p['name']==EVIDENCE for p,_ in calls)==1
        return None
    expected={'AUTHOR':SUBMIT,'CONSENT':CONSENT,'PUBLISH':PUBLISH}[f['phase']]
    assert not denials and len(mutations)==1 and mutations[0][0]['name']==expected
    p,r=mutations[0];return UUID(p['args']['p_draft'] if expected==SUBMIT else p['args']['p_request']),r
if __name__=='__main__':
    u=lambda:str(uuid4());f=dict(actor=u(),phase='AUTHOR',draft=None,policy=u(),location=u(),family=u(),source=u(),manifest=None)
    p=dict(name=SUBMIT,args=dict(p_draft=u(),p_policy=f['policy'],p_location=f['location'],p_family=f['family'],p_producer_site=f['source'],p_name='QA woven item',p_variant='blue',p_quantity=1,p_unit='piece',p_materials='QA cotton',p_activity='MADE',p_price_minor=2500,p_confirmed=True))
    assert plan(f,p)[0]==SUBMIT
    for bad in [dict(p,actor=u()),dict(p,name='review_city_commercial_catalogue'),dict(p,args=dict(p['args'],p_quantity=True)),dict(p,args=dict(p['args'],p_family=u())),dict(p,args=dict(p['args'],p_confirmed=False))]:
        try:plan(f,bad)
        except ValueError:pass
        else:raise AssertionError('unexpected plan')
    try:plan(dict(f,draft=u()),p)
    except ValueError:pass
    else:raise AssertionError('different post-bound draft')
    print('PASS fixed actor/phase, exact author fields, bound draft, no review mutation or foreign input')
