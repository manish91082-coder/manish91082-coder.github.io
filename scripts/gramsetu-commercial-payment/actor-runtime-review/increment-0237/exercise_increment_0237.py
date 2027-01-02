from pathlib import Path
import sys
p=Path(__file__).resolve().parent
sys.path.extend([str(p.parent/'increment-0213-0214'),str(p.parent)])
from review_bridge import DB
from native_wishlist import exercise_wishlist
db=DB()
try:
 exercise_wishlist(db)
 for t in ['marketplace.orders', 'gramsetu_test_private.profiles', 'gramsetu_wishlist_private.saved', 'gramsetu_wishlist_private.requests']:
  assert db.execute('SELECT count(*) FROM '+t).fetchone()[0]==0
 print('PASS isolated 0237 fixture rollback')
finally:db.close()
