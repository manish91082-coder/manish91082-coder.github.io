"""Offline evidence-shape preflight only; no network or credentials."""
import sys,json,re,csv,hashlib
from pathlib import Path
H=re.compile(r'[0-9a-f]{64}')
SH=re.compile(r'[0-9a-f]{40}')
CASES={f'E{x:02}' for x in range(1,16)}
def need(ok,message):
    if not ok: raise ValueError(message)
def check(r):
    need(r.get('mode')=='SYNTHETIC_QA','not synthetic QA')
    need(r.get('production_ready') is False,'production not proven')
    need(r.get('actual_money_moved') is False and r.get('real_records_mutated') is False,'real mutation prohibited')
    b=r['build'];need(SH.fullmatch(b['source_sha']) is not None,'bad source SHA')
    for k in ['package_sha256','migration_manifest_sha256','fixture_sha256','actor_scope_sha256']:
        need(H.fullmatch(b[k]) is not None,'bad build '+k)
    need(bool(b['deployment_id']),'deployment missing')
    need(bool(b['origin'].startswith('https://') or b['origin'].startswith('http://127.0.0.1:')),'origin missing')
    root=Path(__file__).resolve().parent
    required={}
    for layer,file,key in [('decisions','DECISION-117.csv','decision_id'),('dashboards','DASHBOARD-47.csv','original_tab')]:
        p=root/file
        need(r['coverage_source_sha256'][layer]==hashlib.sha256(p.read_bytes()).hexdigest(),layer+' requirements digest mismatch')
        with p.open(encoding='utf-8-sig',newline='') as f:
            required[layer]={x[key] for x in csv.DictReader(f)}
    incomplete=[]
    for layer,ids in required.items():
        found=[str(x['id']) for x in r[layer]]
        need(len(found)==len(set(found)) and set(found)==ids,layer+' coverage mismatch')
        for x in r[layer]:
            need(x['state'] in ('PASS','PENDING','FAIL'),'invalid trace state')
            if x['state']=='PASS':
                need(bool(x['cases']) and set(x['cases'])<=CASES,'trace references unknown case')
                need(H.fullmatch(x['artifact_sha256']) is not None,'trace artifact missing')
            else:
                need(bool(x['blocker']),'trace blocker missing')
                incomplete.append(layer+':'+x['id'])
    cs=r['cases'];names=[c['id'] for c in cs]
    need(len(names)==len(set(names)) and set(names)==CASES,'case coverage mismatch')
    for c in cs:
        need(c['state'] in ('PASS','PENDING','FAIL'),'invalid state')
        if c['state']=='PASS':
            need(c['source_sha']==b['source_sha'] and c['package_sha256']==b['package_sha256'],'cross build result')
            for field in ('ui_sha256','intent_sha256','db_before_sha256','db_after_sha256','acl_sha256'):
                need(H.fullmatch(c[field]) is not None,c['id']+' missing evidence '+field)
            need(c['response_state'] in ('CONFIRMED','INDEPENDENT_READBACK_RECOVERED'),'missing response evidence')
            if c['response_state']=='INDEPENDENT_READBACK_RECOVERED':
                need(H.fullmatch(c['readback_sha256']) is not None,'readback digest absent')
                need(c['blind_retry'] is False,'blind retry')
        else: need(bool(c['blocker']),'pending/fail reason missing')
    passed={c['id'] for c in cs if c['state']=='PASS'}
    for layer in required:
        for x in r[layer]:
            if x['state']=='PASS': need(set(x['cases'])<=passed,'trace PASS references incomplete case')
    return incomplete+[c['id'] for c in cs if c['state']!='PASS']
if __name__=='__main__':
    try:
        report=json.loads(Path(sys.argv[1]).read_text());pending=check(report)
        print('SHAPE VALID; independent verification still required; pending:',','.join(pending) or 'none')
        sys.exit(2 if pending else 0)
    except (ValueError,KeyError,TypeError,IndexError) as e:
        print('REJECTED',str(e));sys.exit(1)
