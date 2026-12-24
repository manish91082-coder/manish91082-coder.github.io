import os,sys,json,subprocess
from uuid import UUID
from decimal import Decimal
from contextlib import contextmanager
from pathlib import Path
from review_local_errors import DBError,Jsonb
class Result:
 def __init__(self,data):
  cols=[f['dataTypeID'] for f in data["fields"]]
  def cast(v,t):
   if v is None: return v
   if t==2950:return UUID(v)
   if t==1700:return Decimal(str(v))
   if t in (20,21,23):return int(v)
   return v
  self.rows=[tuple(cast(v,t) for v,t in zip(row,cols)) for row in data["rows"]]
 def fetchone(self):return self.rows[0] if self.rows else None
class DB:
 def __init__(self):
  self.p=subprocess.Popen(["node",str(Path(__file__).with_name('0210-local-db-adapter.mjs'))],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
  assert json.loads(self.p.stdout.readline())=={"ready":True}
  self.depth=0
 def execute(self,sql,args=()):
  for i in range(len(args)):sql=sql.replace("%s",f"${i+1}",1)
  self.p.stdin.write(json.dumps({"sql":sql,"params":[json.dumps(a.obj) if isinstance(a,Jsonb) else a for a in args]},default=str)+"\n");self.p.stdin.flush()
  data=json.loads(self.p.stdout.readline())
  if 'code' in data:raise DBError(data['code'],data['message'])
  return Result(data)
 @contextmanager
 def transaction(self,force_rollback=False):
  self.depth+=1; level=self.depth
  save=f"pglite_harness_{level}"
  self.execute("BEGIN" if level==1 else "SAVEPOINT "+save)
  try:
   yield
  except Exception:
   self.execute("ROLLBACK" if level==1 else "ROLLBACK TO SAVEPOINT "+save)
   if level>1:self.execute("RELEASE SAVEPOINT "+save)
   raise
  else:
   if force_rollback:self.execute("ROLLBACK" if level==1 else "ROLLBACK TO SAVEPOINT "+save)
   if level==1 and not force_rollback:self.execute("COMMIT")
   if level>1:self.execute("RELEASE SAVEPOINT "+save)
  finally:self.depth-=1
 def close(self):self.p.stdin.close();self.p.wait()
