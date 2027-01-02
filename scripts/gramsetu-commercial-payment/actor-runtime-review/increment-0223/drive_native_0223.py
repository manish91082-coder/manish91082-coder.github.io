# Native-only review of exact staged service. No browser/auth provider or HTTP.
from pathlib import Path
import sys, subprocess, json, hashlib
svc=Path(__file__).with_name('native_service.py')
p=subprocess.Popen([sys.executable,'-u',str(svc)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
def send(v):
 p.stdin.write(json.dumps(v,ensure_ascii=False)+'\n');p.stdin.flush()
def read():
 line=p.stdout.readline()
 assert line, 'local native service stopped'
 return json.loads(line)
try:
 r=read();assert r.get('ready') is True and isinstance(r['actors'],list)
 s=r['stage'];count=0
 while s:
  assert set(s)=={'actor','name','lane','args'}
  # Local synthetic identity and session only. Exact service-generated route args,
  # no raw actor/secret logging. All actual HMAC and native SQL run in service.
  send({**s,'sessionSha':hashlib.sha256(('0223 native-only session '+s['actor']).encode()).hexdigest()})
  r=read();assert 'error' not in r,r.get('error');count+=1;assert r['count']==count
  print('PASS native-only 0223 stage',count,s['lane'],s['name'],flush=True)
  s=r['stage']
 assert count==85
 send({'close':True});end=read();assert end=={'closed':True,'count':85,'rolledBack':True}
 p.stdin.close();assert p.wait()==0
 print('PASS 85 exact 0223 connected native-only staged actions, canonical aggregate rollback, no browser/provider/host evidence asserted')
finally:
 if p.poll() is None:
  p.stdin.close();p.wait(timeout=15)
