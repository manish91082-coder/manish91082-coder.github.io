# Reuse exact prior browse fixture; the origin 0224 fixture differs by one import.
from pathlib import Path
import sys
p=Path(__file__).resolve().parent
for name in ['increment-0221','increment-0219','increment-0215-0217','increment-0213-0214']:sys.path.append(str(p.parent/name))
sys.path.append(str(p.parent))
from review_bridge import DB
import test_guest_native
sys.modules['test_collection_page']=test_guest_native
from browse_fixture import exercise_city_commercial_franchise_owned_retail as browse
db=DB()
try:
 browse(db)
 print('PASS 0224 exact native guest fixture complete; disposable outer fixture rollback, separate session closed')
finally:db.close()
