"""Rebind only local review source pins to a clean newly reviewed commit and
its exact closed archive. Never changes a repository or grants authority."""
import argparse, hashlib, io, json, pathlib, re, shutil, subprocess, tarfile, zipfile
from pathlib import Path
P=Path(__file__).resolve().parent
arg=argparse.ArgumentParser()
arg.add_argument('--package',type=Path,default=P);arg.add_argument('--repo',required=True,type=Path);arg.add_argument('--sha',required=True)
arg.add_argument('--archive',required=True,type=Path);arg.add_argument('--out',required=True,type=Path)
arg.add_argument('--expected-buyer-sha256',required=True)
a=arg.parse_args();P=a.package.resolve()
def sha(b):return hashlib.sha256(b).hexdigest()
def git(*v):return subprocess.check_output(['git','-C',str(a.repo),*v])
assert re.fullmatch('[0-9a-f]{40}',a.sha) and re.fullmatch('[0-9a-f]{64}',a.expected_buyer_sha256)
assert git('rev-parse','HEAD').decode().strip()==a.sha and not git('status','--porcelain','--untracked-files=no')
assert not a.out.exists();a.out.mkdir(parents=True)
source=a.out/'source';source.mkdir();closed=a.out/'closed'/'gramsetu'/'marketplace';closed.mkdir(parents=True)
raw=git('archive',a.sha,'gramsetu/marketplace','scripts/gramsetu-commercial-payment')
with tarfile.open(fileobj=io.BytesIO(raw)) as tar:tar.extractall(source,filter='data')
market=source/'gramsetu'/'marketplace'
pins={str(x.relative_to(market)):sha(x.read_bytes()) for x in market.rglob('*') if x.is_file() and not x.is_symlink() and not (set(x.relative_to(market).parts[:1]) & {'db','e2e'})}
assert pins['city-commercial-buyer.js']==a.expected_buyer_sha256
archive_sha=sha(a.archive.read_bytes())
with zipfile.ZipFile(a.archive) as z:
 prefix='gramsetu/marketplace/'
 assert len(z.namelist())==len(set(z.namelist()))
 mraw=z.read(prefix+'review-manifest.json');m=json.loads(mraw)
 assert m['source_sha']==a.sha and m['production_ready'] is False and m['deployable'] is False
 assert set(z.namelist())=={prefix+n for n in m['files']}|{prefix+'review-manifest.json'}
 for n,h in m['source_files'].items():assert pins[n]==h,n
 for n,h in m['files'].items():
  assert not n.startswith('/') and '..' not in pathlib.PurePosixPath(n).parts and '\\' not in n
  b=z.read(prefix+n);assert sha(b)==h,n
  target=closed/n;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(b)
 (closed/'review-manifest.json').write_bytes(mraw)
d=source/'scripts'/'gramsetu-commercial-payment'/'actor-runtime-review'/('review-current-joined-recovery-'+a.sha[:7])
d.mkdir()
for n in ('verify.mjs','request-recovery-review.sql'):shutil.copy2(P/n,d/n)
oldsha='495a7d2b622a55a288cae5de72e938b6a914b343';oldarchive='f8b151305d4c6965b2ffbd1846e5a5b62cf23295f822632684fc844e762cdaac';oldmanifest='579fa71f322de678d8e91db960f4c3a2c03b230aeaf0e0e2022d437f93ad8d03'
for n in ('drive-current.py','native-current-hook.py','native-request-recovery-current.mjs','rich-native-driver.mjs'):
 s=(P/n).read_text();s=s.replace(oldsha,a.sha).replace(oldarchive,archive_sha).replace(oldmanifest,sha(mraw))
 if n=='native-request-recovery-current.mjs':
  auth=source/'scripts'/'gramsetu-commercial-payment'/'neon-auth.mjs';s,c=re.subn(r"expected='[0-9a-f]{64}'",f"expected='{sha(auth.read_bytes())}'",s);assert c==1
 if n=='rich-native-driver.mjs':
  s,c=re.subn(r'assert.equal\(Object.keys\(closedManifest.files\).length,145\)',f'assert.equal(Object.keys(closedManifest.files).length,{len(m["files"])})',s);assert c==1
  # No detached source overlay is permissible in the new exact current run.
  s,c=re.subn(r"if\(name==='city-commercial-buyer.js'&&process.env.GS_RECOVERY_FIX_BUYER_OVERLAY\)\{[^\n]*?return patched;\}",'',s);assert c==1
 (d/n).write_text(s)
(d/'exact-source-archive.sha256').write_text(sha(raw)+'\n')
(d/'exact-marketplace-source.sha256').write_text(''.join(f'{h}  ./{n}\n' for n,h in sorted(pins.items())))
print('Exact clean source SHA:',a.sha)
print('Selected source tar SHA256:',sha(raw))
print('Closed archive/manifest SHA256:',archive_sha,sha(mraw),'files',len(m['files']))
print('Exact buyer SHA256:',a.expected_buyer_sha256)
print('Review source:',d)
