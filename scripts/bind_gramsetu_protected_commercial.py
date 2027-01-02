"""Build a separate protected TEST packet from a verified closed source packet.
No deployment, credentials, production flag or live payment capability."""
from hashlib import sha256
from pathlib import Path
from shutil import copyfile
from urllib.parse import urlparse
import json,re
from package_gramsetu_city_commercial import FILES,SDK,NOTICE
HEX=re.compile(r'^[a-f0-9]{64}$')
SHA=re.compile(r'^[a-f0-9]{40}$')
def bind(closed,out,public,artifacts,*,expected_manifest_sha,approved_test=False):
    if approved_test is not True or out.exists():raise ValueError('separate protected reviewed test required')
    source=closed/'commercial-packet.json'
    if sha256(source.read_bytes()).hexdigest()!=expected_manifest_sha:raise ValueError('closed packet manifest mismatch')
    m=json.loads(source.read_text())
    if m.get('mode')!='CLOSED' or m.get('production_ready') is not False or m.get('server_runtime_included') is not False or not SHA.fullmatch(m.get('source_sha','')):raise ValueError('closed source invalid')
    if set(m['files'])!=set((*FILES,'index.html',SDK,NOTICE)):raise ValueError('closed allowlist mismatch')
    root=closed/'gramsetu/marketplace'
    for n,h in m['files'].items():
        if not HEX.fullmatch(h) or (root/n).is_symlink() or sha256((root/n).read_bytes()).hexdigest()!=h:raise ValueError('packet source tamper')
    if set(public)!= {'origin','authMode','authUrl','anonymousAuthUrl','dataApiUrl','approvedArtifactHashes','enrollmentArtifacts','offerArtifacts','supplyArtifacts'}:raise ValueError('public binding may not contain secrets or flags')
    origin=public['origin'];u=urlparse(origin)
    if u.scheme!='https' or not u.hostname or u.path or u.params or u.query or u.fragment or u.username or u.password:raise ValueError('exact https origin required')
    def neon(v,service,path):
        u=urlparse(v)
        if u.scheme!='https' or not re.fullmatch(r'ep-[a-z0-9-]+\.'+service+r'\.(?:c-[0-9]+\.)?[a-z0-9-]+\.aws\.neon\.tech',u.hostname or '') or not re.fullmatch(r'/[a-zA-Z0-9_-]+/'+path,u.path) or u.username or u.password or u.port or u.query or u.fragment:raise ValueError('exact separate Neon endpoint required')
    if public['authMode']!='same_origin' or public['authUrl']!=origin+'/api/gramsetu/auth':raise ValueError('verified same-origin proxy only')
    neon(public['anonymousAuthUrl'],'neonauth','auth');neon(public['dataApiUrl'],'apirest','rest/v1')
    if urlparse(public['anonymousAuthUrl']).hostname.replace('.neonauth.','.',1)!=urlparse(public['dataApiUrl']).hostname.replace('.apirest.','.',1) or urlparse(public['anonymousAuthUrl']).path.split('/')[1]!=urlparse(public['dataApiUrl']).path.split('/')[1]:raise ValueError('branch mismatch')
    hs=public['approvedArtifactHashes']
    if not isinstance(hs,list) or len(hs)>500 or len(hs)!=len(set(hs)) or any(not HEX.fullmatch(h) for h in hs) or set(hs)!=set(artifacts):raise ValueError('approved artifact allowlist mismatch')
    for h,p in artifacts.items():
        if p.is_symlink() or not p.is_file() or p.stat().st_size>256000 or sha256(p.read_bytes()).hexdigest()!=h or not p.read_text(encoding='utf8').strip():raise ValueError('approved public text invalid')
    # validate nested public lookup shapes; no arbitrary URL/secret in content
    uid=re.compile(r'^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$')
    for kind,keys in [('enrollmentArtifacts',{'role','termsVersion','privacyVersion','termsSha','privacySha'}),('offerArtifacts',{'revision','sha256'}),('supplyArtifacts',{'sha256'})]:
        mapping=public[kind]
        if not isinstance(mapping,dict) or len(mapping)>500:raise ValueError('lookup invalid')
        for k,v in mapping.items():
            if not uid.fullmatch(k) or not isinstance(v,dict) or set(v)!=keys:raise ValueError('lookup shape')
            for key,val in v.items():
                if key in {'sha256','termsSha','privacySha'} and val not in hs:raise ValueError('artifact reference unapproved')
                if key=='revision' and (not isinstance(val,int) or isinstance(val,bool) or not 1<=val<=1000000):raise ValueError('revision invalid')
                if key=='role' and val not in {'BUYER','PRODUCER','SELLER','FRANCHISE','DISTRIBUTOR','DELIVERY'}:raise ValueError('role invalid')
                if key.endswith('Version') and (not isinstance(val,str) or not re.fullmatch(r'[A-Za-z0-9_.-]{1,100}',val)):raise ValueError('version invalid')
    target=out/'gramsetu/marketplace';target.mkdir(parents=True)
    for n in m['files']:copyfile(root/n,target/n)
    cfg=dict(public,enabled=True,mode='test',sourceSha=m['source_sha'],enrollment='managed',paymentEnabled=False,passwordResetEnabled=False,pickupReauthEnabled=False,privateEvidenceEnabled=False,batchBagEnabled=False,publicMediaEnabled=False,homeTestEnabled=False,supportEnabled=False,membershipDocumentsEnabled=False,posTestReviewEnabled=False,homeAftercareTestEnabled=False,privateEvidenceIntakeEnabled=False,centerCashTestEnabled=False,opsHealthEnabled=False,catalogueImportEnabled=False,enrollmentReviewEnabled=False,customerReceiptsEnabled=False,fiscalQaEnabled=False,externalFiscalEnabled=False)
    (target/'city-commercial-build.js').write_text('export const CITY_COMMERCIAL_BUILD = '+json.dumps(cfg,sort_keys=True,separators=(',',':'))+';\n')
    for h,p in artifacts.items():
        f=target/'commercial-artifacts'/f'{h}.txt';f.parent.mkdir(exist_ok=True);copyfile(p,f)
    files={str(f.relative_to(target)):sha256(f.read_bytes()).hexdigest() for f in target.rglob('*') if f.is_file()}
    final={'mode':'PROTECTED_TEST','source_sha':m['source_sha'],'production_ready':False,'server_runtime_included':False,'origin':origin,'files':files}
    (out/'commercial-packet.json').write_text(json.dumps(final,indent=2)+'\n')
    return final
