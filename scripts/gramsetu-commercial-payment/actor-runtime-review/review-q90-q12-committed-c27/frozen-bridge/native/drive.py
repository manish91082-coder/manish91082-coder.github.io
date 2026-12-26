import subprocess,os,json,hashlib,pathlib,sys
p=pathlib.Path(__file__).parent
env={**os.environ,'GS_LOCAL_ARCHIVE_SHA256':'be6ed17bbcf0639eee76f3484a4e42bce04c55d4d6a1c4155d97156b78127085'}
proc=subprocess.Popen([sys.executable,'-u',str(p/'current-native-hook.py')],env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
try:
 r=json.loads(proc.stdout.readline());assert r.get('ready') is True;stage=r['stage'];rotated=set();complete=False
 while stage:
  if stage.get('rotateSession'):rotated.add(stage['actor'])
  sid=hashlib.sha256((('new-local-session-' if stage['actor'] in rotated else 'local-session-')+stage['actor']).encode()).hexdigest()
  req={k:stage[k] for k in ('actor','name','lane','args')};req['sessionSha']=sid
  proc.stdin.write(json.dumps(req)+'\n');proc.stdin.flush();line=proc.stdout.readline();assert line,'unexpected native fixture exit';r=json.loads(line)
  if r=={'targetedCommitted':True}:complete=True;break
  assert 'error' not in r,'native stage denied';stage=r['stage']
 assert complete,'targeted committed branch not proven'
 proc.stdin.close();assert proc.wait()==0
 print('PASS targeted committed browser fixture; disposable DB cleanup owned by verifier (no original 100 rollback claim)')
finally:
 if proc.poll() is None:proc.kill()
