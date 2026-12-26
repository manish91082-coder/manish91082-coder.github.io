from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from review_bridge import DB
from runpy import run_path
exercise_city_commercial_pickup_batch=run_path(str(Path(__file__).with_name("0246-fixture.py")))["exercise_city_commercial_pickup_batch"]
b=DB()
try:
 exercise_city_commercial_pickup_batch(b)
 for t in ['marketplace.orders','marketplace.stock_reservations','marketplace.payments','marketplace.city_commercial_pickup_batches','gramsetu_test_private.profiles','gramsetu_decline_private.grants','gramsetu_decline_private.decisions']:
  assert b.execute('SELECT count(*) FROM '+t).fetchone()[0]==0,t
 print('PASS E05 exact fixture complete rollback; no signed profiles activated')
finally:b.close()
