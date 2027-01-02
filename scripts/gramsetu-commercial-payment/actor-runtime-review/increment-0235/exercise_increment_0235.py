from pathlib import Path
import sys
p=Path(__file__).resolve().parent
sys.path.extend([str(p.parent/'increment-0213-0214'),str(p.parent)])
from review_bridge import DB
from native_address import exercise_address
db=DB()
try:
 exercise_address(db)
 for t in ['gramsetu_test_private.profiles','gramsetu_address_read_private.keys','marketplace.customer_addresses','marketplace.orders']:
  assert db.execute('SELECT count(*) FROM '+t).fetchone()[0]==0
 print('PASS isolated 0235 owner summary fixture rollback')
finally:db.close()
