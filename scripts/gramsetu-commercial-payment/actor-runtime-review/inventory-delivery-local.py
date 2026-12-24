from review_bridge import DB
from test_inbound import exercise_inbound
from gramsetu_city_commercial_delivery_admission_test import exercise_city_commercial_delivery_admission
db=DB()
try:
 assert db.execute("SELECT current_database()").fetchone()[0]=='gramsetu_stock_test_918273645abc'
 assert db.execute("SELECT gramsetu_ops_private.reviewed_wiring()").fetchone()[0] is False
 with db.transaction(force_rollback=True):exercise_city_commercial_delivery_admission(db,run_browser=False)
 with db.transaction(force_rollback=True):exercise_inbound(db)
 assert db.execute("SELECT count(*) FROM marketplace.orders").fetchone()[0]==0
 assert db.execute("SELECT count(*) FROM marketplace.payments").fetchone()[0]==0
 assert db.execute("SELECT count(*) FROM marketplace.inventory_lots").fetchone()[0]==0
 print('PASS combined disposable delivery/stock regressions rolled back; no live records')
finally:db.close()
