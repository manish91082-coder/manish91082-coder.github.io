"""Fail-closed exact trigger runtime inventory. Generate only from separately reviewed staged index."""
import argparse,hashlib,json,pathlib,re,subprocess
PIN='scripts/reviewed-gramsetu-v6-1-source.inventory'
SINGLE={
'scripts/package_gramsetu_rich_city_closed_v6_1.py','scripts/verify_gramsetu_reviewed_v6_1_source.py','scripts/rich-city-closed-source-allowlist-v6-1.json','scripts/test_gramsetu_rich_city_closed_v6_1.py','scripts/reviewed-gramsetu-v6-0-source.inventory',
 'scripts/verify_gramsetu_reviewed_v6_0_source.py','scripts/reviewed-gramsetu-v5-9-source.inventory','scripts/package_gramsetu_rich_city_closed_v6_0.py','scripts/rich-city-closed-source-allowlist-v6-0.json','scripts/test_gramsetu_rich_city_closed_v6_0.py',
 'scripts/verify_gramsetu_reviewed_v5_9_source.py','scripts/reviewed-gramsetu-v5-8-source.inventory','scripts/package_gramsetu_rich_city_closed_v5_9.py','scripts/rich-city-closed-source-allowlist-v5-9.json','scripts/test_gramsetu_rich_city_closed_v5_9.py',
 'scripts/verify_gramsetu_reviewed_v5_8_source.py','scripts/reviewed-gramsetu-v5-7-source.inventory','scripts/package_gramsetu_rich_city_closed_v5_8.py','scripts/rich-city-closed-source-allowlist-v5-8.json','scripts/test_gramsetu_rich_city_closed_v5_8.py','.github/workflows/gramsetu-marketplace-browser-e2e.yml','.github/workflows/gramsetu-reverse-cost-scope-review.yml','.github/workflows/gramsetu-home-reverse-availability-review.yml',
 'scripts/verify_gramsetu_reviewed_v5_7_source.py','scripts/reviewed-gramsetu-v5-6-source.inventory','scripts/package_gramsetu_rich_city_closed_v5_7.py','scripts/rich-city-closed-source-allowlist-v5-7.json','scripts/test_gramsetu_rich_city_closed_v5_7.py','scripts/package_gramsetu_city_commercial.py','scripts/bind_gramsetu_reviewed_payment_candidate.py',
 'scripts/verify_gramsetu_reviewed_v5_6_source.py','scripts/reviewed-gramsetu-v5-5-source.inventory','scripts/package_gramsetu_rich_city_closed_v5_6.py','scripts/rich-city-closed-source-allowlist-v5-6.json','scripts/test_gramsetu_rich_city_closed_v5_6.py',
 'scripts/verify_gramsetu_reviewed_v5_5_source.py','scripts/reviewed-gramsetu-v5-4-source.inventory',
 '.github/workflows/gramsetu-neon-fetch-native-write-review.yml','.github/workflows/gramsetu-batch-signed-v5-review.yml','.github/workflows/gramsetu-neon-fetch-request-recovery-review.yml',
 'scripts/package_gramsetu_rich_city_closed_v5_4.py','scripts/rich-city-closed-source-allowlist-v5-4.json','scripts/test_gramsetu_rich_city_closed_v5_4.py','scripts/verify_gramsetu_reviewed_v5_4_source.py','scripts/reviewed-gramsetu-v5-3-source.inventory','.github/workflows/gramsetu-neon-fetch-native-owner-review.yml',
 'scripts/package_gramsetu_rich_city_closed_v5_3.py','scripts/rich-city-closed-source-allowlist-v5-3.json','scripts/test_gramsetu_rich_city_closed_v5_3.py','scripts/verify_gramsetu_reviewed_v5_3_source.py','scripts/reviewed-gramsetu-v5-2-source.inventory',
 'scripts/package_gramsetu_rich_city_closed_v5_2.py','scripts/rich-city-closed-source-allowlist-v5-2.json','scripts/test_gramsetu_rich_city_closed_v5_2.py','scripts/verify_gramsetu_reviewed_v5_2_source.py','scripts/reviewed-gramsetu-v5-1-source.inventory',
 'scripts/package_gramsetu_rich_city_closed_v5_1.py','scripts/rich-city-closed-source-allowlist-v5-1.json','scripts/test_gramsetu_rich_city_closed_v5_1.py','scripts/verify_gramsetu_reviewed_v5_1_source.py','scripts/reviewed-gramsetu-v5-source.inventory',
 'scripts/package_gramsetu_rich_city_closed_v5.py','scripts/rich-city-closed-source-allowlist-v5.json',
 'scripts/package_gramsetu_private_visual_v5.py','scripts/rich-city-private-visual-allowlist-v5.json',
 'scripts/test_gramsetu_rich_city_closed_v5.py','scripts/verify_gramsetu_reviewed_v5_source.py',
 'scripts/package_gramsetu_rich_city_closed_v4.py','scripts/rich-city-closed-source-allowlist-v4.json',
 'scripts/test_gramsetu_rich_city_closed_v4.py','scripts/verify_gramsetu_reviewed_v4_source.sh',
 'scripts/reviewed-gramsetu-v4-source.inventory',
 'scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-paid-local/browser-paid-driver-startup-review-v2.py',
 'scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-paid-local/SHA256SUMS-startup-review-v2',
 'scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-paid-local/browser-paid-driver-startup-review-v3.py',
 'scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-paid-local/test-browser-paid-startup-review-v3.py',
 'scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-paid-local/SHA256SUMS-startup-review-v3',
 'scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-paid-local/browser-paid-driver-startup-review-v4.py',
 'scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-paid-local/test-browser-paid-startup-review-v4.py',
 'scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-paid-local/SHA256SUMS-startup-review-v4',
 'scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-paid-local/STARTUP-REVIEW-V5.md',
 'scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-paid-local/reproduce-v4-get-race.py',
 'scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-paid-local/test-browser-paid-startup-review-v5.py',
 'scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-paid-local/SHA256SUMS-startup-review-v5',
 'scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-paid-local/STARTUP-REVIEW-V6.md',
 'scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-paid-local/browser-paid-driver-startup-review-v6.py',
 'scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-paid-local/browser-paid-host-startup-review-v6.mjs',
 'scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-paid-local/test-browser-paid-startup-review-v6.py',
 'scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-paid-local/browser-paid-driver-startup-review-v6-diagnostic.py',
 'scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-paid-local/browser-paid-host-v6-diagnostic.mjs',
 'scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-paid-local/SHA256SUMS-startup-review-v6',
 'scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-refund-local/browser-refund-host-tunnel-review-v2.mjs',
 'scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-dispatcher-refund-local/SHA256SUMS-tunnel-review-v2',
 '.github/workflows/gramsetu-actor-runtime-closed-review.yml','.github/workflows/gramsetu-rich-shell-integration-qa.yml','.github/workflows/gramsetu-home-cod-postgres17-contention.yml',
}
def included(n):
 if any(n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/'+p+'/') for p in ('review-e12-v60-cart-228657-portable','review-q12-owner-recovery-228-portable','review-reverse-cost-rich-228657-portable','review-v60-exact2286-closure-proof','review-dormant-final-v61-portable','review-v61-combined-positive-evidence','review-v61-exact-c307-closure-proof')):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-private-illustrative-e831/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-v60-final-closure-reissue/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-mixed-v6-durable-e831-evidence/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-mixed-v6-durable-reissue-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-mixed-v6-durable-joined-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-pos-durable-fence-v60-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-mixed-v6-durable-fence-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-mixed-sqlite-startup-v1/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-city-first-read-composed-v1/'):return True
 if any(n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/'+p+'/') for p in ('review-dormant-pos-mixed-v60-portable','review-pos-dormant-registration-de901-portable','review-mixed-native-ui-v2-059632e-portable','review-pos-v60-exact778-portable')):return True
 if any(n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/'+p+'/') for p in ('review-mixed-native-059632e-transport-portable','review-pos-reviewed-72975-portable','review-pos-reviewed-72975-joined-portable')):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-e11-partner-tasks-059-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-mixed-native-059632e-v2/'):return True
 if any(n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/'+p+'/') for p in ('review-v59-first-party-broker', 'review-enrollment-pg-v59', 'review-payment-pg-v59', 'review-rich-dispatcher-enrollment-v59-closed', 'review-vercel-enrollment-payment-v59', 'review-vercel-payment-v59', 'review-vercel-payment-pg-v59', 'review-v59-enrollment-pg-reissue', 'review-v59-payment-trio-reissue', 'review-v59-broker-bootstrap-reissue', 'review-v59-protected-entry-reissue', 'review-protected-bootstrap-v59', 'review-v59-protected-stage-reissue')):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-v59-protected-closure-preflight/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-support-photo-fixture-484c-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-mixed-delivered-refund-ccbef-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-mixed-atomic-pg17/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-support-consent-ci-af6-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-auth-proxy-cookie-race-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-auth-native-rebind-af6-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-historical-support-auth-drain-v3/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-mixed-host-admission-audit/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-mixed-native-port-contract/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-e04-current-native-v59-combined-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-mixed-dormant-registration-2f36-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-dormant-address-mixed-v59-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-mixed-payable-browser-ccbef-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-mixed-payment-allocation-ccbef-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-rich-address-mount-3736-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-enrollment-hindi-pin-efe6-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-home-seller-decline-ccbef-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-mixed-atomic-browser-ccbef-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-e14-cold-restore-b773-v2/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-address-status-v3-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-mixed-atomic-ccbef-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-q98-q101-role-projection-b773-portable-v2/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-bounded-provider-94e-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-native-session-42fe-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-protected-provider-port-42fe-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-joined-e02-e04-6fb-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-joined-e02-e09-c13-portable-v2/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-q12-recovery-pg17/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-e04-current-native-unknown-ad4e-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-e04-current-native-unknown-273dd-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-e04-current-native-unknown-099202-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-quote-slot-busy-9e96-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-exact-6eb3-recovery-home-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-mixed-bag-preview-b773-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-e14-cold-restore-b773/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-private-illustrative-b773/'):return True
 if any(n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/'+p+'/') for p in ('review-seller-draft-unknown-24f-portable','review-0233-current-native-24f-portable','review-0233-browser-native-current-anchor')):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-neon-native-protected-session-24f-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-home-reveal-timing-39decd-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-support-photo-24f-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-native-recovery-current-rebind-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-native-recovery-busy-tls-495a-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-pickup-recovery-busy-495a-portable/'):return True
 if any(n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/'+p+'/') for p in ('review-batch-current-v3-b9c11cf-portable','review-batch-current-v3-rebind-portable')):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-batch-per-scope-fee-495a-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-0233-anchor-d904-portable/') or n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/increment-0233/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-current-bind-race-d904-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-home-reverse-availability-39decd-v2-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-q98-q101-reverse-cost-fb52-portable/') or n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-q98-q101-reverse-cost-prior-portable/'):return True
 if any(n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/'+p+'/') for p in ('review-batch-signed-9e09-v7-portable','review-batch-signed-9e09-v8-portable','review-current-seller-source-fb52-portable','review-current-full-return-8e8a-portable','review-browser-sharding-fb52-portable')):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-batch-signed-9e09-v6-portable/') or n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-current-distributor-fb52-portable/') or n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-current-batch-aftercare-fb52-portable/') or n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-current-payment-fb52-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-batch-signed-9e09-v5-portable/') or n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-current-batch-0be4-portable/') or n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-current-pickup-recovery-0be4/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-neon-fetch-v53-9e09-request-recovery/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-neon-fetch-v53-9e09-native-write/') or n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-batch-signed-9e09-v3-portable/') or n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-batch-signed-9e09-v4-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-batch-signed-9e09-v1-portable/') or n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-batch-signed-9e09-v2-portable/') or n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-neon-fetch-v53-9e09-native-read/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-home-cod-signed-39decd-v3-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-home-signed-staff-39decd-v1-portable/') or n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-home-signed-staff-39decd-v2-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-home-signed-buyer-39decd-v3-portable/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-home-current-39decd-portable/') or n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-neon-fetch-v51-39decd/'):return True
 if n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-canonical-witness-32eb-detached/') or n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-canonical-effect-fence-detached/'):return True
 return n in SINGLE or n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-franchise-title-v5-v2-portable/') or n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-franchise-title-v5-v3-portable/') or n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-franchise-title-32eb-rich-portable/') or n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-franchise-receipt-32eb-portable/') or n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-franchise-checkout-32eb-portable/') or n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/review-franchise-staff-39decd-portable/') or n.startswith('gramsetu/marketplace/') or (n.startswith('scripts/gramsetu-commercial-payment/') and not n.startswith('scripts/gramsetu-commercial-payment/actor-runtime-review/'))
def git(repo,*a):return subprocess.check_output(['git','-C',str(repo),*a])
def hash_blob(repo,oid,mode):
 if mode not in ('100644','100755'):raise ValueError('nonregular reviewed source: '+oid)
 return {'mode':mode,'sha256':hashlib.sha256(git(repo,'cat-file','blob',oid)).hexdigest()}
def collect(repo,sha=None):
 result={}
 raw=git(repo,'ls-tree','-rz',sha) if sha else git(repo,'ls-files','--stage','-z')
 for entry in raw.split(b'\0'):
  if not entry:continue
  meta,path=entry.decode().split('\t',1)
  if not included(path):continue
  mode,x,y=meta.split()
  oid=y if sha else x
  if (sha and x!='blob') or (not sha and y!='0') or path in result:raise ValueError('noncanonical source '+path)
  result[path]=hash_blob(repo,oid,mode)
 if not SINGLE<=set(result):raise ValueError('missing V6.1 verification/packager/workflow source')
 return {'version':'GS_REVIEWED_V6_1_SOURCE_INVENTORY_V1','files':dict(sorted(result.items()))}
def main():
 p=argparse.ArgumentParser();p.add_argument('--repo',type=pathlib.Path,default=pathlib.Path('.'));p.add_argument('--sha');p.add_argument('--write-from-index',action='store_true');a=p.parse_args()
 repo=pathlib.Path(git(a.repo,'rev-parse','--show-toplevel').decode().strip())
 inv=repo/PIN
 if a.write_from_index:
  if a.sha:raise ValueError('index generator and trigger verification mutually exclusive')
  result=collect(repo)
  inv.write_text(json.dumps(result,indent=2,ensure_ascii=True)+'\n')
  print('REVIEW REQUIRED: staged source inventory generated, file count',len(result['files']));return
 sha=a.sha
 if not sha or not re.fullmatch('[a-f0-9]{40}',sha) or git(repo,'rev-parse','HEAD').decode().strip()!=sha:raise ValueError('not exact trigger HEAD')
 # Read committed inventory and compare the current trigger Git bytes, never regenerate in CI.
 committed=git(repo,'show',sha+':'+PIN)
 if inv.read_bytes()!=committed:raise ValueError('working inventory differs from committed bytes')
 expected=json.loads(committed);actual=collect(repo,sha)
 if actual!=expected:
  old=expected.get('files',{});new=actual['files']
  raise ValueError('V6_1_SOURCE_MISMATCH: missing='+str(sorted(set(old)-set(new)))+' extra='+str(sorted(set(new)-set(old)))+' changed='+str(sorted(n for n in set(old)&set(new) if old[n]!=new[n])))
 git(repo,'diff','--exit-code',sha,'--','gramsetu/marketplace','scripts/gramsetu-commercial-payment',':(exclude)scripts/gramsetu-commercial-payment/actor-runtime-review/**',*sorted(SINGLE),PIN)
 print('PASS exact V6.1 trigger source inventory,',len(actual['files']),'regular files, trigger',sha)
if __name__=='__main__':main()
