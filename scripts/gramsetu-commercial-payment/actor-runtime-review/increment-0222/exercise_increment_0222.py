from pathlib import Path
import sys
p=Path(__file__).resolve().parent
for name in ['increment-0221','increment-0219','increment-0215-0217','increment-0213-0214']:sys.path.append(str(p.parent/name))
sys.path.append(str(p.parent))
from review_bridge import DB
from discovery_chain import exercise_city_commercial_business_chain
from gramsetu_city_commercial_franchise_owned_retail_test import exercise_city_commercial_franchise_owned_retail
from browse_fixture import exercise_city_commercial_franchise_owned_retail as browse
db=DB()
try:
 exercise_city_commercial_business_chain(db)
 assert db.execute('SELECT gramsetu_payment_buyer_private.reviewed_wiring()').fetchone()[0] is False
 assert db.execute('SELECT gramsetu_refund_read_private.reviewed_wiring()').fetchone()[0] is False
 assert db.execute('SELECT gramsetu_refund_discovery_private.reviewed_wiring()').fetchone()[0] is False
 assert db.execute('SELECT count(*) FROM gramsetu_refund_discovery_private.binding').fetchone()[0]==0
 assert db.execute('SELECT count(*) FROM gramsetu_refund_read_private.binding').fetchone()[0]==0
 browse(db)
 exercise_city_commercial_franchise_owned_retail(db)
 assert db.execute('SELECT gramsetu_ops_private.reviewed_wiring()').fetchone()[0] is False
 assert db.execute('SELECT count(*) FROM marketplace.orders').fetchone()[0]==0
 assert db.execute('SELECT count(*) FROM marketplace.city_commercial_home_recovery_events').fetchone()[0]==0
 print('PASS 0221/0222 and prior home/cash/payment synthetic fixtures rollback; no staged order, return, money or recovery events')
finally:db.close()
