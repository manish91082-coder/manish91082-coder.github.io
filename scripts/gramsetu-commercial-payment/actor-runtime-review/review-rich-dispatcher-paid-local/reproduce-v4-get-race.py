"""Use exact V4 Handler AST, with an explicit intervening irrelevant GET.
No old source modification; actual Chromium on loopback only."""
import ast,contextlib,hashlib,os,socket,sys,threading,time,textwrap
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
base=Path(sys.argv[1])
old=base/'test-browser-paid-startup-review-v4.py'
driver=base/'browser-paid-driver-startup-review-v4.py'
assert hashlib.sha256(old.read_bytes()).hexdigest()=='228476be881a28123093ffedcaeb785c90830922400abfe9b9b30b2d6d034fe0'
assert hashlib.sha256(driver.read_bytes()).hexdigest()=='d9682d904604b5aa45336e8c4217f632d09d4eeedd65bf0261718cd7a2441eb3'
text=old.read_text();classes=[n for n in ast.walk(ast.parse(text)) if isinstance(n,ast.ClassDef) and n.name=='Handler'];assert len(classes)==1
# Preserve exact class body: dedent only its enclosing module indentation.
exec(compile(textwrap.dedent('\n'.join(text.splitlines()[classes[0].lineno-1:classes[0].end_lineno])),'<exact V4 Handler>','exec'),globals())
scope={'__name__':'frozen_v4'};exec(compile(driver.read_bytes(),str(driver),'exec'),scope)
server=ThreadingHTTPServer(('127.0.0.1',0),Handler);server.daemon_threads=True
t=threading.Thread(target=server.serve_forever,daemon=True);t.start();origin='http://127.0.0.1:'+str(server.server_port)
try:
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ['GS_TEST_CHROMIUM'],args=['--no-sandbox']);c=b.new_context(service_workers='block');page=c.new_page();events=[];foreign=[]
  page.on('response',lambda r:events.append((r.request.post_data,r.status)) if r.request.url==origin+'/api/gramsetu/auth/session' else None)
  page.on('request',lambda q:foreign.append(q.url) if not q.url.startswith(origin+'/') else None)
  # Only test harness intervention: explicit GET before second existing fetch.
  # This simulates Chromium/favicon or unrelated GET ordering, never a change
  # to the actual old server code or old barrier.
  page.add_init_script("""{const f=window.fetch.bind(window);window.fetch=async(url,opts)=>{if(url==='/api/gramsetu/auth/session'&&opts?.body==='second'){await f('/favicon.ico',{cache:'no-store'}).then(r=>r.arrayBuffer());}return f(url,opts);};}""")
  result=scope['wait_anonymous_startup'](page,origin,origin+'/second200',response_timeout=2500,completion_timeout=3000,navigation_timeout=2500,observation_ms=1100,quiet_ms=180)
  assert result.status==401 and dict(events)=={'first':401,'second':401},events
  assert server.mode=='favicon.ico',server.mode
  assert not foreign,foreign
  print('PASS reproduced V4 fixture defect: intended second200, intervening favicon GET replaced shared mode, actual first401/second401 accepted by correct V4 barrier',flush=True)
  c.close();b.close()
finally:server.shutdown();server.server_close();t.join(timeout=2)
