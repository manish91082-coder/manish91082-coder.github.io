"""Focused real Chromium loopback request-order and fail-closed barrier review."""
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
   script="""const get=(x)=>fetch('/api/gramsetu/auth/session',{method:'POST',body:x}).then(r=>r.arrayBuffer()).catch(()=>{});get('first');"""
   if mode!='single':script+="setTimeout(()=>get('second'),100);"
   body=("<!doctype html><meta charset=utf-8><script>"+script+"</script>").encode()
   self.send_response(200);self.send_header('Content-Type','text/html');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
  def do_POST(self):
   tag=self.rfile.read(int(self.headers.get('Content-Length','0'))).decode()
   mode=self.server.mode
   status=200 if (mode=='first200' and tag=='first') or (mode=='second200' and tag=='second') else 401
   body=b'{"testOnly":true}'
   self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(body)));self.end_headers()
   if tag=='first' and mode in ('reorder','first200','second200','broken'):
    self.wfile.write(body[:1]);self.wfile.flush();time.sleep(.45)
    if mode=='broken':
     self.close_connection=True
     with contextlib.suppress(OSError):self.connection.shutdown(socket.SHUT_RDWR)
     return
    self.wfile.write(body[1:])
   else:self.wfile.write(body)
   with contextlib.suppress(BrokenPipeError,ConnectionResetError):self.wfile.flush()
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
   visit('reorder',v2_repro);print('PASS reproduced V2 false mismatch: first response A=401, first completion B=401')
   def success(page,url):
    response=wait_anonymous_startup(page,origin,url,response_timeout=3000,completion_timeout=3000,navigation_timeout=3000)
    assert response.status==401 and response.request.post_data=='first'
   for mode in ('single','ordered','reorder'):
    visit(mode,success);print('PASS V3 exact first-request completion '+mode)
   def fail_status(page,url):
    try:wait_anonymous_startup(page,origin,url,response_timeout=3000,completion_timeout=3000,navigation_timeout=3000)
    except AssertionError as ex:
     assert 'anonymous session status' in str(ex) or 'anonymous startup response status' in str(ex)
    else:raise AssertionError('unauthorized response accepted')
   for mode in ('first200','second200'):
    visit(mode,fail_status);print('PASS V3 denied non401 '+mode)
   def fail_broken(page,url):
    try:wait_anonymous_startup(page,origin,url,response_timeout=1200,completion_timeout=1400,navigation_timeout=1200)
    except PWTimeout:pass
    else:raise AssertionError('incomplete exact target wrongly accepted')
   visit('broken',fail_broken);print('PASS V3 denied incomplete target despite matching second completion (bounded)')
   browser.close()
 finally:server.shutdown();server.server_close();thread.join(timeout=2)
if __name__=='__main__':
 # Normal portable CI execution imports the exact derived driver file.
 if len(sys.argv)==2 and sys.argv[1]=='--stdin-source':
  scope={'__name__':'derived_driver'};exec(compile(sys.stdin.read(),'<derived-driver>','exec'),scope);run_tests(scope['wait_anonymous_startup'])
 else:
  import importlib.util,pathlib
  spec=importlib.util.spec_from_file_location('derived_driver',pathlib.Path(__file__).with_name('browser-paid-driver-startup-review-v3.py'));module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);run_tests(module.wait_anonymous_startup)
