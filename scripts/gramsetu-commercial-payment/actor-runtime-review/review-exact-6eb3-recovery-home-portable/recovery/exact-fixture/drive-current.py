import subprocess,os,json,hashlib,pathlib,sys
p=pathlib.Path(__file__).parent
env={**os.environ,'GS_LOCAL_ARCHIVE_SHA256':'9a1c7e816183effc46d3e89799bc287f1c0e46365551389aa4019227196cb429'}
proc=subprocess.Popen([sys.executable,'-u',str(p/'native-current-hook.py')],env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
try:
 r=json.loads(proc.stdout.readline());assert r['ready'];stage=r['stage'];count=0;rotated=set()
 while stage:
  if stage.get('rotateSession'):rotated.add(stage['actor'])
  sid=hashlib.sha256((('new-local-session-' if stage['actor'] in rotated else 'local-session-')+stage['actor']).encode()).hexdigest()
  req={k:stage[k] for k in ('actor','name','lane','args')};req['sessionSha']=sid
  proc.stdin.write(json.dumps(req)+'\n');proc.stdin.flush();r=json.loads(proc.stdout.readline());assert 'error' not in r
  count=r['count'];stage=r['stage']
 proc.stdin.write('{"close":true}\n');proc.stdin.flush();r=json.loads(proc.stdout.readline());assert r['rolledBack'] and count==100
 proc.stdin.close();assert proc.wait()==0
 print('PASS same exact 0231 staged fixture 100; V58 exact current rich native UNKNOWN probe; complete rollback.')
finally:
 if proc.poll() is None:proc.kill()
