"""Deterministic V5 startup fixture, actual Chromium, exact local HTTP only.
V4 production/helper remains unmodified. Correlate fixture scenario by request
header, not last GET. Explicit body release and positive fixture assertions.
"""
import argparse,contextlib,hashlib,importlib.util,json,os,socket,sys,threading,time,uuid
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
V4_SHA='d9682d904604b5aa45336e8c4217f632d09d4eeedd65bf0261718cd7a2441eb3'
SESSION='/api/gramsetu/auth/session'
# mode: first/second status, relationship, failure, delayed response gate.
CASES={
 'single':({'first':401},'single',None,False),
 'ordered':({'first':401,'second':401},'ordered',None,False),
 'reorder':({'first':401,'second':401},'reorder',None,False),
 'delayed401':({'first':401,'second':401},'ordered',None,True),
 'late401':({'first':401,'second':401},'late',None,False),
 'first200':({'first':200,'second':401},'reorder',None,False),
 'second200':({'first':401,'second':200},'reorder',None,False),
 'delayed200':({'first':401,'second':200},'ordered',None,True),
 'late200':({'first':401,'second':200},'late',None,False),
 'firstbroken':({'first':401,'second':401},'reorder','firstbroken',False),
 'secondbroken':({'first':401,'second':401},'ordered','secondbroken',False),
 'latebroken':({'first':401,'second':401},'late','secondbroken',False),
 'latefailed':({'first':401,'second':401},'late','secondfailed',False),
 'incomplete':({'first':401,'second':401},'ordered','incomplete',False),
}
class Scenario:
 def __init__(self,mode):
  self.mode=mode;self.token=uuid.uuid4().hex;self.statuses,self.relationship,self.failure,self.delayed=CASES[mode]
  self.events=[];self.lock=threading.Lock();self.release=threading.Event();self.first_finished=threading.Event();self.second_headers=threading.Event();self.stop=threading.Event()
 def add(self,*event):
  with self.lock:self.events.append(event)
 def wait(self,e):return e.wait(5) and not self.stop.is_set()

def make_handler(cases):
 class Handler(BaseHTTPRequestHandler):
  protocol_version='HTTP/1.1'
  def log_message(self,*args):pass
  def send(self,status,body=b'',mime='text/plain'):
   self.send_response(status);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(body)));self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(body);self.wfile.flush()
  def do_GET(self):
   path=urlparse(self.path).path
   if path=='/favicon.ico':self.send(204);return
   if not path.startswith('/fixture/') or path.split('/')[-1] not in cases:self.send(404);return
   s=cases[path.split('/')[-1]]
   js='''const token=TOKEN,relation=RELATION;
   const opts=tag=>({method:'POST',headers:{'X-Startup-Fixture':token},body:tag});
   const noise=()=>fetch('/favicon.ico',{cache:'no-store'}).catch(()=>{});
   const release=()=>fetch('/fixture-release',{method:'POST',headers:{'X-Startup-Fixture':token},body:''}).catch(()=>{});
   let second=null;
   async function issue(tag,onHeaders){try{const r=await fetch('/api/gramsetu/auth/session',opts(tag));if(onHeaders)onHeaders();await r.arrayBuffer();return r.status;}catch{return 'failed';}}
   async function launchSecond(){await noise();return issue('second');}
   (async()=>{const first=issue('first',relation==='reorder'?()=>{second=launchSecond().finally(release)}:null);
   await first;
   if(relation==='ordered'||relation==='late'){if(relation==='late')await new Promise(r=>setTimeout(r,280));second=launchSecond();}
   if(second)await second;window.__fixtureDone=true;})();'''
   js=js.replace('TOKEN',json.dumps(s.token)).replace('RELATION',json.dumps(s.relationship))
   self.send(200,('<!doctype html><meta charset=utf-8><link rel="icon" href="data:,"><script>'+js+'</script>').encode(),'text/html');return
  def do_POST(self):
   token=self.headers.get('X-Startup-Fixture');s=cases.get(token);path=urlparse(self.path).path
   if s is None:self.send(404);return
   tag=self.rfile.read(int(self.headers.get('Content-Length','0'))).decode()
   if path=='/fixture-release':
    s.add('release','second');s.release.set();self.send(204);return
   if path!=SESSION or tag not in s.statuses:self.send(400);return
   s.add('arrived',tag)
   if tag=='second' and s.delayed and not s.wait(s.first_finished):self.send(503);return
   if tag=='second' and s.failure=='secondfailed':
    s.add('failed-before-response',tag);self.disconnect();return
   status=s.statuses[tag];body=b'{"testOnly":true}'
   try:
    self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(body)));self.send_header('Cache-Control','no-store');self.end_headers()
    # Header emitted and one byte exposes the first response without completing it.
    s.add('response',tag,status)
    if tag=='first' and s.relationship=='reorder' or tag=='second' and s.failure in ('secondbroken','incomplete'):
     self.wfile.write(body[:1]);self.wfile.flush()
     if tag=='first':
      if not s.wait(s.release):self.disconnect();return
      if s.failure=='firstbroken':s.add('failed-after-header',tag);self.disconnect();return
     elif s.failure=='secondbroken':
      if not s.wait(s.second_headers):self.disconnect();return
      s.add('failed-after-header',tag);self.disconnect();return
     else:
      s.stop.wait(5);self.disconnect();return
     self.wfile.write(body[1:])
    else:self.wfile.write(body)
    self.wfile.flush();s.add('body-complete',tag)
   except (BrokenPipeError,ConnectionResetError):s.add('peer-closed',tag)
  def disconnect(self):
   self.close_connection=True
   with contextlib.suppress(OSError):self.connection.shutdown(socket.SHUT_RDWR)
 return Handler

def run_tests(wait_anonymous_startup,stress_repeats):
 cases={};server=ThreadingHTTPServer(('127.0.0.1',0),make_handler(cases));server.daemon_threads=True
 thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start();origin='http://127.0.0.1:'+str(server.server_port)
 cpu_stop=threading.Event()
 def cpu_load():
  data=b'a'*262144
  while not cpu_stop.is_set():hashlib.sha256(data).digest()
 try:
  with sync_playwright() as p:
   browser=p.chromium.launch(executable_path=os.environ['GS_TEST_CHROMIUM'],args=['--no-sandbox'])
   def visit(mode,repro=False):
    s=Scenario(mode);cases[s.token]=s;ctx=browser.new_context(service_workers='block');page=ctx.new_page();events=[];foreign=[];match=lambda q:q.url==origin+SESSION and q.method=='POST'
    def track_request(q):
     if not q.url.startswith(origin+'/') and not q.url.startswith('data:'):foreign.append(q.url)
     if match(q):events.append(('request',q.post_data,time.monotonic(),q))
    def track_response(r):
     if match(r.request):
      events.append(('response',r.request.post_data,time.monotonic(),r.status))
      if r.request.post_data=='second':s.second_headers.set()
    def track_finish(q):
     if match(q):
      events.append(('finished',q.post_data,time.monotonic(),q))
      if q.post_data=='first':s.first_finished.set()
    def track_fail(q):
     if match(q):events.append(('failed',q.post_data,time.monotonic(),q))
    page.on('request',track_request);page.on('response',track_response);page.on('requestfinished',track_finish);page.on('requestfailed',track_fail)
    url=origin+'/fixture/'+s.token
    try:
     if repro:
      with page.expect_response(lambda r:match(r.request),timeout=5000) as a,page.expect_request_finished(match,timeout=5000) as b:page.goto(url,timeout=5000)
      assert a.value.request.post_data=='first' and b.value.post_data=='second' and a.value.request!=b.value and a.value.status==401 and b.value.response().status==401
      page.wait_for_function('window.__fixtureDone===true',timeout=5000)
     else:
      problem=None
      try:
       response=wait_anonymous_startup(page,origin,url,response_timeout=2500,completion_timeout=3000,navigation_timeout=2500,observation_ms=1100,quiet_ms=180)
      except AssertionError as e:problem=str(e)
      if mode in ('single','ordered','reorder','delayed401','late401'):
       assert problem is None,problem;assert response.status==401 and response.request.post_data=='first'
      elif '200' in mode:
       assert problem and ('anonymous session status' in problem or 'anonymous startup response status' in problem),'unauthorized response accepted: '+mode
      else:
       assert problem and ('request failed' in problem or 'incomplete or not quiescent' in problem),('bad failure reason',problem)
      if mode!='incomplete':page.wait_for_function('window.__fixtureDone===true',timeout=5000)
     # Independent fixture assertion: actual browser requests and responses
     # must be the intended per-case statuses, not inferred from helper result.
     tags=list(s.statuses);requests=[e[1] for e in events if e[0]=='request'];actual={e[1]:e[3] for e in events if e[0]=='response'}
     expected={k:v for k,v in s.statuses.items() if not(k=='second' and s.failure=='secondfailed')}
     assert requests==tags,(mode,'requests',requests);assert actual==expected,(mode,'response statuses',actual,expected)
     observed=[(e[0],e[1]) for e in events]
     for tag in tags:
      assert observed.count(('request',tag))==1
      assert observed.count(('response',tag))==(1 if tag in expected else 0)
     if s.relationship=='reorder':assert observed.index(('response','first'))<observed.index(('request','second'))<observed.index(('finished','second'))<observed.index(('failed' if s.failure=='firstbroken' else 'finished','first')),observed
     if s.relationship in ('ordered','late'):assert observed.index(('finished','first'))<observed.index(('request','second')),observed
     if s.relationship=='late':
      t0=next(e[2] for e in events if e[:2]==('finished','first'));t1=next(e[2] for e in events if e[:2]==('request','second'));assert t1-t0>=.18,(mode,t1-t0)
     if s.failure in ('secondbroken','secondfailed'):assert ('failed','second') in observed
     if s.failure=='incomplete':assert ('finished','second') not in observed and ('failed','second') not in observed
     with s.lock:
      served={e[1]:e[2] for e in s.events if e[0]=='response'};assert served==expected,(mode,served,expected)
     assert not foreign,foreign
     return mode
    finally:
     s.stop.set();s.release.set();s.first_finished.set();s.second_headers.set();ctx.close();cases.pop(s.token,None)
   visit('reorder',True);print('PASS V2 false URL-level completion mismatch reproduced with causal release',flush=True)
   for mode in CASES:visit(mode);print('PASS V5 deterministic fixture '+mode,flush=True)
   load=threading.Thread(target=cpu_load,daemon=True);load.start()
   try:
    for i in range(stress_repeats):
     for mode in ('second200','first200','delayed200','late200','reorder','late401'):
      visit(mode);print('PASS V5 stress '+str(i+1)+' '+mode,flush=True)
   finally:cpu_stop.set();load.join(timeout=2)
   browser.close()
 finally:
  cpu_stop.set();server.shutdown();server.server_close();thread.join(timeout=2)

if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--driver',type=Path,default=Path(__file__).with_name('browser-paid-driver-startup-review-v4.py'));p.add_argument('--stress-repeats',type=int,default=2);a=p.parse_args()
 assert 0<=a.stress_repeats<=10
 raw=a.driver.read_bytes();assert hashlib.sha256(raw).hexdigest()==V4_SHA,'unexpected V4 barrier source'
 scope={'__name__':'frozen_v4'};exec(compile(raw,str(a.driver),'exec'),scope);run_tests(scope['wait_anonymous_startup'],a.stress_repeats)
