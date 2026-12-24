from pathlib import Path
import sys
p=Path(__file__).resolve().parent
sys.path.append(str(p.parent/'increment-0213-0214'));sys.path.append(str(p.parent))
from review_bridge import DB
from refund_chain import exercise_city_commercial_business_chain
from gramsetu_city_commercial_franchise_owned_retail_test import exercise_city_commercial_franchise_owned_retail
db=DB()
try:
 exercise_city_commercial_business_chain(db)
 assert db.execute('SELECT gramsetu_payment_buyer_private.reviewed_wiring()').fetchone()[0] is False
 assert db.execute('SELECT gramsetu_refund_read_private.reviewed_wiring()').fetchone()[0] is False
 assert db.execute('SELECT count(*) FROM gramsetu_refund_read_private.binding').fetchone()[0]==0
 exercise_city_commercial_franchise_owned_retail(db)
 assert db.execute('SELECT gramsetu_ops_private.reviewed_wiring()').fetchone()[0] is False
 assert db.execute('SELECT count(*) FROM marketplace.orders').fetchone()[0]==0
 print('PASS 0215–0217 increment fixtures rollback; no staged actor, money or order records')
finally:db.close()
