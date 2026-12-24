from pathlib import Path
import sys
p=Path(__file__).resolve().parent
sys.path.extend([str(p.parent/'increment-0213-0214'),str(p.parent)])
from review_bridge import DB
from native_focused import exercise_preview
db=DB()
try:
 exercise_preview(db)
 for t in ['marketplace.orders', 'gramsetu_test_private.profiles', 'gramsetu_ops_health_private.assignments']:
  assert db.execute('SELECT count(*) FROM '+t).fetchone()[0]==0
 print('PASS isolated 0236 fixture rollback')
finally:db.close()
