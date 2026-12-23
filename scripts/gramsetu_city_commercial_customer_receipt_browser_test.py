"""Actual responsive receipt UI against disposable live DB transaction."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from contextlib import ExitStack
import json,os,subprocess,threading
import psycopg

def exercise_city_commercial_customer_receipt_browser(db,order,buyer,other):
    root=Path(__file__).resolve().parents[1]; module=(root/'gramsetu/marketplace/city-commercial-customer-receipts.js').read_bytes();lock=threading.Lock()
    actors={str(buyer),str(other)}
    order_number=db.execute('SELECT order_number FROM marketplace.orders WHERE id=%s',(order,)).fetchone()[0]
    html=b'<!doctype html><html lang="hi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:8px}article{min-width:0;overflow-wrap:anywhere}button{max-width:100%}pre{white-space:pre-wrap}</style><main></main></html>'
    methods={'list_my_city_commercial_customer_receipt_orders':('p_limit',),'read_my_city_commercial_customer_receipt':('p_order',)}
    class Server(BaseHTTPRequestHandler):
        def log_message(self,*a):pass
        def reply(self,status,x,typ='application/json'):
            d=json.dumps(x,default=str).encode() if typ=='application/json' else x;self.send_response(status);self.send_header('Content-Type',typ);self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(d)));self.end_headers();self.wfile.write(d)
        def do_GET(self):
            if self.path=='/':return self.reply(200,html,'text/html; charset=utf-8')
            if self.path=='/city-commercial-customer-receipts.js':return self.reply(200,module,'text/javascript; charset=utf-8')
            self.reply(404,{})
        def do_POST(self):
            actor=self.headers.get('X-Test-Actor');method=self.path.removeprefix('/rpc/')
            try:
                n=int(self.headers.get('Content-Length','0'))
                if actor not in actors or not 0<=n<10000:return self.reply(400,{})
                args=json.loads(self.rfile.read(n));keys=methods.get(method)
                if keys is None or set(keys)!=set(args) or ('p_order' in args and args['p_order']!=str(order)):return self.reply(400,{})
                with lock,db.transaction():
                    db.execute('RESET ROLE');db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(actor,));db.execute('SET LOCAL ROLE authenticated')
                    v=db.execute('SELECT marketplace.'+method+'('+','.join(['%s']*len(keys))+')',tuple(args[k] for k in keys)).fetchone()[0];db.execute('RESET ROLE')
                return self.reply(200,v)
            except psycopg.Error as e:return self.reply(403 if e.sqlstate=='42501' else 409,{'code':e.sqlstate})
            except (BrokenPipeError,ConnectionResetError):return
            except (ValueError,KeyError):return self.reply(400,{})
    with ExitStack() as stack:
        srv=ThreadingHTTPServer(('127.0.0.1',0),Server);t=threading.Thread(target=srv.serve_forever,daemon=True);t.start();stack.callback(lambda:(srv.shutdown(),srv.server_close(),t.join()))
        env=dict(os.environ,GS_RECEIPT_TEST_URL=f'http://127.0.0.1:{srv.server_port}/',GS_RECEIPT_TEST_FIXTURE=json.dumps({'order':order,'buyer':buyer,'other':other,'order_number':order_number},default=str))
        subprocess.run(['node',str(root/'gramsetu/marketplace/e2e/city-commercial-customer-receipt.cjs')],env=env,check=True,timeout=90)
