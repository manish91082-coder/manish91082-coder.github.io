"""Focused native Chromium loopback V4 startup Request correlation, no external network."""
import os,sys,time,threading,socket,contextlib
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout

def run_tests(wait_anonymous_startup):
 class Handler(BaseHTTPRequestHandler):
  protocol_version='HTTP/1.1'
  def log_message(self,*args):pass
  def do_GET(self):
   mode=urlparse(self.path).path.strip('/')
   self.server.mode=mode
   script="""const get=(x)=>fetch('/api/gramsetu/auth/session',{method:'POST',body:x}).then(r=>r.arrayBuffer()).catch(()=>{});"""
   if mode in ('late200','late401','latebroken','latefailed'):
    script+="get('first').then(()=>setTimeout(()=>get('second'),250));"
   else:
    script+="get('first');"
    if mode!='single':script+="setTimeout(()=>get('second'),100);"
   body=("<!doctype html><meta charset=utf-8><script>"+script+"</script>").encode()
   self.send_response(200);self.send_header('Content-Type','text/html');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
  def do_POST(self):
   tag=self.rfile.read(int(self.headers.get('Content-Length','0'))).decode()
   mode=self.server.mode
   status=200 if (mode=='first200' and tag=='first') or (mode in ('second200','delayed200','late200') and tag=='second') else 401
   if tag=='second' and mode in ('delayed200','delayed401'):time.sleep(.35)
   if tag=='second' and mode=='latefailed':
    self.close_connection=True
    with contextlib.suppress(OSError):self.connection.shutdown(socket.SHUT_RDWR)
    return
   body=b'{"testOnly":true}'
   try:
    self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(body)));self.end_headers()
    if tag=='first' and mode in ('reorder','first200','second200','firstbroken') or tag=='second' and mode in ('secondbroken','latebroken','incomplete'):
     self.wfile.write(body[:1]);self.wfile.flush()
     if mode=='incomplete':
      time.sleep(2.4)
      return
     time.sleep(.45)
     if mode in ('firstbroken','secondbroken','latebroken'):
      self.close_connection=True
      with contextlib.suppress(OSError):self.connection.shutdown(socket.SHUT_RDWR)
      return
     self.wfile.write(body[1:])
    else:self.wfile.write(body)
    self.wfile.flush()
   except (BrokenPipeError,ConnectionResetError):pass
 server=ThreadingHTTPServer(('127.0.0.1',0),Handler);server.daemon_threads=True
 thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start();origin='http://127.0.0.1:'+str(server.server_port)
 try:
  with sync_playwright() as p:
   browser=p.chromium.launch(executable_path=os.environ['GS_TEST_CHROMIUM'],args=['--no-sandbox'])
   def visit(mode,fn):
    ctx=browser.new_context(service_workers='block');page=ctx.new_page()
    try:return fn(page,origin+'/'+mode)
    finally:ctx.close()
   def v2_repro(page,url):
    match=lambda q:q.url==origin+'/api/gramsetu/auth/session' and q.method=='POST'
    with page.expect_response(lambda r:match(r.request),timeout=3000) as startup,page.expect_request_finished(match,timeout=3000) as ended:page.goto(url,timeout=3000)
    assert startup.value.request.post_data=='first' and ended.value.post_data=='second'
    assert startup.value.status==401 and ended.value.response().status==401
    assert ended.value!=startup.value.request
   visit('reorder',v2_repro);print('PASS reproduced V2 false mismatch: response A=401, completion B=401',flush=True)
   def invoke(page,url):
    return wait_anonymous_startup(page,origin,url,response_timeout=1200,completion_timeout=1700,navigation_timeout=1200,observation_ms=650,quiet_ms=180)
   def success(page,url):
    seen={}
    def track(r):
     if r.request.url==origin+'/api/gramsetu/auth/session':
      seen[r.request.post_data]=r.status
    page.on('response',track)
    response=invoke(page,url)
    assert response.status==401 and response.request.post_data=='first'
    assert seen==({'first':401} if url.endswith('/single') else {'first':401,'second':401}),seen
   for mode in ('single','ordered','reorder','delayed401','late401'):
    visit(mode,success);print('PASS V4 every matching request completed 401 '+mode,flush=True)
   def fail_status(page,url):
    events=[]
    def mark(kind,q):
     if q.url==origin+'/api/gramsetu/auth/session':events.append((kind,q.post_data))
    page.on('requestfinished',lambda q:mark('finished',q));page.on('response',lambda r:mark('response',r.request))
    try:invoke(page,url)
    except AssertionError as ex:
     assert 'anonymous session status' in str(ex) or 'anonymous startup response status' in str(ex),str(ex)
    else:raise AssertionError('unauthorized response accepted')
    if url.endswith(('/delayed200','/late200')):
     assert events.index(('finished','first'))<events.index(('response','second')),events
   for mode in ('first200','second200','delayed200','late200'):
    visit(mode,fail_status);print('PASS V4 denied non401 '+mode,flush=True)
   def fail_broken(page,url):
    try:invoke(page,url)
    except AssertionError as ex:
     assert 'request failed' in str(ex) or 'incomplete or not quiescent' in str(ex),str(ex)
    else:raise AssertionError('incomplete/failed matching request accepted')
   for mode in ('firstbroken','secondbroken','latebroken','latefailed','incomplete'):
    visit(mode,fail_broken);print('PASS V4 denied failed/incomplete '+mode,flush=True)
   browser.close()
 finally:server.shutdown();server.server_close();thread.join(timeout=2)
if __name__=='__main__':
 if len(sys.argv)==2 and sys.argv[1]=='--stdin-source':
  scope={'__name__':'derived_driver'};exec(compile(sys.stdin.read(),'<derived-driver>','exec'),scope);run_tests(scope['wait_anonymous_startup'])
 else:
  import importlib.util,pathlib
  spec=importlib.util.spec_from_file_location('derived_driver',pathlib.Path(__file__).with_name('browser-paid-driver-startup-review-v4.py'));module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);run_tests(module.wait_anonymous_startup)
