from pathlib import Path
import sys
p=Path(__file__).resolve().parent
sys.path.extend([str(p.parent/'increment-0213-0214'),str(p.parent)])
from review_bridge import DB
from native_media import exercise_media
db=DB()
try:
 exercise_media(db)
 for t in ['marketplace.orders', 'gramsetu_test_private.profiles', 'gramsetu_media_review_private.keys']:
  assert db.execute('SELECT count(*) FROM '+t).fetchone()[0]==0
 print('PASS isolated 0239 fixture rollback')
finally:db.close()
