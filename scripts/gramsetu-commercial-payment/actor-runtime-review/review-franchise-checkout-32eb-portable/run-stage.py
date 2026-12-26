from pathlib import Path
import sys,os,json
from runpy import run_path
p=Path(__file__).parent
source=Path(os.environ['GS_SOURCE_ROOT'])/'scripts/gramsetu-commercial-payment/actor-runtime-review'
sys.path.extend([str(source),str(source/'increment-0213-0214')])
# Same exact reviewed bridge/adapter copied into the owned fixture path only
# for dependency resolution; no source tree changes.
from hashlib import sha256
for name,digest in [('review_bridge.py','dabaedfbf9d497c4d0729d77398b354897afd253f62e10734a4e3c36458fb651'),('0210-local-db-adapter.mjs','30397a3c678e0fbc47abd5693788983213917e05d48196258888461e2d2b6920')]:
 b=(source/name).read_bytes();assert sha256(b).hexdigest()==digest;(p/name).write_bytes(b)
from review_bridge import DB
db=DB()
try:
 if sys.argv[1]=='setup':run_path(str(p/'setup-chain.py'))['exercise_city_commercial_business_chain'](db)
 elif sys.argv[1]=='retail':run_path(str(p/'retail-chain.py'))['exercise_city_commercial_business_chain'](db,json.load(sys.stdin))
 elif sys.argv[1]=='finish-browser':run_path(str(p/'finish-browser.py'))['exercise_city_commercial_business_chain'](db,json.load(sys.stdin))
 else:run_path(str(p/'finish-chain.py'))['exercise_city_commercial_business_chain'](db,json.load(sys.stdin))
finally:db.close()
