from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from legacy_cod import exercise_legacy_cod
from review_bridge import DB
db=DB()
try:exercise_legacy_cod(db)
finally:db.close()
