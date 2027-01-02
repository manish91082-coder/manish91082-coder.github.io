"""Produce a default-CLOSED, allowlisted static commercial QA packet. Never deploy.
Actual commercial binding is separately trusted and cannot be supplied via CLI."""
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path
from shutil import copyfile
import json
import re

FILES = ('city-commercial-entry.js','city-commercial-easy.js','local-hindi-speech.js','city-commercial-app.js','city-commercial-build.js',
         'city-commercial-transport.js','city-commercial-enrollment.js','city-commercial-buyer.js','rich-pickup-request-recovery.mjs',
         'city-commercial-operations.js','city-commercial-aftercare.js','city-commercial-stock.js','city-commercial-catalogue.js','city-commercial-delivery.js','city-commercial-finance.js','city-commercial-bag.js','city-commercial-home.js','city-commercial-support.js','city-commercial-membership-documents.js','city-commercial-pos-review.js','city-commercial-home-returns.js','city-commercial-evidence-intake.js','city-commercial-center-cash.js','city-commercial-ops-health.js','city-commercial-catalogue-import.js','city-commercial-public-disclosure.js','city-commercial-customer-receipts.js','city-commercial-fiscal-qa.js','city-commercial-external-fiscal.js','city-commercial-enrollment-review.js','city-commercial.css',
         'ops-route-arg-shapes-0227.mjs','ops-route-arg-shapes-0212.mjs','styles.css','experience.css','icon.svg')
SDK='neon-browser-sdk-0.10.3.mjs'
SDK_HASH='ad1e4fcf83c310b981c0125292b0dd15b0fa2b5014fcf20ceec3df06f5141034'
NOTICE='neon-browser-sdk-NOTICES.txt'
def digest(p):return sha256(p.read_bytes()).hexdigest()

def package(repo:Path,out:Path,source_sha:str):
    if not re.fullmatch(r'[0-9a-f]{40}',source_sha):raise ValueError('exact source SHA required')
    if out.exists():raise ValueError('output must be a new isolated directory')
    market=repo/'gramsetu/marketplace';vendor=repo/'scripts/vendor-neon-browser'
    files={n:market/n for n in FILES}
    files.update({'index.html':market/'city-commercial-index.html',SDK:vendor/SDK,NOTICE:vendor/NOTICE})
    for p in files.values():
        if not p.is_file() or p.is_symlink():raise ValueError('required source missing or not a regular file')
    if (market/'city-commercial-build.js').read_text().strip().splitlines()[-1]!='export const CITY_COMMERCIAL_BUILD = null;':raise ValueError('only closed commercial artifact can be built')
    if digest(vendor/SDK)!=SDK_HASH:raise ValueError('SDK pin mismatch')
    html=files['index.html'].read_text()
    if 'city-commercial-entry.js' not in html or any(x in html for x in ('experience.js','serviceWorker','sw.js','catalogue-v0.5')):raise ValueError('legacy/synthetic route leakage')
    for n,p in files.items():
        if n.endswith(('.js','.mjs')) and n!=SDK:
            for imp in re.findall(r"""\b(?:from\s+|import\s*(?:\(\s*)?)['"](\./[^'"]+)['"]""",p.read_text()):
                if imp[2:] not in files:raise ValueError('non-allowlisted module import: '+imp)
    m=out/'gramsetu/marketplace';m.mkdir(parents=True)
    for n,p in files.items():copyfile(p,m/n)
    manifest={'mode':'CLOSED','source_sha':source_sha,'production_ready':False,'server_runtime_included':False,'files':{n:digest(m/n) for n in sorted(files)}}
    (out/'commercial-packet.json').write_text(json.dumps(manifest,indent=2)+'\n')
    return manifest

if __name__=='__main__':
    app=ArgumentParser();app.add_argument('--repo',type=Path,default=Path(__file__).resolve().parents[1]);app.add_argument('--out',type=Path,required=True);app.add_argument('--sha',required=True)
    a=app.parse_args();print(json.dumps(package(a.repo,a.out,a.sha),sort_keys=True))
