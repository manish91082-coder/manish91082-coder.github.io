import os,sys,hashlib,pathlib,contextlib,uuid
P=pathlib.Path(__file__).resolve().parent;S=P.parent/'increment-0231/native_service.py'
b=S.read_bytes();assert hashlib.sha256(b).hexdigest()=='dcb4200a9196ce1684522415f9ab508e4b0973d326ae70584d915f43e4cc24d4'
sys.path.insert(0,str(S.parent.parent))
ns={'__file__':str(P/'cost-test.py')};exec(compile((P/'cost-test.py').read_text(),str(P/'cost-test.py'),'exec'),ns)
class Adapt:
 def __init__(self,db):self.db=db
 def execute(self,*a):return self.db.execute(*a)
 @contextlib.contextmanager
 def transaction(self,force_rollback=False):
  q='savepoint_'+uuid.uuid4().hex;self.db.execute('SAVEPOINT '+q)
  try:
   yield
  except BaseException:
   self.db.execute('ROLLBACK TO SAVEPOINT '+q);raise
  finally:
   if force_rollback:self.db.execute('ROLLBACK TO SAVEPOINT '+q)
   self.db.execute('RELEASE SAVEPOINT '+q)
def run_cost(db,ret,order,staff2,ops,case):
 a=Adapt(db)
 with a.transaction(force_rollback=True):ns['test_cost'](a,ret,order,staff2,ops,case,os.environ.get('GS_RETURN_REASON')=='CHANGE_OF_MIND')
s=b.decode();anchor="  # Independent Finance role and private refund provider worker, explicitly no browser grant."
assert s.count(anchor)==1;s=s.replace(anchor,"  admin();run_cost(db,ret,order,staff2,ops,case);admin()\n"+anchor)
if os.environ.get('GS_RETURN_REASON')=='CHANGE_OF_MIND':
 assert s.count("p_reason_code='WRONG_ITEM'")==1 and s.count("p_condition='WRONG_ITEM'")==1
 s=s.replace("p_reason_code='WRONG_ITEM'","p_reason_code='CHANGE_OF_MIND'").replace("p_condition='WRONG_ITEM'","p_condition='INTACT'")
s=s.replace("7b8e179e8fdbce47b08e1633dc6b1db4e3424154","fb52d76fb79eba6496941f4769e8f3e21df8e4dc")
anchor=" emit({'closed':True,'count':count,'rolledBack':True})";assert s.count(anchor)==1;s=s.replace(anchor," assert val('SELECT count(*) FROM gs_reverse_cost_review.reviews')==0 and val('SELECT count(*) FROM gs_reverse_cost_review.liabilities')==0\n"+anchor)
g={'__file__':str(S),'__name__':'__main__','run_cost':run_cost}
exec(compile(s,str(S),'exec'),g,g)
