"""Actual disposable DB bridge for scoped commercial delivery status component QA.
No hosted connections; fixed endpoint/actor/methods, no request body logs."""
from contextlib import ExitStack
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json, os, subprocess, threading
import psycopg

def exercise_city_commercial_delivery_browser(db,fixture,stage):
    root=Path(__file__).resolve().parents[1]
    module=(root/'gramsetu/marketplace/city-commercial-delivery.js').read_bytes()
    actors={fixture[k] for k in ('owner','other')}
    mutex=threading.Lock()
    html=b'<!doctype html><html lang="hi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Commercial delivery status test component</title><main id="delivery"></main></html>'
    class Base(BaseHTTPRequestHandler):
        def log_message(self,*args):pass
        def reply(self,status,payload,typ='application/json'):
            data=json.dumps(payload,default=str).encode() if typ=='application/json' else payload
            self.send_response(status);self.send_header('Content-Type',typ);self.send_header('Content-Length',str(len(data)));self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(data)
    class Static(Base):
        def do_GET(self):
            if self.path=='/':return self.reply(200,html,'text/html; charset=utf-8')
            if self.path=='/city-commercial-delivery.js':return self.reply(200,module,'text/javascript; charset=utf-8')
            self.reply(404,{})
    class Bridge(Base):
        methods={'read_my_city_commercial_delivery_status':()}
        def do_POST(self):
            actor=self.headers.get('X-Fixture-Actor');method=self.path.removeprefix('/')
            try:
                n=int(self.headers.get('Content-Length','0'))
                if actor not in actors or not 0<=n<=2048:return self.reply(400,{'code':'INVALID_SCOPE'})
                args=json.loads(self.rfile.read(n))
                if method=='session' and args=={}:return self.reply(200,{'user_id':actor})
                keys=self.methods.get(method)
                if keys is None or set(keys)!=set(args):
                    return self.reply(400,{'code':'INVALID_SCOPE'})
                query='SELECT marketplace.'+method+'('+','.join(['%s']*len(keys))+')'
                with mutex, db.transaction():
                    db.execute('SET LOCAL ROLE authenticated')
                    db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(actor,))
                    value=db.execute(query,tuple(args[k] for k in keys)).fetchone()[0]
                    db.execute('RESET ROLE')
                return self.reply(200,value)
            except psycopg.Error as e:return self.reply(403 if e.sqlstate=='42501' else 409,{'code':e.sqlstate})
            except (ValueError,KeyError):return self.reply(400,{'code':'INVALID_SCOPE'})
    with ExitStack() as stack:
        def start(cls):
            srv=ThreadingHTTPServer(('127.0.0.1',0),cls)
            t=threading.Thread(target=srv.serve_forever,daemon=True);t.start()
            def stop():srv.shutdown();srv.server_close();t.join()
            stack.callback(stop);return srv
        front=start(Static);gate=start(Bridge)
        env=dict(os.environ,GRAMSETU_DELIVERY_FRONTEND=f'http://127.0.0.1:{front.server_port}/',
                  GRAMSETU_DELIVERY_GATEWAY=f'http://127.0.0.1:{gate.server_port}/',
                  GRAMSETU_DELIVERY_STAGE=stage,GRAMSETU_DELIVERY_FIXTURE=json.dumps(fixture))
        subprocess.run(['node',str(root/'gramsetu/marketplace/e2e/city-commercial-delivery-restore.cjs')],env=env,check=True,timeout=90)
