from pathlib import Path
import sys
p=Path(__file__).resolve().parent
sys.path.extend([str(p.parent/'increment-0213-0214'),str(p.parent)])
from review_bridge import DB
from native_legacy import exercise_legacy
db=DB()
try:
 exercise_legacy(db)
 assert db.execute('SELECT count(*) FROM gramsetu_test_private.profiles').fetchone()[0]==0
 print('PASS isolated 0245 rollback')
finally:db.close()
