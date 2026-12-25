import os,sys,json,hashlib,pathlib,subprocess
here=pathlib.Path(__file__).parent
proc=subprocess.Popen([sys.executable,'-u',str(here/'native-service-browser.py')],env=os.environ,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
r=json.loads(proc.stdout.readline());assert r['ready'];stage=r['stage'];count=0;rotated=set()
while stage:
 if stage.get('rotateSession'):rotated.add(stage['actor'])
 sid=hashlib.sha256((('new-local-session-' if stage['actor'] in rotated else 'local-session-')+stage['actor']).encode()).hexdigest()
 req={k:stage[k] for k in ('actor','name','lane','args')};req['sessionSha']=sid
 proc.stdin.write(json.dumps(req)+'\n');proc.stdin.flush();r=json.loads(proc.stdout.readline());assert 'error' not in r,r
 count=r['count'];stage=r['stage'];print('PASS original native stage',count,file=sys.stderr,flush=True)
proc.stdin.write('{"close":true}\n');proc.stdin.flush();r=json.loads(proc.stdout.readline());assert r['rolledBack'] and count==100;proc.stdin.close();assert proc.wait()==0
print('PASS original exact native fixture all 100 stages and outer rollback')
