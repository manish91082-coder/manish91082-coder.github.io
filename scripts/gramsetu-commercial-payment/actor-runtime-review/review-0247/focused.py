from pathlib import Path
import sys
p=Path(__file__).resolve().parent.parent
sys.path.insert(1,str(p))
for path in (p/'increment-0219',p/'increment-0215-0217',p/'increment-0213-0214',p):sys.path.append(str(path))
from review_bridge import DB
from gramsetu_city_commercial_franchise_owned_retail_test import exercise_city_commercial_franchise_owned_retail
db=DB()
try:
 assert db.execute('SELECT current_database()').fetchone()[0]=='gramsetu_stock_test_918273645abc'
 assert db.execute('SELECT count(*) FROM marketplace.orders').fetchone()[0]==0
 exercise_city_commercial_franchise_owned_retail(db)
 assert db.execute('SELECT count(*) FROM marketplace.orders').fetchone()[0]==0
 assert db.execute('SELECT count(*) FROM marketplace.city_commercial_home_recovery_events').fetchone()[0]==0
 print('PASS focused exact schema fixture rollback, no orders or recovery events')
finally:db.close()
