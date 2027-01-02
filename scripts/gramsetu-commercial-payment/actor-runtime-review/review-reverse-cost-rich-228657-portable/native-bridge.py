# Called only inside the exact disposable historical projection fixture.
from pathlib import Path
import subprocess,json,time
from review_local_errors import DBError
def typed_projection(db,ret,order,seller,ops,finance,other,responsibility,after):
 p=subprocess.Popen(['node',str(Path(__file__).resolve().parent/'native-bridge.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
 def send(x):p.stdin.write(json.dumps(x,default=str)+'\n');p.stdin.flush()
 actors={str(seller):'SELLER',str(ops):'OPERATIONS',str(finance):'FINANCE'}
 deadline=int(time.time()*1000)+60000
 def one(sql,*args):return db.execute(sql,args).fetchone()[0]
 try:
  send(dict(returnId=ret,orderId=order,seller=seller,ops=ops,finance=finance,other=other,responsibility=responsibility,after=after))
  while True:
   raw=p.stdout.readline();assert raw,'typed projection process failed';q=json.loads(raw)
   if q['kind']=='done':break
   try:
    actor=q['actor'];role=q['role']
    if actors.get(actor)!=role:send({'value':None});continue
    db.execute('RESET ROLE');db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(actor,));db.execute("SELECT set_config('request.jwt.claims','',true)")
    if q['kind']=='assignment':
     a=one("""SELECT jsonb_build_object('assignmentId',id,'returnId',return_id,'orderId',order_id,'evidenceSha256',evidence_sha256) FROM gs_reverse_cost_review.read_assignments x WHERE return_id=%s AND order_id=%s AND actor_id=%s AND role=%s AND valid_until>clock_timestamp() AND NOT EXISTS(SELECT 1 FROM gs_reverse_cost_review.read_assignment_revocations v WHERE v.assignment_id=x.id)""",ret,order,actor,role)
     # Exact projection independently validates current role and assignment.
     one('SELECT gs_reverse_cost_review.read_assigned(%s,%s)',ret,role)
     a['expiresAtMs']=deadline;send({'value':a})
    elif q['kind']=='read':
     assert str(q['returnId'])==str(ret) and str(q['orderId'])==str(order)
     assert str(q['assignmentId'])==str(one('SELECT id FROM gs_reverse_cost_review.read_assignments WHERE return_id=%s AND order_id=%s AND actor_id=%s AND role=%s',ret,order,actor,role))
     send({'value':one('SELECT gs_reverse_cost_review.read_assigned(%s,%s)',ret,role)})
    else:raise AssertionError('unapproved read operation')
   except DBError as e:send({'error':e.sqlstate})
  p.stdin.close();assert p.wait(timeout=15)==0
 finally:
  if p.poll() is None:p.terminate();p.wait(timeout=15)
 print('PASS actual typed native reverse cost projection',responsibility,'after refund',after,flush=True,file=__import__('sys').stderr)
