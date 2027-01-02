"""Separate private-only synthetic sample visual ZIP, never part of closed source packet."""
import argparse, hashlib, json, pathlib, re, subprocess, zipfile
HERE=pathlib.Path(__file__).resolve().parent
def need(ok,reason):
    if not ok:raise ValueError(reason)
def h(b):return hashlib.sha256(b).hexdigest()
def build(repo,sha,out):
    repo=pathlib.Path(repo);out=pathlib.Path(out)
    need(re.fullmatch('[a-f0-9]{40}',sha or '') and not out.exists(),'exact commit and new output required')
    git=lambda *a:subprocess.check_output(['git','-C',str(repo),*a])
    need(git('rev-parse','--verify',sha+'^{commit}').decode().strip()==sha,'source SHA mismatch')
    p=(HERE/'rich-city-private-visual-allowlist-v5.json').read_bytes();spec=json.loads(p)
    need(set(spec)=={'version','assets'} and spec['version']=='GS_RICH_PRIVATE_VISUAL_SUPPLEMENT_V5','visual inventory mismatch')
    expected={'city-sample-images/clay-decor.webp','city-sample-images/village-tote.webp','city-sample-images/woven-pack.webp'}
    need(len(spec['assets'])==3 and {x.get('path') for x in spec['assets']}==expected,'visual exact inventory required')
    files={};manifest_assets=[]
    for asset in sorted(spec['assets'],key=lambda x:x['path']):
        need(set(asset)=={'path','sha256','classification'} and asset['classification']=='AI_GENERATED_TEST_SAMPLE_NOT_ACTUAL_PRODUCT','visual classification mismatch')
        name=asset['path'];path='gramsetu/marketplace/'+name
        tree=git('ls-tree',sha,'--',path).decode().split('\t',1)
        need(len(tree)==2 and tree[1].strip()==path and tree[0].split()[0]=='100644','visual nonregular source')
        data=git('show',sha+':'+path)
        need(len(data)>12 and len(data)<=6*1024*1024 and data[:4]==b'RIFF' and data[8:12]==b'WEBP' and h(data)==asset['sha256'],'visual exact MIME/hash mismatch')
        entry='private-visual-review/'+name.split('/')[-1];files[entry]=data
        manifest_assets.append(dict(asset,archive_entry=entry))
    m={'version':spec['version'],'source_sha':sha,'allowlist_sha256':h(p),'mode':'PRIVATE_VISUAL_REVIEW_ONLY','auto_activate':False,'deployable':False,'commercial_clearance':False,'actual_product_photos':False,'network_required':False,'assets':manifest_assets}
    files['private-visual-review/manifest.json']=(json.dumps(m,sort_keys=True,indent=2)+'\n').encode()
    with zipfile.ZipFile(out,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for n,b in sorted(files.items()):
            i=zipfile.ZipInfo(n,date_time=(2026,1,1,0,0,0));i.compress_type=zipfile.ZIP_DEFLATED;i.external_attr=0o100644<<16;z.writestr(i,b,compresslevel=9)
    with zipfile.ZipFile(out) as z:
        need(z.namelist()==sorted(files) and all(z.read(n)==v for n,v in files.items()),'visual archive verification failed')
    return {'source_sha':sha,'archive_sha256':h(out.read_bytes()),'archive_members':len(files),'mode':m['mode'],'deployable':False}
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('--repo',type=pathlib.Path,required=True);ap.add_argument('--sha',required=True);ap.add_argument('--out',type=pathlib.Path,required=True);ap.add_argument('--private-review-only',action='store_true',required=True)
    a=ap.parse_args();print(json.dumps(build(a.repo,a.sha,a.out),sort_keys=True))
