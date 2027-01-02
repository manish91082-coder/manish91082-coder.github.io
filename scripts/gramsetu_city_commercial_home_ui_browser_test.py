"""Local actual 0177 home component, disposable DB only, no request logs."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from contextlib import ExitStack
import json,os,subprocess,threading
import psycopg
from psycopg.types.json import Jsonb

def exercise_city_commercial_home_ui(db,f,stage):
    root=Path(__file__).resolve().parents[1]; module=(root/'gramsetu/marketplace/city-commercial-home.js').read_bytes(); lock=threading.Lock()
    actors={str(f[k]) for k in ('buyer','other','seller_actor','courier') if k in f}
    html=b'<!doctype html><html lang="hi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><main id="panel"></main></html>'
    methods={'list_my_city_commercial_home_work':('p_role','p_limit'),'list_my_city_commercial_home_checkout_options':('p_limit',),'list_my_city_commercial_home_address_reviews':(), 'confirm_my_city_commercial_home_address':('p_review_id','p_request_id','p_confirmed'), 'read_my_city_commercial_home_quote':('p_scope_id','p_slot_id','p_address_review_id','p_quantity'), 'submit_my_city_commercial_home_checkout':('p_request','p_contract','p_address_review','p_quantity','p_quote','p_proof_sha256','p_confirmed'),'accept_city_commercial_home_order':('p_order','p_request','p_confirmed'),'cancel_my_city_commercial_home_unpaid':('p_order','p_request','p_confirmed'),'pack_city_commercial_home':('p_order','p_authorization','p_request','p_quantity','p_seal','p_evidence','p_confirmed'),'offer_city_commercial_home_dispatch':('p_order','p_request','p_evidence','p_confirmed'),'accept_city_commercial_home_custody':('p_order','p_request','p_quantity','p_seal','p_evidence','p_confirmed'),'read_my_city_commercial_home_destination':('p_order',),'handover_city_commercial_home':('p_order','p_request','p_raw_proof','p_destination_review','p_evidence','p_confirmed')}
    class Server(BaseHTTPRequestHandler):
        def log_message(self,*a):pass
        def reply(self,status,x,typ='application/json'):
            d=json.dumps(x,default=str).encode() if typ=='application/json' else x;self.send_response(status);self.send_header('Content-Type',typ);self.send_header('Content-Length',str(len(d)));self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(d)
        def do_GET(self):
            if self.path=='/':return self.reply(200,html,'text/html; charset=utf-8')
            if self.path=='/city-commercial-home.js':return self.reply(200,module,'text/javascript; charset=utf-8')
            self.reply(404,{})
        def do_POST(self):
            actor=self.headers.get('X-Test-Actor');method=self.path.removeprefix('/rpc/')
            try:
                n=int(self.headers.get('Content-Length','0'))
                if actor not in actors or not 0<=n<10000:return self.reply(400,{})
                args=json.loads(self.rfile.read(n));keys=methods.get(method)
                if keys is None or set(keys)!=set(args):return self.reply(400,{})
                if 'p_order' in args and 'order' in f and args['p_order']!=str(f['order']):return self.reply(400,{})
                with lock,db.transaction():
                    db.execute('RESET ROLE');db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(actor,));db.execute('SET LOCAL ROLE authenticated')
                    v=db.execute('SELECT marketplace.'+method+'('+','.join(['%s']*len(keys))+')',tuple(Jsonb(args[k]) if k=='p_quote' else args[k] for k in keys)).fetchone()[0];db.execute('RESET ROLE')
                return self.reply(200,v)
            except psycopg.Error as e:return self.reply(403 if e.sqlstate=='42501' else 409,{'code':e.sqlstate})
            except (BrokenPipeError,ConnectionResetError):return
            except (ValueError,KeyError):return self.reply(400,{})
    with ExitStack() as stack:
        srv=ThreadingHTTPServer(('127.0.0.1',0),Server);t=threading.Thread(target=srv.serve_forever,daemon=True);t.start();stack.callback(lambda:(srv.shutdown(),srv.server_close(),t.join()))
        env=dict(os.environ,GS_HOME_URL=f'http://127.0.0.1:{srv.server_port}/',GS_HOME_STAGE=stage,GS_HOME_FIXTURE=json.dumps(f,default=str))
        subprocess.run(['node',str(root/'gramsetu/marketplace/e2e/city-commercial-home-restore.cjs')],env=env,check=True,timeout=90)
