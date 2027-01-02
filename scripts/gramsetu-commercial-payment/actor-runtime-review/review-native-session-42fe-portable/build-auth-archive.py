"""Deterministic local auth-only review archive, no deployment or secrets."""
from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile,ZipInfo,ZIP_DEFLATED
import json
ROOT=Path(__file__).resolve().parent
P=ROOT/'package'
NAMES=['index.mjs','native-auth-manifest.json','scripts/gramsetu-commercial-payment/auth-proxy.mjs','scripts/gramsetu-commercial-payment/neon-auth.mjs']
assert sorted(str(x.relative_to(P)) for x in P.rglob('*') if x.is_file())==sorted(NAMES)
manifest=json.loads((P/'native-auth-manifest.json').read_bytes());assert manifest['sourceSha']=='42fe9a7e0f7aba25906228b8c396cca9806e92d8' and manifest['sourceTree']=='427a4ad507f931b20937306719b7423dc8a25542'
assert set(manifest['files'])==set(NAMES)-{'native-auth-manifest.json'}
assert all(sha256((P/n).read_bytes()).hexdigest()==h for n,h in manifest['files'].items())
out=ROOT/'native-auth-only-42fe.zip'
with ZipFile(out,'w',compression=ZIP_DEFLATED,compresslevel=9) as z:
 for n in NAMES:
  info=ZipInfo(n,(1980,1,1,0,0,0));info.create_system=3;info.external_attr=0o100644<<16;info.compress_type=ZIP_DEFLATED;z.writestr(info,(P/n).read_bytes(),compress_type=ZIP_DEFLATED,compresslevel=9)
with ZipFile(out) as z:
 assert z.namelist()==NAMES and z.testzip() is None and all(z.read(n)==(P/n).read_bytes() for n in NAMES)
print('PASS exact four-member deterministic auth-only review archive',sha256(out.read_bytes()).hexdigest())
