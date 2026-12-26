"""Exact source render in Chromium, intercepted synthetic same-origin HTTP only.
No real credentials, connection to host, provider, bank or payout."""
import json,time,mimetypes,re,hashlib
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
P=Path(__file__).resolve().parent
SRC=P.parent/'gs-c27-protected-reissue/mirror/gramsetu/marketplace'
SOURCE='c27ff918b2b34c17dae3c031d73fb3840ea9b86b'
ORIGIN='https://gs-finance-review.invalid'
BASE=ORIGIN+'/gramsetu/marketplace/'
sha=lambda x:hashlib.sha256(x.encode()).hexdigest()
def config_blob(public,enabled=True,ordinary=False):
    routes={k:[] for k in ('guest','private','operations','auth','payment','packet','aftercare','refundStatus')};routes['auth']=['session']
    if ordinary:routes['refundStatus']=['finance-list','finance-read']
    manifest=json.dumps(dict(version='GS_VILLAGE_CITY_ROUTE_MANIFEST_V8',mode='test',origin=ORIGIN,sourceSha=SOURCE,audience='full_synthetic',reviewSha256=sha('synthetic finance review'),routes=routes,offerArtifacts={}),separators=(',',':'))
    build=dict(enabled=True,rpcMode='same_origin_village_city_v8',mode='test',origin=ORIGIN,sourceSha=SOURCE,authUrl=ORIGIN+'/api/gramsetu/auth',routeManifestJson=manifest,routeManifestSha256=sha(manifest))
    m=json.dumps(dict(version='GS_FINANCE_SETTLEMENT_LOCAL_ROUTE_V3',mode='test',origin=ORIGIN,sourceSha=SOURCE,routeManifestSha256=sha(manifest),hostReviewSha256=sha('isolated fixture only'),capabilityPublicKey=public),separators=(',',':'))
    approval=dict(version='GS_RICH_FINANCE_SETTLEMENT_UI_V3',manifestJson=m,manifestSha256=sha(m))
    text=(P/'rich-city-build.js').read_text().replace('RICH_CITY_BUILD=null','RICH_CITY_BUILD='+json.dumps(build))
    if enabled:text=text.replace('RICH_CITY_FINANCE_SETTLEMENT_UI_BUILD=null','RICH_CITY_FINANCE_SETTLEMENT_UI_BUILD='+json.dumps(approval))
    if ordinary:
        bm=json.dumps(dict(version='GS_BENEFICIARY_STATEMENT_ROUTE_V1',mode='test',origin=ORIGIN,sourceSha=SOURCE,routeManifestSha256=sha(manifest),hostReviewSha256=sha('separate existing beneficiary read review'),aclSha256='e745865e707ccc305ba9b946c7073a9338b6ae7000943753e771426b81998cf3',roles=['finance']),separators=(',',':'))
        text=text.replace('RICH_CITY_STATEMENT_UI_BUILD=null','RICH_CITY_STATEMENT_UI_BUILD='+json.dumps(dict(version='GS_RICH_BENEFICIARY_UI_V1',manifestJson=bm,manifestSha256=sha(bm))))
        text=text.replace('RICH_CITY_REFUND_UI_BUILD=null','RICH_CITY_REFUND_UI_BUILD='+json.dumps(dict(version='GS_RICH_REFUND_UI_V1',mode='test',sourceSha=SOURCE,routeManifestSha256=sha(manifest),uiReviewSha256=sha('separate existing refund status review'),roles=['finance'])))
    return text
def run_browser(fin,ops,buyer,packet,order,fsig,osig,act,stage,review,enabled=True):
    # Only a server-side assignment may select a lane and signer. No arbitrary
    # RPC name/actor/order passed from the browser. The native SQL admission,
    # challenge, HMAC and independent review checks remain authoritative.
    assigned={str(fin):'finance',str(ops):'ops'};calls=[];errors=[];foreign=[]; signing=Ed25519PrivateKey.generate(); public=signing.public_key().public_bytes_raw().hex()
    with sync_playwright() as pw:
      chrome=P.parent/'gs-playwright-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'
      browser=pw.chromium.launch(executable_path=str(chrome),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
      def context(actor,flag=True,ordinary=False,attack=None):
        ctx=browser.new_context(viewport={'width':390,'height':844},service_workers='block')
        session={'actor':str(actor),'valid':True,'generation':fsig if str(actor)==str(fin) else osig if str(actor)==str(ops) else 'f'*64}
        def handler(route):
            request=route.request;u=urlsplit(request.url)
            if u.scheme!='https' or u.netloc!=urlsplit(ORIGIN).netloc:
                foreign.append(request.url);route.abort();return
            def reply(value,status=200):
                route.fulfill(status=status,json=value,headers={'Cache-Control':'no-store'})
            path=u.path
            if path.startswith('/api/'):
                if request.method!='POST':return reply({'code':'METHOD'},405)
                try:body=request.post_data_json
                except:return reply({'code':'BODY'},400)
                current=session['actor'] if session['valid'] else None
                if path=='/api/gramsetu/auth/session' and body=={}:
                    return reply({'userId':current,'expiresAtMs':int(time.time()*1000)+60000}) if current else reply({'code':'AUTH_REQUIRED'},401)
                if path=='/api/gramsetu/beneficiary-statements/finance/list':
                    if not ordinary or current!=str(fin) or request.headers.get('x-gramsetu-expected-actor')!=current or body!={'offset':0}:return reply({'code':'DENIED'},403)
                    return reply(dict(testOnly=True,scope='PICKUP_AND_EXACT_WHOLESALE',rows=[],nextOffset=None,wholesale=[],wholesaleTruncated=False,payoutsEnabled=False))
                if path=='/api/gramsetu/finance-settlement/capability':
                    if not flag or current not in assigned or request.headers.get('x-gramsetu-expected-actor')!=current or not isinstance(body,dict) or list(body)!=['nonce'] or not re.fullmatch('[a-f0-9]{64}',body['nonce']):return reply({'code':'DENIED'},403)
                    role=assigned[current];target='/workspace/finance/settlements' if role=='finance' else '/workspace/ops/finance'
                    config=json.loads(config_blob(public,False,ordinary).split('RICH_CITY_BUILD=',1)[1].split(';',1)[0]); payload=json.dumps(dict(version='GS_FINANCE_SETTLEMENT_CAPABILITY_V3',mode='test',origin=ORIGIN,sourceSha=SOURCE,routeManifestSha256=config['routeManifestSha256'],actor=current,role=role,path=target,packetId=str(packet),orderId=str(order),netMinor=review['netMinor'],statementReference=review['statementReference'],sessionGeneration=session['generation'],nonce=body['nonce'],expiresAtMs=int(time.time()*1000)+30000),separators=(',',':'))
                    if attack:
                        bad=json.loads(payload)
                        if attack=='actor':bad['actor']=str(buyer)
                        if attack=='lane':bad['path']='/workspace/ops/finance' if role=='finance' else '/workspace/finance/settlements'
                        if attack=='expiry':bad['expiresAtMs']=int(time.time()*1000)-1
                        if attack=='amount':bad['netMinor']=0
                        if attack=='nonce':bad['nonce']='0'*64
                        payload=json.dumps(bad,separators=(',',':'))
                    sig=signing.sign(payload.encode()).hex() if attack!='signature' else '0'*128
                    return reply({'payload':payload,'signature':sig})
                match=re.fullmatch(r'/api/gramsetu/finance-settlement/(finance|ops)/(list|prepare|confirm)',path)
                if not flag or not match or not current or request.headers.get('x-gramsetu-expected-actor')!=current:return reply({'code':'DENIED'},403)
                lane,op=match.groups()
                if assigned.get(current)!=lane or op not in (('list','prepare') if lane=='finance' else ('list','confirm')):return reply({'code':'DENIED'},403)
                if not isinstance(body,dict) or set(body)!=({'capability'} if op=='list' else {'capability','packetId','confirmed'}):return reply({'code':'DENIED'},403)
                cap=body['capability']
                try:
                    signing.public_key().verify(bytes.fromhex(cap['signature']),cap['payload'].encode());c=json.loads(cap['payload'])
                    if c['actor']!=current or c['role']!=lane or c['sessionGeneration']!=session['generation'] or c['packetId']!=str(packet) or c['orderId']!=str(order) or c['netMinor']!=review['netMinor'] or c['statementReference']!=review['statementReference'] or c['expiresAtMs']<=int(time.time()*1000) or (op!='list' and (body['packetId']!=str(packet) or body['confirmed'] is not True)):raise ValueError('scope')
                except:return reply({'code':'DENIED'},403)
                session['capability']=cap
                try:value=act('gs_test_settle_'+lane,op.upper())
                except Exception as e:errors.append('SQLSTATE '+str(getattr(e,'sqlstate','?')));return reply({'code':'DENIED'},403)
                calls.append((lane,op));
                if op=='confirm' and session.get('rotate_after_confirm'):session['generation']='d'*64
                return reply(value)
            if not path.startswith('/gramsetu/marketplace/'):return route.fulfill(status=404,body='')
            name=path[len('/gramsetu/marketplace/'):] or 'rich-city-index.html'
            target=(SRC/name).resolve()
            if not target.is_relative_to(SRC.resolve()):return route.fulfill(status=404,body='')
            if name=='rich-city-build.js':return route.fulfill(status=200,content_type='application/javascript',body=config_blob(public,flag,ordinary))
            if name in ('rich-city-shell.js','rich-finance-settlement-client.mjs','city-commercial-finance.js'):target=P/name
            if not target.is_file():return route.fulfill(status=404,body='')
            mime='application/javascript' if name.endswith(('.mjs','.js')) else mimetypes.guess_type(name)[0] or 'application/octet-stream'
            route.fulfill(status=200,content_type=mime,body=target.read_bytes())
        ctx.route('**/*',handler);page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
        return ctx,page,session
      def open_page(page,path):
         page.goto(BASE+'#'+path);page.wait_for_timeout(1000)
      def direct(page,path,body,actor):
         return page.evaluate("""async ({path,body,actor})=>{let r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-GramSetu-Expected-Actor':actor},body:JSON.stringify(body)});return r.status;}""",dict(path=path,body=body,actor=str(actor)))
      fctx,fp,fs=context(fin,ordinary=True);open_page(fp,'/workspaces')
      try:fp.get_by_text('आवंटित वित्त विवरण · नियंत्रित लेखा समीक्षा',exact=True).wait_for(timeout=10000)
      except Exception:print('CAP DEBUG',errors,fp.locator('body').inner_text()[-3000:],flush=True);raise
      assert not fp.get_by_text('स्वतंत्र लेखा समीक्षा · नियंत्रित टेस्ट',exact=True).count()
      fp.locator('a[href="#/workspace/finance/settlements"]').first.click()
      panel=fp.locator('[data-rich-finance-settlement]');panel.get_by_role('button',name='लेखा समीक्षा दर्ज करें').wait_for(timeout=15000)
      assert f"{review['netMinor']/100:.2f}" in panel.inner_text() and str(order) in panel.inner_text()
      fp.get_by_text('वर्तमान अधिकृत परीक्षण विवरण जाँचा गया। कोई भुगतान या निकासी विकल्प नहीं।',exact=True).wait_for(timeout=10000)
      assert fp.get_by_text('आवंटित धनवापसी स्थिति जाँचें',exact=True).count()==1
      assert direct(fp,'/api/gramsetu/finance-settlement/ops/confirm',{'packetId':str(packet),'confirmed':True},fin)==403
      panel.locator('input[type=checkbox]').check();panel.get_by_role('button',name='लेखा समीक्षा दर्ज करें').click()
      panel.get_by_text('स्वतंत्र संचालन समीक्षा बाकी',exact=True).wait_for(timeout=15000)
      # Same actor, rotated server generation invalidates prior signed capability.
      old=fs['capability'];fs['generation']='e'*64
      before_calls=len(calls)
      fp.evaluate("location.hash='#/workspaces'")
      fp.wait_for_timeout(1500)
      assert not fp.get_by_text('आवंटित वित्त विवरण · नियंत्रित लेखा समीक्षा',exact=True).count()
      assert direct(fp,'/api/gramsetu/finance-settlement/finance/list',{'capability':old},fin)==403 and len(calls)==before_calls
      fs['valid']=False
      assert direct(fp,'/api/gramsetu/finance-settlement/finance/list',{},fin)==403
      fctx.close()
      stage()
      octx,op,oss=context(ops);open_page(op,'/workspaces')
      try:op.get_by_text('स्वतंत्र लेखा समीक्षा · नियंत्रित टेस्ट',exact=True).wait_for(timeout=10000)
      except Exception:print('OPS CAP DEBUG',errors,op.locator('body').inner_text()[-2000:],flush=True);raise
      assert not op.get_by_text('आवंटित वित्त विवरण · नियंत्रित लेखा समीक्षा',exact=True).count()
      op.locator('a[href="#/workspace/ops/finance"]').first.click()
      opanel=op.locator('[data-rich-finance-settlement]');opanel.get_by_role('button',name='स्वतंत्र लेखा पुष्टि करें').wait_for(timeout=15000)
      assert direct(op,'/api/gramsetu/finance-settlement/ops/confirm',{'packetId':'11111111-1111-4111-8111-111111111111','confirmed':True},ops)==403
      oss['rotate_after_confirm']=True;opanel.locator('input[type=checkbox]').check();opanel.get_by_role('button',name='स्वतंत्र लेखा पुष्टि करें').click()
      opanel.get_by_text('नतीजा अज्ञात',exact=False).wait_for(timeout=15000)
      assert not opanel.get_by_role('button',name='स्वतंत्र लेखा पुष्टि करें').count()
      assert opanel.get_by_role('button',name='लेखा काम फिर देखें').is_disabled()
      assert calls.count(('ops','confirm'))==1
      assert direct(op,'/api/gramsetu/finance-settlement/ops/confirm',{'capability':oss['capability'],'packetId':str(packet),'confirmed':True},ops)==403
      octx.close()
      octx,op,oss=context(ops);open_page(op,'/workspace/ops/finance')
      op.locator('[data-rich-finance-settlement]').get_by_text('दोनों समीक्षा पूरी — लेखा मिलान दर्ज',exact=True).wait_for(timeout=15000)
      assert calls.count(('ops','confirm'))==1
      print('PASS post-dispatch session generation change yields explicit UNKNOWN, no write retry, fresh authorized native readback')

      # Wrong lane cannot make a settlement LIST on the other visible dashboard.
      before_calls=len(calls);open_page(op,'/workspace/finance/settlements')
      assert not op.locator('[data-rich-finance-settlement]').count() and len(calls)==before_calls
      bctx,bp,bs=context(buyer);open_page(bp,'/workspace/finance/settlements')
      assert not bp.get_by_role('button',name='लेखा समीक्षा दर्ज करें').count()
      assert direct(bp,'/api/gramsetu/finance-settlement/finance/list',{},buyer)==403
      dctx,dp,ds=context(fin,False);open_page(dp,'/workspace/finance/settlements')
      assert not dp.locator('[data-rich-finance-settlement]').count()
      assert ('finance','prepare') in calls and ('ops','confirm') in calls
      print('PASS actual original Finance/Ops route DOM clicks and signed candidate calls through intercepted TEST HTTP; outsider, stale session, wrong role/packet and default closed denied')
      for attack in ('actor','lane','expiry','nonce','signature','amount'):
        ac,ap,_=context(fin,attack=attack);before_calls=len(calls)
        open_page(ap,'/workspace/finance/settlements');ap.wait_for_timeout(1000)
        assert not ap.locator('[data-rich-finance-settlement]').count() and len(calls)==before_calls,attack
        ac.close()
      print('PASS independent beneficiary statement read and refund-status link coexist; signed wrong actor/role-path/expired/nonce and invalid signature suppressed before settlement RPC')
      for c in (octx,bctx,dctx):c.close()
      browser.close()
