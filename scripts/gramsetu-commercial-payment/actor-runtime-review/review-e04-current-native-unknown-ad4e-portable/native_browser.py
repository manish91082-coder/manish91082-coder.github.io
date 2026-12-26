"""Use actual existing signed 0228 fixture rpc adapter over local test IPC only."""
from pathlib import Path
from uuid import UUID
import subprocess,json
def evaluate(phase,actors,source,context,rpc,lane_map):
    cfg={'phase':phase,'actors':{k:str(v) for k,v in actors.items()},'sourceSha':source,**{k:str(v) for k,v in context.items()}}
    p=subprocess.Popen(['node',str(Path(__file__).with_name('browser.cjs'))],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
    def send(x):p.stdin.write(json.dumps(x,default=str)+'\n');p.stdin.flush()
    send(cfg);result=None;actual_submit=None;counts={}
    try:
        while True:
            line=p.stdout.readline();assert line,'browser/native fixture ended';req=json.loads(line);op=req['op']
            if op=='result':result=req['args'];continue
            if op=='done':break
            assert op=='rpc';a=req['args'];uid=UUID(a['actor']);role=next(k for k,v in actors.items() if v==uid);method=a['method'];args=a['payload']
            assert method in ('read_my_city_commercial_actor_activations','read_my_city_commercial_catalogue_context','list_my_city_commercial_catalogue_work','read_my_city_commercial_catalogue_permissions','submit_city_commercial_catalogue_draft','list_my_city_commercial_stock_dashboard')
            counts[method]=counts.get(method,0)+1
            lane=lane_map['APP'] if method=='read_my_city_commercial_actor_activations' else lane_map[role if role!='OUTSIDER' else 'SELLER']
            kw={}
            if method=='submit_city_commercial_catalogue_draft':
                assert phase=='AUTHOR' and role=='SELLER' and actual_submit is None
                assert args=={**context['submit_expected'],'p_draft':args['p_draft']};UUID(args['p_draft']);actual_submit=dict(args);kw={'policy':UUID(args['p_policy']),'aux':UUID(args['p_location'])}
            try:
                value=rpc(uid,lane,method,args,**kw)
                send({'op':'rpc','status':200,'value':value})
            except Exception as exc:
                if role!='OUTSIDER':raise
                assert getattr(exc,'sqlstate',None) in ('42501','P0002'),type(exc).__name__
                send({'op':'rpc','status':403,'value':None})
        assert p.wait(timeout=15)==0 and result is not None
    finally:
        p.stdin.close();p.stdout.close()
        if p.poll() is None:p.kill();p.wait(timeout=10)
    if phase=='AUTHOR':
        assert counts.get('submit_city_commercial_catalogue_draft')==1 and result.get('lostSubmitAndOwnReadReplyVerified') is True
    safe={k:v for k,v in result.items() if k!='draft'}
    print('PASS actual signed canonical E04 browser '+phase+' '+json.dumps(safe)+'; route counts '+json.dumps(counts))
    return actual_submit,result
