"""Static negative import closure regression. No DB connection or socket."""
import argparse, runpy
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--source-root',type=Path,required=True);a=p.parse_args()
ns=runpy.run_path(str(Path(__file__).with_name('native-contention.py')))
plan,fixtures=ns['prepare_source'](a.source_root.resolve());assert len(plan)==176 and len(fixtures)==10
validate=ns['validate_fixture_imports']
for missing in ('gramsetu_city_commercial_public_disclosure_test','gramsetu_city_commercial_live_receipt_readback_test','gramsetu_city_commercial_home_release_test','gramsetu_city_commercial_ops_health_test'):
 changed=dict(fixtures);changed.pop(missing);changed['unused_placeholder']='pass\n'
 try:validate(changed)
 except AssertionError as e:assert missing in str(e),(missing,e)
 else:raise AssertionError('missing transitive import not detected '+missing)
for injection in ('    from gramsetu_unpinned import anything\n','    import gramsetu_unpinned\n','    from .anything import anything\n','    __import__("gramsetu_unpinned")\n'):
 changed=dict(fixtures);changed['franchise_prepared']+='\ndef fixture_negative():\n'+injection
 try:validate(changed)
 except AssertionError:pass
 else:raise AssertionError('nested import escape accepted')
print('PASS four missing exact helper regressions and four nested import escape negatives; no native PG')
