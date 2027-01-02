"""Strict historical V4 barrier and downstream unchanged; sanitized lifecycle evidence only."""
import hashlib,json,re,time
from pathlib import Path
P=Path(__file__).with_name('browser-paid-driver-startup-review-v4.py')
raw=P.read_bytes();assert hashlib.sha256(raw).hexdigest()=='d9682d904604b5aa45336e8c4217f632d09d4eeedd65bf0261718cd7a2441eb3'
exec(compile(raw,str(P),'exec'),globals())
strict_wait_anonymous_startup=wait_anonymous_startup

def wait_anonymous_startup(page,origin,url,**kwargs):
    t=time.monotonic();events=[];ids={};main_nav=[0]
    match=lambda q:q.url==origin+'/api/gramsetu/auth/session' and q.method=='POST'
    def num(q):
        if q not in ids:ids[q]=len(ids)+1
        return ids[q]
    def log(kind,q,extra=None):
        if match(q):
            e={'event':kind,'request':num(q),'ms':round((time.monotonic()-t)*1000)}
            if extra is not None:e.update(extra)
            events.append(e)
    def fail(q):
        f=q.failure or ''
        # Never emit URL, payload, cookie, actor, raw headers, or arbitrary text.
        code=f if re.fullmatch(r'net::ERR_[A-Z0-9_]{1,80}',f) else 'UNKNOWN_FAILURE'
        log('requestfailed',q,{'failure':code})
    def nav(f):
        if f==page.main_frame:main_nav[0]+=1;events.append({'event':'main-navigation','ms':round((time.monotonic()-t)*1000),'same_navigation_target':f.url==url})
    def gone():events.append({'event':'page-closed','ms':round((time.monotonic()-t)*1000)})
    listeners=(('request',lambda q:log('request',q)),('response',lambda r:log('response',r.request,{'status':r.status})),('requestfinished',lambda q:log('requestfinished',q)),('requestfailed',fail),('framenavigated',nav),('close',gone))
    for event,handler in listeners:page.on(event,handler)
    result='FAIL'
    try:
        resultValue=strict_wait_anonymous_startup(page,origin,url,**kwargs);result='PASS';return resultValue
    finally:
        print('CURRENT_BROWSER_STARTUP_CAUSAL '+json.dumps({'result':result,'main_navigations':main_nav[0],'events':events},separators=(',',':')),flush=True)
        for event,handler in listeners:page.remove_listener(event,handler)
