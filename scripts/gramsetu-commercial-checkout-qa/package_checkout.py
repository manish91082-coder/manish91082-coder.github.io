#!/usr/bin/env python3
"""Review-only checkout source packaging. No deployment, networking, or secrets."""
import argparse, hashlib, json, pathlib, re, subprocess, zipfile, shutil
P=pathlib.Path(__file__).resolve().parent
ORIGIN='https://br-spring-snow-bi727x8j-gsujjaincheckout.compute.c-5.ap-southeast-1.aws.neon.tech'
FILES=('city-commercial-entry.js','city-commercial-easy.js','local-hindi-speech.js','city-commercial-app.js','city-commercial-build.js','city-commercial-transport.js','city-commercial-enrollment.js','city-commercial-buyer.js','city-commercial-operations.js','city-commercial-aftercare.js','city-commercial-stock.js','city-commercial-catalogue.js','city-commercial-delivery.js','city-commercial-finance.js','city-commercial-bag.js','city-commercial-home.js','city-commercial-support.js','city-commercial-membership-documents.js','city-commercial-pos-review.js','city-commercial-home-returns.js','city-commercial-evidence-intake.js','city-commercial-center-cash.js','city-commercial-ops-health.js','city-commercial-catalogue-import.js','city-commercial-public-disclosure.js','city-commercial-customer-receipts.js','city-commercial-fiscal-qa.js','city-commercial-external-fiscal.js','city-commercial-enrollment-review.js','city-commercial.css','styles.css','experience.css','icon.svg')
SDK='neon-browser-sdk-0.10.3.mjs';NOTICE='neon-browser-sdk-NOTICES.txt';SDK_SHA='ad1e4fcf83c310b981c0125292b0dd15b0fa2b5014fcf20ceec3df06f5141034'
RUNTIME=('index.mjs','checkout-preview.mjs','checkout-pins.mjs','rate-driver.mjs','neon-auth.mjs','canary-auth-proxy.mjs','transport/bounds.mjs','transport/canonical-scope.mjs','transport/canonical-signatures.mjs','transport/reviewed-rpc-handler.mjs','transport/pinned-pg-factory.mjs','scripts/gramsetu-commercial-payment/host-adapter.mjs','scripts/gramsetu-commercial-payment/qa-server-host.mjs','package.json')
DISABLED=('payment','passwordReset','pickupReauth','privateEvidence','batchBag','publicMedia','homeTest','support','membershipDocuments','posTestReview','homeAftercareTest','privateEvidenceIntake','centerCashTest','opsHealth','catalogueImport','enrollmentReview','customerReceipts','fiscalQa','externalFiscal')
H=lambda b:hashlib.sha256(b).hexdigest()
sha64=lambda s:isinstance(s,str) and re.fullmatch(r'[0-9a-f]{64}',s)
def checked(cond,message='review input invalid'):
 if not cond:raise ValueError(message)
def make(args):
 sha=args.sha;checked(re.fullmatch(r'[0-9a-f]{40}',sha or ''),'exact reviewed source SHA required');checked(sha64(args.review_sha) and sha64(args.scope_sha),'review and scope digests required')
 checked(not args.out.exists(),'new isolated output directory required')
 commit=subprocess.check_output(['git','-C',str(args.repo),'rev-parse','--verify',sha+'^{commit}'],text=True).strip();checked(commit==sha,'source mismatch')
 evidence=args.ci_evidence.read_bytes();ci=json.loads(evidence);checked(ci.get('source_sha')==sha and all(ci.get(k)=='PASS' for k in ('browser','database','image')) and ci.get('reviewed_exact_build') is True,'exact CI attestation required (external verification still needed)')
 spec=json.loads(args.artifact_spec.read_bytes());checked(set(spec)=={'classification','scope_id','revision','sha256','privacy_reviewed'} and spec['classification']=='synthetic-only' and spec['privacy_reviewed'] is True and re.fullmatch(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}',spec['scope_id']) and type(spec['revision']) is int and spec['revision']>0 and sha64(spec['sha256']),'reviewed public synthetic offer descriptor required')
 terms=args.terms.read_bytes();checked(0<len(terms)<=256000 and H(terms)==spec['sha256'],'terms hash mismatch');tt=terms.decode('utf-8');checked('केवल नियंत्रित synthetic QA परीक्षण' in tt and 'कोई वास्तविक सामान, पैसा' in tt,'explicit synthetic terms required')
 checked(not re.search(r'[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\b(?:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}|[6-9][0-9]{9})\b',tt,re.I),'unexpected contact/identity metadata in public terms')
 def get(path):
  mode=subprocess.check_output(['git','-C',str(args.repo),'ls-tree',sha,'--',path],text=True).split('\t',1)[0].split();checked(mode and mode[0] in ('100644','100755'),'non-file source')
  b=subprocess.check_output(['git','-C',str(args.repo),'show',sha+':'+path]);checked(0<len(b)<=5*1024*1024,'source size denied');return b
 assets={n:get('gramsetu/marketplace/'+n) for n in FILES};assets.update({'index.html':get('gramsetu/marketplace/city-commercial-index.html'),SDK:get('scripts/vendor-neon-browser/'+SDK),NOTICE:get('scripts/vendor-neon-browser/'+NOTICE)})
 checked(assets['city-commercial-build.js'].decode().strip().splitlines()[-1]=='export const CITY_COMMERCIAL_BUILD = null;','existing build must be closed');checked(H(assets[SDK])==SDK_SHA,'SDK pin mismatch');checked('same_origin_server' in assets['city-commercial-transport.js'].decode() and 'serverCheckoutOnly' in assets['city-commercial-app.js'].decode(),'exact integrated server-mode frontend source required')
 html=assets['index.html'].decode();checked('city-commercial-entry.js' in html and not any(k in html for k in ('experience.js','serviceWorker','sw.js','catalogue-v0.5')),'legacy route leaked')
 for n,b in assets.items():
  if n.endswith('.js') and n!=SDK:
   for imp in re.findall(r'''(?:from\s+|import\(\s*)['"](\./[^'"]+)['"]''',b.decode()):checked(imp[2:] in assets,'non-allowlisted frontend import')
 cfg={'enabled':True,'mode':'test','rpcMode':'same_origin_server','origin':ORIGIN,'sourceSha':sha,'authMode':'same_origin','authUrl':ORIGIN+'/api/gramsetu/auth','enrollment':'managed','approvedArtifactHashes':[spec['sha256']],'enrollmentArtifacts':{},'supplyArtifacts':{},'offerArtifacts':{spec['scope_id']:{'revision':spec['revision'],'sha256':spec['sha256']}},**{k+'Enabled':False for k in DISABLED}}
 assets['city-commercial-build.js']=('export const CITY_COMMERCIAL_BUILD = '+json.dumps(cfg,sort_keys=True,separators=(',',':'))+';\n').encode();assets['commercial-artifacts/'+spec['sha256']+'.txt']=terms
 checked(len(assets)==37,'asset count mismatch')
 manifest={'mode':'PROTECTED_TEST','rpc_mode':'same_origin_server','source_sha':sha,'origin':ORIGIN,'production_ready':False,'server_runtime_included':False,'review_sha':args.review_sha,'scope_sha':args.scope_sha,'ci_sha':H(evidence),'files':{n:H(b) for n,b in sorted(assets.items())}}
 manifest_bytes=(json.dumps(manifest,sort_keys=True,indent=2)+'\n').encode();pins={'sourceSha':sha,'packetSha':H(manifest_bytes),'reviewSha':args.review_sha,'scopePlanSha':args.scope_sha,'ciSha':H(evidence)}
 # Runtime fixed allowlist; no extra files or local test artifacts, SQL, env, IDs.
 package={n:get('scripts/gramsetu-commercial-checkout-qa/runtime/'+n) for n in RUNTIME};package['checkout-pins.mjs']=('export const CHECKOUT_PINS=Object.freeze('+json.dumps(pins,sort_keys=True,separators=(',',':'))+');\n').encode();package['packet/commercial-packet.json']=manifest_bytes;package.update({'packet/gramsetu/marketplace/'+n:b for n,b in assets.items()})
 args.out.mkdir(mode=0o700,parents=True);src=args.out/'source';src.mkdir(mode=0o700)
 for name,b in package.items():
  p=src/name;p.parent.mkdir(mode=0o700,parents=True,exist_ok=True);p.write_bytes(b)
 archive=args.out/'checkout-review-source.zip'
 with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
  for name,b in sorted(package.items()):
   info=zipfile.ZipInfo(name,date_time=(2026,1,1,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;info.external_attr=0o100644<<16;z.writestr(info,b)
 report={'pins':pins,'source_zip_sha':H(archive.read_bytes()),'files':{n:H(b) for n,b in sorted(package.items())},'production_ready':False,'deployable':False,'dependency_lock_required':True}
 (args.out/'review-hashes.json').write_text(json.dumps(report,sort_keys=True,indent=2)+'\n');return report
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('--repo',required=True,type=pathlib.Path);a.add_argument('--sha',required=True);a.add_argument('--ci-evidence',required=True,type=pathlib.Path);a.add_argument('--review-sha',required=True);a.add_argument('--scope-sha',required=True);a.add_argument('--artifact-spec',required=True,type=pathlib.Path);a.add_argument('--terms',required=True,type=pathlib.Path);a.add_argument('--out',required=True,type=pathlib.Path);print(json.dumps(make(a.parse_args())['pins'],sort_keys=True))
