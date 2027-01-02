"""Actual local Chromium + causal startup transport recovery regression."""
import contextlib,copy,importlib.util,json,os,socket,tempfile,threading
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright
P=Path(__file__).parent
spec=importlib.util.spec_from_file_location('v6',P/'browser-paid-driver-startup-review-v6.py');v6=importlib.util.module_from_spec(spec);spec.loader.exec_module(v6)
token='1'*32
events=[{'event':'request','request':1},{'event':'response','request':1,'status':401},{'event':'requestfinished','request':1},{'event':'request','request':2},{'event':'response','request':2,'status':401},{'event':'requestfailed','request':2,'failure':'net::ERR_ABORTED'}]
trace=[{'event':k,'request':i,'attempt':token,**({'status':401} if k=='finish' else {'completed':True} if k=='close' else {})} for i in [1,2] for k in ['start','finish','close']]
assert v6.independently_completed_abort(events,token,trace)
for modify in [
 lambda e,t:e[1].update(status=200),
 lambda e,t:e[-1].update(failure='net::ERR_CONNECTION_RESET'),
 lambda e,t:e[-2].update(status=200),
 lambda e,t:e.pop(-2),
 lambda e,t:t.pop(),
 lambda e,t:t[-1].update(completed=False),
 lambda e,t:t[-2].update(status=200),
 lambda e,t:t[-1].update(attempt='2'*32),
 lambda e,t:e[2].update(event='requestfailed',failure='net::ERR_ABORTED'),
 lambda e,t:e.append({'event':'request','request':3}),
 lambda e,t:t.extend([{'event':'start','request':9,'attempt':token}]),
]:
 e,t=copy.deepcopy(events),copy.deepcopy(trace);modify(e,t);assert not v6.independently_completed_abort(e,token,t)
for kw in ({'extra_post':True},{'foreign':True},{'main_navigations':2}):assert not v6.independently_completed_abort(events,token,trace,**kw)
print('PASS pure classification: one exact completed abort, 14 denied mutations/side-effect variants',flush=True)

@contextlib.contextmanager
def diagnostic(_):yield
class Fixture:
 def __init__(self,mode,trace_path):
  self.mode=mode;self.trace_path=trace_path;self.tokens={};self.lock=threading.Lock();self.seq=0;self.requests=[];self.contexts=[]
 def row(self,attempt,request,event,**extra):
  if self.mode=='missing_correlation' and request==2 and event=='close':return
  with self.lock:
   with open(self.trace_path,'a') as f:f.write(json.dumps({'event':event,'attempt':attempt,'request':request,**extra})+'\n')
 def handler(self):
  fixture=self
  class H(BaseHTTPRequestHandler):
   protocol_version='HTTP/1.1'
   def log_message(self,*args):pass
   def do_GET(self):
    if self.path!='/fixture':self.send_response(404);self.send_header('Content-Length','0');self.end_headers();return
    a=self.headers.get('X-GS-Startup-Attempt')
    with fixture.lock:
     mode=fixture.tokens.setdefault(a,('abort' if fixture.mode=='repeat_abort' else fixture.mode) if not fixture.tokens or fixture.mode=='repeat_abort' else 'success')
    script="""async function run(tag,abort=false) {const c=new AbortController();try {const r=await fetch('/api/gramsetu/auth/session',{method:'POST',body:tag,signal:c.signal});if(abort)c.abort();await r.arrayBuffer();}catch(e){}}
    (async()=>{await run('first'); MODE })();"""
    nextstep="await run('second',true);" if mode in ('abort','missing_correlation','incomplete_host') else "await run('second',false);"
    if mode=='double_abort':nextstep="await Promise.all([run('second',true),run('third',true)]);"
    if mode=='extra_post':nextstep="await fetch('/unexpected',{method:'POST'});await run('second',true);"
    b=('<!doctype html><link rel="icon" href="data:,"><script>'+script.replace('MODE',nextstep)+'</script>').encode();self.send_response(200);self.send_header('Content-Length',str(len(b)));self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(b)
   def do_POST(self):
    a=self.headers.get('X-GS-Startup-Attempt');tag=self.rfile.read(int(self.headers.get('Content-Length','0'))).decode()
    with fixture.lock:
     mode=fixture.tokens[a];fixture.seq+=1;i=fixture.seq;fixture.requests.append((a,tag,self.path))
    if self.path!='/api/gramsetu/auth/session':self.send_response(403);self.send_header('Content-Length','0');self.end_headers();return
    fixture.row(a,i,'start')
    if mode=='wrong_failure' and tag=='second':
     self.close_connection=True;self.connection.shutdown(socket.SHUT_RDWR);return
    status=200 if mode=='non401' and tag=='second' else 401
    big=tag!='first' and mode in ('abort','missing_correlation','incomplete_host','double_abort','extra_post')
    body=b' '*262144 if big else b'{}'
    try:
     self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(body)));self.end_headers()
     if mode=='incomplete_host' and tag=='second':
      self.wfile.write(body[:1]);self.wfile.flush()
      # No successful host finish; release only when browser cancels/server cleans.
      self.close_connection=True;return
     self.wfile.write(body);self.wfile.flush();fixture.row(a,i,'finish',status=status);fixture.row(a,i,'close',completed=True)
    except (BrokenPipeError,ConnectionResetError):fixture.row(a,i,'close',completed=False)
  return H
 def run(self,browser):
  class LocalServer(ThreadingHTTPServer):
   def handle_error(self,request,address):
    import sys
    if not isinstance(sys.exc_info()[1],(ConnectionResetError,BrokenPipeError)):super().handle_error(request,address)
  srv=LocalServer(('127.0.0.1',0),self.handler());srv.daemon_threads=True
  t=threading.Thread(target=srv.serve_forever,daemon=True);t.start();origin='http://127.0.0.1:'+str(srv.server_port)
  try:
   def on_context(page,attempt,index):
    self.contexts.append((page.context,attempt))
    if self.mode=='repeat_abort' or index==0 and self.mode in ('abort','missing_correlation','incomplete_host','double_abort','extra_post'):
     # Actual browser throttles receipt, while the local server independently
     # finishes the whole response into its socket before JS cancels reading.
     cdp=page.context.new_cdp_session(page)
     cdp.send('Network.emulateNetworkConditions',{'offline':False,'latency':0,'downloadThroughput':65536,'uploadThroughput':65536})
   result=None
   try:
    result=v6.open_reviewed_anonymous_context(browser,390,origin,origin+'/fixture',self.trace_path,diagnostic,startup_options={'response_timeout':2000,'completion_timeout':3500,'navigation_timeout':3000,'observation_ms':700,'quiet_ms':180},on_context=on_context)
   except AssertionError:
    if self.mode=='abort':raise
   else:
    if self.mode!='abort':raise AssertionError('negative was accepted: '+self.mode)
    assert len(self.contexts)==2 and len(self.tokens)==2 and self.contexts[0][0] is not self.contexts[1][0]
    assert self.contexts[0][0] not in browser.contexts,'old browser context retained'
    result[0].close()
   if self.mode!='abort':
    expected=2 if self.mode=='repeat_abort' else 1
    assert result is None and len(self.contexts)==expected and len(self.tokens)==expected,('unexpected retry',self.mode,len(self.contexts))
   assert all(c not in browser.contexts for c,a in self.contexts)
   print('PASS actual fresh-context classification '+self.mode,flush=True)
  finally:srv.shutdown();srv.server_close();t.join(timeout=2)

if __name__=='__main__':
 with tempfile.TemporaryDirectory() as d, sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ['GS_TEST_CHROMIUM'],args=['--no-sandbox'])
  try:
   for mode in ['abort','non401','missing_correlation','incomplete_host','wrong_failure','double_abort','extra_post','repeat_abort']:
    Fixture(mode,Path(d)/(mode+'.jsonl')).run(b)
  finally:b.close()
