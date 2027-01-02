from pathlib import Path
import sys
p=Path(__file__).resolve().parent
sys.path.extend([str(p.parent/'increment-0213-0214'),str(p.parent)])
from review_bridge import DB
from native_system import exercise_preview
db=DB()
try:
 exercise_preview(db)
 assert db.execute('SELECT count(*) FROM gramsetu_test_private.profiles').fetchone()[0]==0
 print('PASS isolated 0243 rollback')
finally:db.close()
