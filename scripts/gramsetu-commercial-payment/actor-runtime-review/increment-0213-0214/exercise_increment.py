# Local disposable adapter only; direct canonical SQL fixtures, no network/provider.
from pathlib import Path
import sys
sys.path.append(str(Path(__file__).resolve().parent.parent))
from review_bridge import DB
from payment_chain import exercise_city_commercial_business_chain
from gramsetu_city_commercial_franchise_owned_retail_test import exercise_city_commercial_franchise_owned_retail
db=DB()
try:
 exercise_city_commercial_business_chain(db)
 assert db.execute('SELECT gramsetu_payment_buyer_private.reviewed_wiring()').fetchone()[0] is False
 assert db.execute('SELECT count(*) FROM gramsetu_payment_buyer_private.binding').fetchone()[0]==0
 exercise_city_commercial_franchise_owned_retail(db)
 assert db.execute('SELECT gramsetu_ops_private.reviewed_wiring()').fetchone()[0] is False
 assert db.execute('SELECT count(*) FROM marketplace.orders').fetchone()[0]==0
 print('PASS 0213/0214 isolated fixture overlay rollback; no staged records')
finally:db.close()
