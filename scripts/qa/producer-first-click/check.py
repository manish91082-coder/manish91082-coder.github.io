"""Actual exact composed synthetic fixture checks, offline only. No native driver run."""
import sys, pathlib, subprocess, runpy, ast, difflib, json
from diagnostic import *
HERE=pathlib.Path(__file__).parent
REPO=HERE.parents[2]
pins={
 'gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py':'a1c56ee97bad952f793206e9cd36a2cc4a70f6c16027c9f350a7a0e697e907f3',
 'scripts/qa/producer-request-correlation/runner.py':'b3072f2ce7240b57f37046e9cdc90a7408bcc8134f0a0c81c839614f38d6711a',
 'scripts/qa/producer-request-correlation/observer.mjs':'6f44beb75a6a30b77069b5d90b0ae47f4e4d29c5b15c4fd086db65959093c381',
 'scripts/qa/producer-request-correlation/first-width-reload-check.py':'21c75b99044fd259344decfd5c6c91075b6512c071d7ca6a0231055c083eb980',
 'scripts/qa/producer-orders-second-width-diagnostics-successor/stage5.py':'6c433a5b8b9a20e88d2cb3d9dd6007e7b6b9e815604c8cb36bfe8c2322ddd5d8'}
for path,sha in pins.items():need(sha256((REPO/path).read_bytes()).hexdigest()==sha)
qa=REPO/'scripts/qa/producer-request-correlation';sys.path.insert(0,str(qa))
# Re-extract exact base from pinned source through existing predecessor/source checks.
ns0=runpy.run_path(str(qa/'check.py'));old=ns0['actual'];base=ns0['src'];original=ns0['prior']['prior']['prior']['original'];need(digest(old)==BROWSER_SHA)
candidate=compose(base);need(inverse(candidate)==base)
ns=dict(ns0['ns']);f=[n for n in ast.parse(candidate).body if isinstance(n,ast.FunctionDef) and n.name in ('instrument_reload_readback','summarize')];need(len(f)==2);exec(compile(ast.Module(f,[]),'<source-only>','exec'),ns)
actual=ns['instrument_reload_readback'](original)
back=actual
for a,b in reversed(PAIRS):need(back.count(b)==1);back=back.replace(b,a,1)
need(back==old)
subprocess.run(['node','--check'],input=actual,text=True,check=True)
# Existing exact observer controls and unchanged first-width reload variant re-run on the modified candidate.
test=(qa/'gate-diagnostic-test.cjs').read_text()
subprocess.run(['node','--disable-proto=throw','-e',test],input=actual,text=True,check=True)
factory='secondWidthDiagnostic="reload"; return verify;'
need(test.count(factory)==1)
reload_test=test.replace(factory,'return trigger=>verify(trigger,true);')
subprocess.run(['node','--disable-proto=throw','-e',reload_test],input=actual,text=True,check=True)
# First-click exact portion only. Original synthetic fixture cases run against unchanged observer and actual first-click callback.
click_test=test.replace(factory,'return trigger=>verify(trigger,false,true);')
anchor=" const markers=logs.filter(s=>s.startsWith(prefix));"
need(click_test.count(anchor)==1)
click_test=click_test.replace(anchor,anchor+"\n assert.equal(logs.filter(s=>s==='JOINED_DIAG_STAGE "+LABEL+"').length,reload?1:0);",1)
subprocess.run(['node','--disable-proto=throw','-e',click_test],input=actual,text=True,check=True)
held_builder=runpy.run_path(str(HERE/'held-diagnostic.py'))
need(sha256((HERE/'held-diagnostic.py').read_bytes()).hexdigest()=='7c69bbae4c066989aee7efb8011196edd1d004f4113b0a3850ed453ac884c44b')
held_program=held_builder['compose'](base);need(digest(held_program)=='b4f712b92958f81481293e381956f021aa131b703ddd2e6ddcd134773a3d6244')
held_ns=dict(ns0['ns']);held_f=[n for n in ast.parse(held_program).body if isinstance(n,ast.FunctionDef) and n.name=='instrument_reload_readback'];need(len(held_f)==1);exec(compile(ast.Module(held_f,[]),'<held-source-only>','exec'),held_ns)
held=held_ns['instrument_reload_readback'](original);need(digest(held)=='18edabb7693146fa36a2b2b2ed3f64c1f5ddd5592a4eb972a8b3af37b50d6d34')
subprocess.run(['node','--disable-proto=throw',str(HERE/'sink-controls.cjs')],input=json.dumps([old,held,actual]),text=True,check=True)
# Exact actual caller actions; no actual browser/route or actor.
call_lines=[line.strip() for line in actual.splitlines() if 'await verify(()=>link.click()' in line or 'await verify(()=>page.reload(),' in line or "if(width===1440)secondWidthDiagnostic=" in line];need(sum('await verify' in x for x in call_lines)==2)
js="""const assert=require('node:assert/strict');(async()=>{for(const width of [390,1440]){let secondWidthDiagnostic=null;const seen=[],link={click:()=> 'click'},page={reload:()=> 'reload'};const verify=async(action, firstReload=false,firstClick=false)=>seen.push([await action(),firstReload,firstClick,secondWidthDiagnostic]);"""+'\n'.join(call_lines)+"""\nassert.deepEqual(seen,width===390?[['click',false,true,null],['reload',true,false,null]]:[['click',false,false,'click'],['reload',false,false,'reload']]);}console.log('PASS exact actual 390/1440 caller phase flags; click diagnostics enabled only at 390');})().catch(()=>process.exitCode=1);"""
subprocess.run(['node','--disable-proto=throw','-e',js],check=True)
summary=ns['summarize'](['JOINED_DIAG_STAGE '+LABEL]*4+['JOINED_DIAG_STAGE FIXED_UNKNOWN_SENTINEL','RAW_SENTINEL']);need(LABEL+':2' in summary[0] and all('SENTINEL' not in v for v in summary))
for s in (base+'\n',base.replace(ANCHOR,'DRIFT',1)):
 try:compose(s)
 except ValueError:pass
 else:raise ValueError('DRIFT_ACCEPTED')
need(digest(candidate)=='5f5280a72ced9e2dc9f34594412871df24a81eeaf606a5882f602fc945fc60f6')
need(digest(actual)=='89e1f9555e1f661406627382c51e0e1b69bba5cfd24c8208b3e6fa0c49d5e995')
compile(candidate,'<signed-fixture>','exec')
print('PASS composed source and browser pins, inverse and fabricated controls')

# Run the existing fabricated request matrix against the exact first-reload refinement.
refine = runpy.run_path(str(HERE/'run.py'))['refine_listing']
program = refine(candidate)
functions = [n for n in ast.parse(program).body if isinstance(n, ast.FunctionDef) and n.name in ('instrument_reload_readback','summarize')]
exec(compile(ast.Module(functions,[]), '<listing-stage>', 'exec'), ns)
updated = ns['instrument_reload_readback'](original)
old_start = "if(outcome&&'error' in outcome)"
end = "return captured;"
start = updated.index(old_start)
need(updated[:start] + actual[actual.index(old_start):actual.index(end,actual.index(old_start))] + updated[updated.index(end,start):] == actual)
anchor = 'assert.ok(markers.includes(marker));'
need(reload_test.count(anchor)==1)
test_source = reload_test.replace(anchor, """
 if (!permission && ['body','decode'].includes(mode)) {
   const stage = mode==='body' ? 'BODY_READ' : 'JSON_DECODE';
   assert.deepEqual(markers,[prefix+'LISTING_CAPTURED_'+stage]);
 } else assert.ok(markers.includes(marker));
""")
subprocess.run(['node','--disable-proto=throw','-e',test_source],input=updated,text=True,check=True)
for stage in ('BODY_READ','JSON_DECODE','UNKNOWN'):
 label = 'PRODUCER_GATE_LISTING_CAPTURED_'+stage
 need(label+':1' in ns['summarize'](['JOINED_DIAG_STAGE '+label])[0])
print('PASS first-reload listing body/decode controls, exact browser inverse and fixed summary labels')

nav = runpy.run_path(str(HERE/'run.py'))
program = nav['observe_navigation'](program)
nodes = [n for n in ast.parse(program).body if isinstance(n, ast.FunctionDef) and n.name in ('instrument_reload_readback','summarize')]
exec(compile(ast.Module(nodes,[]), '<navigation-observation>', 'exec'),ns)
browser = ns['instrument_reload_readback'](original)
marker = nav['NAV_LINE']
need(browser.count(marker)==1 and browser.replace(marker,'',1)==updated)
begin = browser.rindex('      await go(route);',0,browser.index(marker))
wait = "await closed.or(notAdmitted).first().waitFor({state:'visible'});"
snippet = browser[begin:browser.index(wait,begin)+len(wait)]
test = """const assert=require('node:assert/strict');
(async()=>{for(const mode of ['ok','navigation','view','sink']){
 const events=[],originalError=Error('synthetic');
 const view={or(){return this},first(){return this},async waitFor(opts){
   assert.deepEqual(opts,{state:'visible'});events.push('wait');if(mode==='view')throw originalError;
 }};
 const panel={getByRole:()=>view,getByText:()=>view};
 const go=async()=>{events.push('go');if(mode==='navigation')throw originalError};
 const console={error(label){assert.equal(label,'JOINED_DIAG_STAGE BOUNDARY_OUTSIDER_NAVIGATION_RETURNED');
   events.push('marker');if(mode==='sink')throw Error('synthetic sink');
 }};
 const route='fictional';let error;try{"""+snippet+"""}catch(e){error=e}
 assert.deepEqual(events,mode==='navigation'?['go']:['go','marker','wait']);
 assert.equal(error,['view','navigation'].includes(mode)?originalError:undefined);
}})().catch(()=>process.exitCode=1);"""
subprocess.run(['node','--disable-proto=throw','-e',test],check=True)
need(nav['NAV_LABEL']+':1' in ns['summarize'](['JOINED_DIAG_STAGE '+nav['NAV_LABEL']])[0])
print('PASS exact browser inverse, four fabricated navigation controls and fixed summary')
