"""Derive narrowly corrected historical local fixture files; original bytes stay frozen."""
import hashlib, pathlib, argparse, json
H=pathlib.Path(__file__).resolve().parent
CORE='review-rich-dispatcher-native-core/browser-core-host.mjs'
SUPPORT='review-rich-dispatcher-current-08f/browser-support-driver.py'
PINS={CORE:'46518966e02e8e6eee9db3587335516d0af8a37bad8fdc9cf536f4f93d384565',SUPPORT:'8667e97b98776b8fc03428381b91b02f4beb46fff82538d89cd3d2512279778d'}
EXTRA_PINS={'review-rich-dispatcher-dom-904/browser-support-host.mjs': '3b92901636d5f17a84c85b8ec5bafd58fc7b42d84f8f160e7e0ced098ff1550c', 'review-rich-dispatcher-enrollment-904/browser-support-host.mjs': '206f2826014bc823cc134fe9271548d881e6a59815de9b4e058b0e2ba88e0742', 'review-rich-dispatcher-current-08f/browser-support-host.mjs': '2e6bbd1c69ff4553489283b9b82556c635fdf3700262281777e56546e60d0625'}
PINS.update(EXTRA_PINS)
def h(b):return hashlib.sha256(b).hexdigest()
def replace(s,old,new):
    assert s.count(old)==1,'exact historical fixture replacement'
    return s.replace(old,new)
def outputs(root):
    source={}
    for name,sha in PINS.items():
        b=(root/name).read_bytes();assert h(b)==sha,name;source[name]=b.decode()
    core=source[CORE]
    start="proxy.on('connect',(req,client,head)=>{"
    old=next(line for line in core.splitlines() if line.startswith(start))
    new="""proxy.on('connect',(req,client,head)=>{
 let target=null;const close=()=>{if(target&&!target.destroyed)target.destroy();if(!client.destroyed)client.destroy()};
 // Browser background CONNECTs to other authorities remain denied. A peer reset
 // may occur even on that denial path and may close only this local tunnel.
 client.on('error',close);client.on('close',()=>{if(target&&!target.destroyed)target.destroy()});
 client.setTimeout(30000,close);
 if(req.url!=='gs-current-review.invalid:443'){client.end('HTTP/1.1 403 Forbidden\\r\\n\\r\\n');return}
 target=tcpConnect(server.address().port,'127.0.0.1');target.on('error',close);target.on('close',()=>{if(!client.destroyed)client.destroy()});target.setTimeout(30000,close);
 target.on('connect',()=>{if(client.destroyed){target.destroy();return}client.write('HTTP/1.1 200 Connection Established\\r\\n\\r\\n');if(head.length)target.write(head);client.pipe(target);target.pipe(client)})
});
proxy.on('clientError',(_error,socket)=>socket.destroy());
server.on('tlsClientError',(_error,socket)=>socket.destroy());"""
    core=replace(core,old,new)
    supp=source[SUPPORT]
    supp=replace(supp,"if(r.status!==200)throw Error('signin '+r.status);const s=await fetch('/api/gramsetu/auth/session',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:'{}'});return await s.json()","if(r.status!==200)throw Error('signin_status_'+r.status);const s=await fetch('/api/gramsetu/auth/session',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:'{}'});if(s.status!==200)throw Error('session_status_'+s.status);return await s.json()")
    supp=replace(supp,"  assert set(session)=={'userId','expiresAtMs'} and session['userId']==expected","  assert isinstance(session,dict) and set(session)=={'userId','expiresAtMs'},'signin_session_exact_shape'\n  assert session['userId']==expected,'signin_session_expected_actor'")
    supp=replace(supp,"assert receipt['orderId']==order and receipt['captureMinor']==3000 and receipt['testOnly'] is True and receipt['taxInvoice'] is False","assert receipt['orderId']==order and receipt['captureMinor']==3000 and receipt['testOnly'] is True and receipt['taxInvoice'] is False,'historical_owner_receipt_exact_fields'")
    supp=replace(supp,"  octx,opage,oe,of=open_page(browser,390);signin(opage,'other@example.invalid',other);assert rpc(opage,other,'list_my_city_commercial_orders',{'p_limit':20})==[]","  octx,opage,oe,of=open_page(browser,390)\n  opage.locator('[data-rich-city-availability]').wait_for(timeout=15000)\n  print('HISTORICAL_OUTSIDER_GUEST_MOUNT_READY',flush=True)\n  signin(opage,'other@example.invalid',other)\n  print('HISTORICAL_OUTSIDER_SESSION_EXACT',flush=True)\n  assert rpc(opage,other,'list_my_city_commercial_orders',{'p_limit':20})==[],'historical_outsider_orders_empty'")
    compile(supp,'historical-support-driver-ci','exec')
    out={'review-rich-dispatcher-native-core/browser-core-host-ci.mjs':core.encode(),'review-rich-dispatcher-current-08f/browser-support-driver-ci.py':supp.encode()}
    for name in EXTRA_PINS:
        original=source[name];lines=[line for line in original.splitlines() if line.startswith(start)];assert len(lines)==1
        line=lines[0];assert "req.url!=='gs-current-review.invalid:443'" in line and "tcpConnect(server.address().port,'127.0.0.1')" in line
        out[name.removesuffix('.mjs')+'-ci.mjs']=replace(original,line,new).encode()
    return out
def main():
    p=argparse.ArgumentParser();p.add_argument('--actor-root',type=pathlib.Path,required=True);p.add_argument('--write',action='store_true');a=p.parse_args();root=a.actor_root.resolve();out=outputs(root)
    expected={k:v for v,k in (line.split() for line in (H/'OUTPUT-PINS.sha256').read_text().splitlines())};assert set(out)==set(expected)
    for n,b in out.items():
        assert h(b)==expected[n],n
        if a.write:
            target=root/n;assert not target.exists(),n;target.write_bytes(b)
        print(h(b),n)
if __name__=='__main__':main()
