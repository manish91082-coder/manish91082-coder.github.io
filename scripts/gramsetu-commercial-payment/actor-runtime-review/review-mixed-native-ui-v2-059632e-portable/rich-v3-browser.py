"""Actual rich shell controlled browser joined to the same typed native evaluator.
Only synthetic fixture issuer and managed session callback; no real hosted login,
network, raw proof display/storage or payment. Routes intercepted .invalid only.
"""
import os,json,hashlib,base64,mimetypes
from pathlib import Path
from playwright.sync_api import sync_playwright
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives import serialization

def h(v):return hashlib.sha256(v.encode()).hexdigest()
def b64(v):return base64.urlsafe_b64encode(v).decode().rstrip('=')
class RichMixedBrowser:
 def __init__(self,*,source,archive,route_sha,origin,actor,session_raw,group,lines,issue,call_node):
  self.source=source;self.archive=archive;self.route_sha=route_sha;self.origin=origin;self.actor=str(actor);self.session_raw=session_raw;self.group=str(group);self.lines=lines;self.issue=issue;self.call_node=call_node;self.base=origin+'/gramsetu/marketplace/';self.closed=Path(os.environ['GS_CLOSED_ROOT']).resolve();self.calls=[];self.errors=[];self.quote=None;self.reserved=None;self.reserve_args=None;self.reads=[];self.drop_ack=True
  self.signer=Ed25519PrivateKey.generate();pub=b64(self.signer.public_key().public_bytes(serialization.Encoding.Raw,serialization.PublicFormat.Raw));self.review=h('local independently scoped mixed V3 UI review')
  manifest={'version':'GS_VILLAGE_CITY_ROUTE_MANIFEST_V8','mode':'test','origin':origin,'sourceSha':source,'audience':'full_synthetic','reviewSha256':h('local route review'),'routes':{k:[] for k in ['guest','private','operations','auth','payment','packet','aftercare','refundStatus']},'offerArtifacts':{}};manifest['routes']['auth']=['session','signin','logout'];raw=json.dumps(manifest,separators=(',',':'));self.ui_route=h(raw)
  self.build={'enabled':True,'rpcMode':'same_origin_village_city_v8','mode':'test','origin':origin,'sourceSha':source,'authUrl':origin+'/api/gramsetu/auth','routeManifestJson':raw,'routeManifestSha256':self.ui_route}
  self.approval={'version':'GS_RICH_MIXED_NATIVE_UI_V2','mode':'test','sourceSha':source,'routeManifestSha256':self.ui_route,'nativeRouteSha256':route_sha,'origin':origin,'reviewSha256':self.review,'publicKey':pub}
  self.pw=sync_playwright().start();self.browser=self.pw.chromium.launch(executable_path=os.environ['GS_CHROMIUM_EXECUTABLE'],headless=True,args=['--no-sandbox']);self.context=self.browser.new_context(viewport={'width':390,'height':900},service_workers='block');self.context.route('**/*',self.route);self.page=self.context.new_page();self.page.on('pageerror',lambda e:self.errors.append(str(e)))
 def route(self,r):
  from urllib.parse import urlsplit
  req=r.request;u=urlsplit(req.url)
  if f'{u.scheme}://{u.netloc}'!=self.origin:return r.abort()
  def js(v,status=200):r.fulfill(status=status,content_type='application/json',body=json.dumps(v,separators=(',',':')))
  if u.path=='/api/gramsetu/auth/session':return js({'userId':self.actor,'expiresAtMs':int(__import__('time').time()*1000)+120000})
  prefix='/api/gramsetu/protected-test/mixed-v3/'
  if u.path.startswith(prefix):
   op=u.path[len(prefix):];a=req.post_data_json;headers=req.all_headers();assert req.method=='POST' and headers.get('x-gramsetu-expected-actor')==self.actor and headers.get('origin')==self.origin and headers.get('sec-fetch-site') in (None,'same-origin') and 'authorization' not in headers and headers.get('referer','').startswith(self.base) and req.frame.url.startswith(self.base) and req.url.startswith(self.origin+'/')
   # Playwright .invalid route interception omits Sec-Fetch-Site (observed exact probe).
   # Only this fixture corroborates the browser frame/Referer/Origin/target.
   # The actual Node V3 handler still requires exact same-origin Fetch metadata.
   self.calls.append(op)
   if op=='AUTHORIZE':
    assert a in ({'path':'/workspace/customer/cart'},{'path':'/workspace/customer/orders'});path=a['path'];raw=json.dumps({'version':'GS_MIXED_NATIVE_UI_CAP_V2','mode':'test','actor':self.actor,'sessionSha256':h(self.session_raw),'role':'BUYER','path':path,'origin':self.origin,'sourceSha':self.source,'routeManifestSha256':self.ui_route,'nativeRouteSha256':self.route_sha,'reviewSha256':self.review,'operation':'RESERVE' if path.endswith('/cart') else 'READ','groupRequest':self.group,'pickup':{'scope':self.lines[0]['scopeId'],'slot':self.lines[0]['slotId'],'quantity':1},'home':{'scope':self.lines[1]['scopeId'],'slot':self.lines[1]['slotId'],'quantity':1},'expiresAtMs':int(__import__('time').time()*1000)+290000},separators=(',',':'));return js({'payload':raw,'signature':b64(self.signer.sign(raw.encode()))})
   assert op in ('QUOTE','RESERVE','GROUP_STATUS');assert a['groupRequest']==self.group
   if op=='QUOTE':assert a=={'groupRequest':self.group};self.quote=self.call_node(self.issue(op),a,self.session_raw);return js(self.quote)
   if op=='RESERVE':assert set(a)=={'groupRequest','requestId','quoteDigest','pickupConfirmed','homeConfirmed','pickupProofSha256','homeProofSha256'} and a['pickupConfirmed'] is True and a['homeConfirmed'] is True and a['pickupProofSha256']!=a['homeProofSha256'];assert self.reserve_args is None;self.reserve_args=a;self.reserved=self.call_node(self.issue(op),a,self.session_raw);return r.abort('failed') if self.drop_ack else js(self.reserved)
   assert a=={'groupRequest':self.group};v=self.call_node(self.issue(op),a,self.session_raw);self.reads.append(v);return js(v)
  if u.path.startswith('/api/'):return r.fulfill(status=404,body='')
  rel=u.path.removeprefix('/gramsetu/marketplace/') or 'index.html'
  if rel=='rich-city-build.js':
   actual=(self.closed/rel).read_text();assert 'export const RICH_CITY_MIXED_NATIVE_V2_UI_BUILD=null;' in actual;actual=actual.replace('export const RICH_CITY_BUILD=null;','export const RICH_CITY_BUILD='+json.dumps(self.build,separators=(',',':'))+';').replace('export const RICH_CITY_MIXED_NATIVE_V2_UI_BUILD=null;','export const RICH_CITY_MIXED_NATIVE_V2_UI_BUILD='+json.dumps(self.approval,separators=(',',':'))+';');return r.fulfill(content_type='text/javascript',body=actual)
  f=(self.closed/rel).resolve();assert f.is_relative_to(self.closed)
  if not f.is_file():return r.fulfill(status=404,body='')
  return r.fulfill(content_type={'js':'text/javascript','mjs':'text/javascript'}.get(f.suffix.lstrip('.'),mimetypes.guess_type(f.name)[0] or 'application/octet-stream'),body=f.read_bytes())
 def open_quote(self):
  self.page.goto(self.base+'#/workspace/customer/cart');p=self.page;panel=p.locator('[data-rich-mixed-dormant]');panel.get_by_role('button',name='केंद्र और घर का अलग दाम जाँचें').click(timeout=15000);panel.get_by_role('button',name='दोनों अलग टेस्ट ऑर्डर एक साथ दर्ज करें').wait_for(timeout=15000);assert self.quote is not None and self.calls.count('QUOTE')==1
  for i,l in enumerate(self.quote['quote']['lines']):card=panel.locator('[data-mixed-native-line='+l['journey']+']');text=card.inner_text();assert all(x in text for x in [l['product'],l['seller'],l['destination'],str(l['revision'])]);assert card.locator('input[type=checkbox]').count()==1
  b=panel.get_by_role('button',name='दोनों अलग टेस्ट ऑर्डर एक साथ दर्ज करें');assert b.is_disabled();panel.locator('[data-mixed-native-line=PICKUP] input').check();assert b.is_disabled();assert self.calls.count('RESERVE')==0
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1');p.set_viewport_size({'width':1440,'height':900});assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1');return self.quote
 def submit(self):
  p=self.page;panel=p.locator('[data-rich-mixed-dormant]');panel.locator('[data-mixed-native-line=HOME] input').check();b=panel.get_by_role('button',name='दोनों अलग टेस्ट ऑर्डर एक साथ दर्ज करें');assert b.is_enabled();b.click();panel.get_by_text('स्थिति अनिश्चित। वही अनुरोध फिर न भेजें; सिर्फ सर्वर स्थिति जाँचें।').wait_for(timeout=15000);assert self.calls.count('RESERVE')==1 and self.reserved is not None;assert panel.get_by_role('button',name='दोनों अलग टेस्ट ऑर्डर एक साथ दर्ज करें').count()==0
  panel.get_by_role('button',name='सिर्फ सर्वर स्थिति जाँचें').click();panel.locator('[data-mixed-native-receipt]').wait_for(timeout=15000);assert panel.locator('[data-mixed-native-order]').count()==2;assert self.calls.count('RESERVE')==1;assert not any(self.reserve_args[k] in panel.inner_text() for k in ('pickupProofSha256','homeProofSha256'))
  p.goto(self.base+'#/workspace/customer/orders');panel=p.locator('[data-rich-mixed-dormant]');panel.get_by_role('button',name='सिर्फ सर्वर स्थिति जाँचें').click(timeout=15000);panel.locator('[data-mixed-native-receipt]').wait_for(timeout=15000);assert panel.locator('[data-mixed-native-order]').count()==2;assert self.calls.count('RESERVE')==1 and self.calls.count('GROUP_STATUS')>=2;assert not self.errors,self.errors
  return self.reserved,self.reserve_args
 def close(self):
  try:
   try:self.context.close()
   finally:self.browser.close()
  except Exception:pass
  finally:
   try:self.pw.stop()
   except Exception:pass
