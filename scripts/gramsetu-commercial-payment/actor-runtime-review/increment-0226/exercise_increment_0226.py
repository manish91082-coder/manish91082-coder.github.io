from pathlib import Path
import sys,os
p=Path(__file__).resolve().parent
sys.path.extend([str(p.parent/'increment-0213-0214'),str(p.parent)])
from review_bridge import DB
from refund_chain import exercise_city_commercial_business_chain
os.environ['GS_PAYMENT_RUNTIME_DIR']=str(p.parent.parent)
for key,name in [('GS_PAYMENT_BUYER_PROOF','payment-buyer-preflight.mjs'),('GS_REFUND_STATUS_PROOF','refund-status-read.mjs'),('GS_REFUND_DISCOVERY_PROOF','refund-status-discovery.mjs')]:os.environ[key]=str(p/name)
db=DB()
try:
 exercise_city_commercial_business_chain(db)
 assert db.execute('SELECT count(*) FROM gramsetu_test_private.profiles').fetchone()[0]==0
 assert db.execute('SELECT count(*) FROM marketplace.orders').fetchone()[0]==0
 print('PASS 0226 independent signed profile fixture rollback')
finally:db.close()
