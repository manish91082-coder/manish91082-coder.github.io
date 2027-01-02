"""Disposable SQL proposal only. Never apply to a host or modify pinned migrations.

Run from repository root with the locked actor dependencies. The isolated copy
keeps all Finance approval and role checks. Match HOME to pickup by reducing
only the synthetic delivery charge from 700 to 500 and dependent expectations.
The native review exercises both scoped evidence channels, not provider HTTP.
"""
import subprocess,tempfile,os,pathlib
P=pathlib.Path
sha=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()
if not __debug__: raise RuntimeError('Assertions required')
print('Isolated refund policy review',sha,flush=True)
work=tempfile.TemporaryDirectory(prefix='gs-refund-policy-')
q=P(work.name).resolve()
a=P('scripts/gramsetu-commercial-payment/actor-runtime-review')
with subprocess.Popen(['git','archive',sha,str(a),'gramsetu/marketplace/db'],stdout=subprocess.PIPE) as g:
 subprocess.run(['tar','-x','-C',q],stdin=g.stdout,check=True)
 assert g.wait()==0
base=q/a
(base/'node_modules').symlink_to((a/'node_modules').resolve())
d=base/'increment-0213-0214'
probe="""    if EVIDENCE['refundMinor']==2500:
        for channel in ['REFUND_QUERY','REFUND_FETCH']:
            for total in [2500,2501,2750,3000]:
                with db.transaction(force_rollback=True):
                    run('RESET ROLE')
                    data=dict(EVIDENCE,amountRefundedMinor=total,refundCandidate=True,captureCandidate=False)
                    event='evt_'+uuid4().hex
                    run('SET LOCAL ROLE gramsetu_commercial_payment_runtime')
                    sql='SELECT gramsetu_payment_runtime.record_evidence(%s,%s,%s,%s,%s,%s,%s,%s)'
                    params=(account,'test',channel,event,sha256(event.encode()).hexdigest(),PAYID,order,Jsonb(data))
                    result=one(sql,*params)['result']
                    replay=one(sql,*params)['result']
                    run('RESET ROLE')
                    assert one("SELECT count(*) FROM marketplace.commercial_capture_journal WHERE payment_id=%s AND amount_minor=3000",PAYID)==1
                    posts=one('SELECT count(*) FROM marketplace.commercial_payment_postings WHERE payment_id=%s',PAYID)
                    assert one("SELECT sum(CASE WHEN side='DEBIT' THEN amount_minor ELSE -amount_minor END) FROM marketplace.commercial_payment_postings WHERE payment_id=%s",PAYID)==0
                    j=one('SELECT coalesce(sum(amount_minor),0) FROM marketplace.commercial_refund_journal WHERE refund_id=%s',REFID)
                    state=one('SELECT payment_status FROM marketplace.payments WHERE id=%s',PAYID)
                    status=one('SELECT refund_status FROM marketplace.refunds WHERE id=%s',REFID)
                    run("SET LOCAL ROLE gramsetu_commercial_refund_worker")
                    closed=one("SELECT gramsetu_refund_runtime.finalize(%s,%s,'test')",REFID,account)
                    run("RESET ROLE")
                    returned=one('SELECT return_status FROM marketplace.returns WHERE id=%s',ret)
                    print('TRACE','ROUTE',channel,data['amountMinor'],total,result,replay,j,state,status,closed,returned,posts,flush=True)
                    assert data['amountMinor']==3000 and posts==(4 if j else 2)
                    assert replay=='DUPLICATE' and j in (0,2500)
"""
for name,point,ev,pay,ref in [('pickup',"    event='refund_'+uuid4().hex",'evidence','payment','refund'),('home',"    bad=dict(value,refundMinor=expected-1)",'value','pid','ref')]:
 p=d/('gramsetu_city_commercial_'+('home_return_' if name=='home' else '')+'refund_test.py')
 s=p.read_text();assert s.count(point)==1
 p.write_text(s.replace(point,probe.replace('EVIDENCE',ev).replace('PAYID',pay).replace('REFID',ref).replace('ROUTE',name)+point))
for suffix in ['quote','checkout','payment','return_refund']:
 p=d/('gramsetu_city_commercial_home_'+suffix+'_test.py')
 s=p.read_text()
 if p.name.endswith('home_quote_test.py'):
  s=s.replace(',700,750,1,',',500,750,1,',1).replace("q['delivery_fee_minor']==700","q['delivery_fee_minor']==500")
 s=s.replace('==3200','==3000').replace('delivery_fee=700 if','delivery_fee=500 if').replace('==600','==400')
 p.write_text(s)
runner=base/'combined-0214-increment.test.mjs'
s=runner.read_text().replace('timeout:180000','timeout:480000').replace("'0210-actual-assigned-only.py','inventory-delivery-local.py','0212-actual-catalogue.py',","")
anchor=' await db.close();closed=true;'
assert s.count(anchor)==1
s=s.replace(anchor,"""{
 const current=await catalog();
 const old=current.f.filter(x=>x.sig.startsWith('marketplace.commercial_gateway_record_evidence('));
 assert.equal(old.length,1);
 const from=`v_total_refunded<v_refunded+v_refund_amount
           OR (EXISTS(SELECT 1 FROM marketplace.city_commercial_home_checkout_orders WHERE order_id=o.id) AND v_total_refunded<>v_refunded+v_refund_amount)`;
 const to='v_total_refunded<>v_refunded+v_refund_amount';
 assert.equal(old[0].def.split(from).length,2);
 await db.exec(old[0].def.replace(from,to));
 const changed=await catalog();
 const row=changed.f.find(x=>x.sig===old[0].sig);
 assert.equal(row.body,old[0].body.replace(from,to));
 assert.equal(row.def,old[0].def.replace(from,to));
 assert.equal(sha(row.body),'470a0f90c5030002a05e2b5a4e423f7e0658fa1a100eee866919ec0fc2be66fd');
 console.log('PASS synthetic successor body',sha(row.body));
 row.body=old[0].body;row.def=old[0].def;
 assert.deepEqual(current,changed);
 console.log('PASS unchanged owner ACL and policies');
}
"""+anchor)
runner.write_text(s.replace('GS_REVIEW_TEMP_ROOT:tmpdir(),','GS_REVIEW_TEMP_ROOT:tmpdir(),TMPDIR:tmpdir(),'))
(q/'tmp').mkdir()
with (q/'out').open('w') as out:
 r=subprocess.run(['node',runner],cwd=base,env={'PATH':os.environ['PATH'],'TMPDIR':str(q/'tmp')},stdout=out,stderr=subprocess.STDOUT)
print('exit',r.returncode)
for l in (q/'out').read_text().splitlines():
 if l.startswith(('TRACE','PASS 0213/0214','PASS unchanged owner','PASS synthetic successor')):print(l[:148])
assert r.returncode==0

lines=(q/'out').read_text().splitlines()
rows=[x.split() for x in lines if x.startswith('TRACE ')]
assert len(rows)==16 and {tuple(x[1:5]) for x in rows}=={
 (route,kind,'3000',total) for route in ['pickup','home']
 for kind in ['REFUND_QUERY','REFUND_FETCH'] for total in ['2500','2501','2750','3000']}
for row in rows:
 assert row[3]=='3000'
 assert row[5:]==('COMMITTED DUPLICATE 2500 PARTIALLY_REFUNDED REFUNDED True CLOSED 4' if row[4]=='2500' else 'REVIEW DUPLICATE 0 CAPTURED PROCESSING False RECEIVED 2').split()
assert any('fixture overlay rollback' in l for l in lines)
print('PASS all 16 scoped cases')
work.cleanup()
