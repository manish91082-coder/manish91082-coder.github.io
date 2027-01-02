"""Actual local HTTPS Chromium only. Private native callbacks are called by
server; browser cannot choose actor/session or supply SQL/proof. No real account."""
import hashlib,json,os,re,secrets,socket,socketserver,ssl,subprocess,tempfile,threading,select
from pathlib import Path
from http.server import HTTPServer,BaseHTTPRequestHandler
from playwright.sync_api import sync_playwright
P=Path(__file__).resolve().parent
ORIGIN='https://gs-slot-ui-review.invalid';HOST='gs-slot-ui-review.invalid'
UUID=re.compile(r'^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
def digest(s):return hashlib.sha256(s.encode()).hexdigest()
def run_browser(source_root, buyer,other,order,token_b,token_o,native):
 counts={'read':0,'apply':0,'pay':0,'order':0};auth={token_b:buyer,token_o:other}
 # Source import has exact detached Q05 base and future review patch.
 module=(P/'city-commercial-buyer.js').read_bytes()
 assert hashlib.sha256(module).hexdigest()=='517b382ffdb9a57013ee16d21c80d1d74136c95824071723de976950bf7d4c75'
 disclosure=(Path(source_root)/'city-commercial-public-disclosure.js').read_bytes()
 document=b'''<!doctype html><html lang="hi"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>GramSetu local signed TEST</title><main id="app"></main><script type="module">
 import {configureCityCommercialBuyer,mountCityCommercialBuyer} from '/city-commercial-buyer.js';
 async function call(path,body){const r=await fetch(path,{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw Error('HTTP_DENIED');return await r.json();}
 configureCityCommercialBuyer({enabled:true,mode:'test',slotReplacementEnabled:true,getSession:()=>call('/api/session',{}),callRpc:(name,args)=>call('/api/order',{name,args}),readSlotReplacement:a=>call('/api/slot/read',a),applySlotReplacement:a=>call('/api/slot/apply',a),startPayment:a=>call('/api/pay-check',a),openPaymentCheckout:()=>{throw Error('PAYMENT_NOT_MOUNTED')},confirmPaymentCheckout:()=>{throw Error('PAYMENT_NOT_MOUNTED')}});
 mountCityCommercialBuyer('/workspace/customer/orders',document.querySelector('#app'));
 </script></html>'''
 class H(BaseHTTPRequestHandler):
  def log_message(self,*args):pass
  def respond(self,status,body=b'',ctype='application/json',cookie=None):
   self.send_response(status);self.send_header('content-type',ctype);self.send_header('content-length',str(len(body)));self.send_header('cache-control','no-store');self.send_header('referrer-policy','no-referrer');self.send_header('x-content-type-options','nosniff')
   if cookie:self.send_header('set-cookie','qa_session='+cookie+'; Secure; HttpOnly; SameSite=Strict; Path=/')
   self.end_headers();self.wfile.write(body)
  def do_GET(self):
   if self.headers.get('Host')!=HOST:return self.respond(403)
   if self.path in ('/buyer','/other'):return self.respond(200,document,'text/html; charset=utf-8',token_b if self.path=='/buyer' else token_o)
   if self.path=='/city-commercial-buyer.js':return self.respond(200,module,'text/javascript; charset=utf-8')
   if self.path=='/city-commercial-public-disclosure.js':return self.respond(200,disclosure,'text/javascript; charset=utf-8')
   return self.respond(404)
  def do_POST(self):
   try:
    if self.headers.get('Host')!=HOST or self.headers.get('Origin')!=ORIGIN or self.headers.get('Sec-Fetch-Site')!='same-origin' or self.headers.get('Content-Type')!='application/json':return self.respond(403)
    tok=self.headers.get('Cookie','').removeprefix('qa_session=');actor=auth.get(tok)
    if not actor:return self.respond(401)
    size=int(self.headers.get('Content-Length','0'))
    if not 2<=size<=16384:return self.respond(400)
    a=json.loads(self.rfile.read(size));assert isinstance(a,dict)
    if self.path=='/api/session' and a=={}:v={'user':{'id':actor}}
    elif self.path=='/api/order' and a=={'name':'list_my_city_commercial_orders','args':{'p_limit':20}}:counts['order']+=1;v=native(actor,digest(tok),'ORDER',None)
    elif self.path=='/api/slot/read' and set(a)=={'orderId'} and UUID.fullmatch(a['orderId']):counts['read']+=1;v=native(actor,digest(tok),'READ',a)
    elif self.path=='/api/slot/apply' and set(a)=={'orderId','packetId','requestId','quote','confirmed'} and all(isinstance(a[k],str) and UUID.fullmatch(a[k]) for k in ('orderId','packetId','requestId')) and isinstance(a['quote'],dict) and a['confirmed'] is True:counts['apply']+=1;v=native(actor,digest(tok),'APPLY',a)
    elif self.path=='/api/pay-check' and set(a)=={'orderId'} and UUID.fullmatch(a['orderId']):counts['pay']+=1;v=native(actor,digest(tok),'PAY',a)
    else:return self.respond(400)
    if v is None:return self.respond(403)
    return self.respond(200,json.dumps(v,ensure_ascii=False,separators=(',',':'),default=str).encode())
   except Exception:return self.respond(403)
 # TLS test cert private, never exported. Browser routes only exact logical
 # host through CONNECT, no external host is contacted.
 with tempfile.TemporaryDirectory(prefix='gs-slot-ui-') as td:
  key=Path(td)/'key.pem';crt=Path(td)/'cert.pem'
  subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(crt),'-days','1','-subj','/CN='+HOST,'-addext','subjectAltName=DNS:'+HOST],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  web=HTTPServer(('127.0.0.1',0),H);ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(crt,key);web.socket=ctx.wrap_socket(web.socket,server_side=True)
  class Proxy(socketserver.BaseRequestHandler):
   def handle(self):
    conn=self.request;conn.settimeout(10);head=b''
    while b'\r\n\r\n' not in head and len(head)<8192:
     z=conn.recv(4096)
     if not z:return
     head+=z
    if head.split(b'\r\n',1)[0]!=('CONNECT '+HOST+':443 HTTP/1.1').encode():return
    try:
     with socket.create_connection(('127.0.0.1',web.server_port),timeout=5) as upstream:
      conn.sendall(b'HTTP/1.1 200 Connection Established\r\n\r\n');rest=head.split(b'\r\n\r\n',1)[1]
      if rest:upstream.sendall(rest)
      conn.settimeout(None);upstream.settimeout(None)
      while True:
       ready,_,_=select.select([conn,upstream],[],[],30)
       if not ready:return
       for src in ready:
        z=src.recv(65536)
        if not z:return
        (upstream if src is conn else conn).sendall(z)
    except OSError:return
  class PS(socketserver.ThreadingTCPServer):daemon_threads=True;allow_reuse_address=True
  proxy=PS(('127.0.0.1',0),Proxy);wt=threading.Thread(target=web.serve_forever,daemon=True);pt=threading.Thread(target=proxy.serve_forever,daemon=True);wt.start();pt.start()
  try:
   with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ['GS_TEST_CHROMIUM'],headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    def page(path,width):
     c=browser.new_context(viewport={'width':width,'height':900},ignore_https_errors=True,proxy={'server':'http://127.0.0.1:'+str(proxy.server_address[1])})
     p=c.new_page();bad=[];p.on('request',lambda r:bad.append(1) if not r.url.startswith(ORIGIN+'/') else None);p.goto(ORIGIN+path,wait_until='domcontentloaded');return c,p,bad
    c,p,bad=page('/buyer',390);card=p.locator('[data-commercial-order]');choose=card.get_by_role('button',name='दूसरा समय देखें');choose.wait_for(timeout=30000)
    assert card.get_by_role('button',name='सुरक्षित भुगतान खोलें').count()==1
    # Capture exact approved packet via actual signed read, never raw proof.
    first=p.evaluate("""async order=>(await (await fetch('/api/slot/read',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({orderId:order})})).json())""",order)
    assert first['status']=='AVAILABLE' and first['quote']['total_minor']==3000
    stale=dict(first['quote']);stale['tax_minor']+=1
    a={'orderId':order,'packetId':first['packetId'],'requestId':first['requestId'],'quote':stale,'confirmed':True}
    assert p.evaluate("""async a=>(await fetch('/api/slot/apply',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(a)})).status""",a)==403
    before=counts['apply'];choose.click();card.get_by_text('मंज़ूर शर्तें',exact=True).wait_for(timeout=20000)
    assert card.get_by_role('button',name='सुरक्षित भुगतान खोलें').count()==0
    card.get_by_role('button',name='नए समय की पुष्टि करें').click();assert counts['apply']==before
    # Existing Q05 offline path removes private DOM, no auto submit, explicit
    # re-open and current fresh server order review needed.
    c.set_offline(True);p.get_by_text('थैले और निजी रिकॉर्ड की जानकारी छिपी है।').wait_for(timeout=20000);assert card.count()==0
    c.set_offline(False);p.get_by_role('button',name='सुरक्षित थैला फिर खोलें').click();p.get_by_role('button',name='मेरे ऑर्डर जाँचें').click();choose.wait_for(timeout=20000);assert counts['apply']==before
    choose.click();check=card.get_by_label('मैंने नया समय, वही केंद्र, कुल दाम और शर्तें पढ़कर पुष्टि की।');check.check();card.get_by_role('button',name='नए समय की पुष्टि करें').click()
    card.get_by_text('नया समय सर्वर पर दर्ज है।',exact=False).wait_for(timeout=30000)
    assert counts['apply']==before+1 and card.get_by_role('button',name='सुरक्षित भुगतान खोलें').count()==0
    # Exact replay from actual HTTPS path, no new mutation.
    a['quote']=first['quote'];r=p.evaluate("""async a=>{const r=await fetch('/api/slot/apply',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(a)});return {status:r.status,value:await r.json()}}""",a)
    assert r['status']==200 and r['value']['status']=='PROFILE_REVIEW_REQUIRED'
    assert p.evaluate("""async order=>(await fetch('/api/pay-check',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({orderId:order})})).status""",order)==403
    p.reload(wait_until='domcontentloaded');card.get_by_text('नया समय सर्वर पर दर्ज है।',exact=False).wait_for(timeout=30000);assert card.get_by_role('button',name='सुरक्षित भुगतान खोलें').count()==0
    oc,op,obad=page('/other',1440);op.get_by_text('अभी कोई ऑर्डर नहीं मिला।').wait_for(timeout=20000);assert op.locator('[data-commercial-order]').count()==0
    assert op.evaluate("""async order=>(await fetch('/api/slot/read',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({orderId:order})})).status""",order)==403
    assert not bad and not obad
    oc.close();c.close();browser.close()
   print('PASS actual native HTTPS Q90 buyer form, explicit review/confirmation, Q05 offline privacy/reopen, exact replay, changed-slot payment closed, refresh and foreign denial',flush=True)
   return first
  finally:
   web.shutdown();proxy.shutdown();web.server_close();proxy.server_close();wt.join(5);pt.join(5)
