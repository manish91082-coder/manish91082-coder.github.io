"""Local actual reviewed packet UI test; no client evidence hashes or real cash."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
import json,os,subprocess,threading
import psycopg

def exercise_city_commercial_center_cash_ui(db,f):
 root=Path(__file__).resolve().parents[1];module=(root/'gramsetu/marketplace/city-commercial-center-cash.js').read_bytes();mutex=threading.Lock();actors={str(f[k]) for k in ('actor','other')};html=b'<!doctype html><html lang="hi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><main id="panel"></main></html>'
 methods={'list_my_city_commercial_center_cash_work':('p_role','p_limit'),'choose_my_city_commercial_center_cash':('p_order','p_authorization','p_request','p_confirmed'),'apply_my_city_commercial_center_cash_packet':('p_packet','p_request','p_confirmed')}
 class Server(BaseHTTPRequestHandler):
  def log_message(self,*a):pass
  def reply(self,status,x,typ='application/json'):
   d=json.dumps(x,default=str).encode() if typ=='application/json' else x;self.send_response(status);self.send_header('Content-Type',typ);self.send_header('Content-Length',str(len(d)));self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(d)
  def do_GET(self):
   if self.path=='/':return self.reply(200,html,'text/html; charset=utf-8')
   if self.path=='/city-commercial-center-cash.js':return self.reply(200,module,'text/javascript; charset=utf-8')
   return self.reply(404,{})
  def do_POST(self):
   try:
    actor=self.headers.get('X-Test-Actor');method=self.path.removeprefix('/rpc/');n=int(self.headers.get('Content-Length','0'))
    if actor not in actors or not 0<=n<2048:return self.reply(400,{})
    args=json.loads(self.rfile.read(n));keys=methods.get(method)
    if keys is None or set(keys)!=set(args):return self.reply(400,{})
    if 'p_order' in args and args['p_order']!=str(f['order']):return self.reply(400,{})
    if 'p_packet' in args and args['p_packet']!=str(f['packet']):return self.reply(400,{})
    with mutex,db.transaction():
     db.execute('RESET ROLE');db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(actor,));db.execute('SET LOCAL ROLE authenticated')
     result=db.execute('SELECT marketplace.'+method+'('+','.join(['%s']*len(keys))+')',tuple(args[k] for k in keys)).fetchone()[0];db.execute('RESET ROLE')
    return self.reply(200,result)
   except psycopg.Error as e:return self.reply(403 if e.sqlstate=='42501' else 409,{'code':e.sqlstate})
   except (BrokenPipeError,ConnectionResetError):return
 srv=ThreadingHTTPServer(('127.0.0.1',0),Server);t=threading.Thread(target=srv.serve_forever,daemon=True);t.start()
 try:subprocess.run(['node',str(root/'gramsetu/marketplace/e2e/city-commercial-center-cash-restore.cjs')],env=dict(os.environ,GS_CASH_URL=f'http://127.0.0.1:{srv.server_port}/',GS_CASH_FIXTURE=json.dumps(f,default=str)),check=True,timeout=90)
 finally:srv.shutdown();srv.server_close();t.join()
