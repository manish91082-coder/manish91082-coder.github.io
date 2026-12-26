"""Source-only derived CI runner. Requires local Git object database; no Git writes."""
import argparse,hashlib,json,os,shutil,subprocess,tempfile,tarfile,io,re
from pathlib import Path
P=Path(__file__).resolve().parent
C27='c27ff918b2b34c17dae3c031d73fb3840ea9b86b';HIST='904507184a9e7e62ed56741269e3828c036eaabf'
ACT='scripts/gramsetu-commercial-payment/actor-runtime-review'
def check(p,h):assert hashlib.sha256(p.read_bytes()).hexdigest()==h, f'hash mismatch {p.name}'
def git(repo,*args):return subprocess.check_output(['git','-C',str(repo),*args])
def export(repo,sha,dst,paths):
 assert git(repo,'rev-parse',sha+'^{commit}').decode().strip()==sha
 dst.mkdir()
 with tarfile.open(fileobj=io.BytesIO(git(repo,'archive','--format=tar',sha,*paths)),mode='r:') as tf:tf.extractall(dst,filter='data')
 print('PASS exact git object source export',sha,flush=True)
def text_replace(p,a,b):
 s=p.read_text();assert a in s,(p.name,a);p.write_text(s.replace(a,b))
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--repo',required=True,type=Path);ap.add_argument('--node-modules',type=Path,default=P/'node_modules');ap.add_argument('--lane',choices=['all','v3','v4'],default='all');args=ap.parse_args()
 for f,h in json.loads((P/'original-source-pins.json').read_text()).items():check(P/f,h)
 assert json.loads((args.node_modules/'@electric-sql/pglite/package.json').read_text())['version']=='0.6.4'
 with tempfile.TemporaryDirectory(prefix='gs-finance-ci-') as t:
  w=Path(t)
  for d in ['v3','v4','native']:shutil.copytree(P/d,w/d)
  # Original tests use relative review directories. Create those aliases only inside temp.
  (w/'gs-settlement-e11-e12-review').symlink_to(w/'native',target_is_directory=True)
  (w/'node_modules').symlink_to(args.node_modules.resolve(),target_is_directory=True)
  export(args.repo,C27,w/'c27',['gramsetu/marketplace',ACT])
  export(args.repo,HIST,w/'hist',['scripts'])
  # Verify all original UI pins from exact c27 git object, not mutable checkout.
  for n,h in json.loads((w/'v3/source-pins.json').read_text()).items():check(w/'c27/gramsetu/marketplace'/n,h)
  # Verify native/bridge dependencies against independently stored original hashes.
  for n,h in json.loads((P/'dependency-pins.json').read_text()).items():check(w/n,h)
  print('PASS original source/dependency pins and exact c27 UI originals',flush=True)
  for d in ['v3','v4']:
   q=w/d
   m=q/'verify-browser.mjs'
   text_replace(m,"'/workspace/scratch/98cf6ecc9ead/gramsetu-city-mvp-work/scripts/gramsetu-commercial-payment/actor-runtime-review/node_modules/@electric-sql/pglite/dist/index.js'","'@electric-sql/pglite'")
   text_replace(m,"'/workspace/scratch/98cf6ecc9ead/gramsetu-city-mvp-work/scripts/gramsetu-commercial-payment/actor-runtime-review/node_modules/@electric-sql/pglite/dist/contrib/pgcrypto.js'","'@electric-sql/pglite/contrib/pgcrypto'")
   text_replace(m,"'file:///workspace/scratch/98cf6ecc9ead/gramsetu-city-mvp-work/scripts/gramsetu-commercial-payment/actor-runtime-review/review-0257-v8/verify.mjs'","new URL('../c27/"+ACT+"/review-0257-v8/verify.mjs',import.meta.url)")
   text_replace(m,"PYTHONPATH:'/tmp/gs-pg17-0248-deps/python',","")
   # Native PG17 branch is not part of this PGlite-only recipe.
   py=q/'exercise-browser.py';s=py.read_text();a=s.index("R=P.parent/");b=s.index("import gramsetu_city_commercial_business_chain_test",a)
   s=s[:a]+"R=P.parent/'c27/"+ACT+"/0246-postgres17-contention.py'\nsys.path.insert(0,str(P.parent/'hist/scripts'))\n"+s[b:]
   s=s[:s.index("socket=Path(sys.argv[1])")]+"raise RuntimeError('PGlite CI only')\n";py.write_text(s)
  # Additional fail-closed regression assertions ONLY in derived V4 test.
  v4=w/'v4/exercise-browser.py'
  text_replace(v4,"    # Commit disposable delivered order,", """    def denied_recovery_insert(lane,generation,expiry,code):
        with db.transaction(force_rollback=True):
            try:db.execute("INSERT INTO gs_settlement_candidate_private.recovery_session VALUES(%s,%s,%s,decode(%s,'hex'),%s,%s,%s)",(packet,lane,generation,os.urandom(32).hex(),expiry,'a'*64,'b'*64))
            except psycopg.Error as e:assert e.sqlstate==code,e.sqlstate
            else:raise AssertionError('recovery insertion unexpectedly allowed')
    denied_recovery_insert(O,sha(uid().bytes),int(time.time())+120,'42501')
    print('PASS unbound pre-prepare successor issuance denied; manual review required')
    # Commit disposable delivered order,""")
  text_replace(v4,"    def recovery_act(op):", """    with db.transaction():
        denied_recovery_insert(O,sha(uid().bytes),int(time.time())+120,'23505')
        denied_recovery_insert(F,sha(uid().bytes),int(time.time())-1,'42501')
        print('PASS second successor and expired successor issuance fail closed; manual review required')
    def recovery_act(op):""")
  dom=w/'v3/finance-dom.py'
  text_replace(dom,"P.parent/'gs-c27-protected-reissue/mirror/gramsetu/marketplace'","P.parent/'c27/gramsetu/marketplace'")
  text_replace(dom,'import json,time,mimetypes,re,hashlib','import json,time,mimetypes,re,hashlib,os')
  text_replace(dom,"chrome=P.parent/'gs-playwright-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'","chrome=os.getenv('GS_CHROMIUM_EXECUTABLE')")
  text_replace(dom,"executable_path=str(chrome),","**({'executable_path':chrome} if chrome else {}),")
  # Recreate source patch from exact c27 and compare frozen patch and all outputs.
  patch=w/'v3/patch.py';text_replace(patch,'../gs-c27-protected-reissue/mirror/gramsetu/marketplace','../c27/gramsetu/marketplace')
  subprocess.run(['python3','patch.py'],cwd=w/'v3',check=True)
  for n in ['source.patch','rich-city-shell.js','rich-city-build.js','rich-finance-settlement-client.mjs','city-commercial-finance.js','source-pins.json']:
   check(w/'v3'/n,json.loads((P/'original-source-pins.json').read_text())['v3/'+n])
  gen=w/'v4/generate.py';subprocess.run(['python3','generate.py'],cwd=w/'v4',check=True)
  check(w/'v4/recovery.sql',json.loads((P/'original-source-pins.json').read_text())['v4/recovery.sql'])
  env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'}
  if args.lane in ('all','v3'):
   for amount in ['0','1']:
    print('RUN original V3 browser alternate fee='+amount,flush=True)
    subprocess.run(['node',str(w/'v3/verify-browser.mjs')],env={**env,'GS_SETTLEMENT_ALT_FEE':amount},check=True)
  if args.lane in ('all','v4'):
   print('RUN original V4 durable native source',flush=True)
   subprocess.run(['node',str(w/'v4/verify-browser.mjs')],env={**env,'GS_SETTLEMENT_ALT_FEE':'0'},check=True)
 print('PASS portable selected replay; temporary sources/database removed')
if __name__=='__main__':main()
