"""Split the cached listing read and envelope access in the exact C9 fixture."""
import sys
from hashlib import sha256
from pathlib import Path

HERE = Path(__file__).resolve().parent
PARENT = HERE.parent / 'producer-response-capture/run.py'
READ = 'NATIVE_FAILED_LISTING_JSON_READ'
VALUE = 'NATIVE_FAILED_LISTING_ENVELOPE_VALUE'
OLD = "      nativeFailure='NATIVE_FAILED_LISTING_JSON_VALUE';\n      const rows=(await listing.json()).value;\n"
NEW = (f"      nativeFailure='{READ}';\n      const listingEnvelope=await listing.json();\n"
       f"      nativeFailure='{VALUE}';\n      const rows=listingEnvelope.value;\n")
ANCHOR = '    return source[:a]+part+source[b:]\ndef transform_stage6'
INSERT = (f'    old, new = {OLD!r}, {NEW!r}\n'
          '    if part.count(old) != 1: raise ValueError("C10_BROWSER_DRIFT")\n'
          '    part = part.replace(old, new)\n')
MARK = "        ('NATIVE_FAILED_LISTING_JSON_VALUE', 'JOINED_DIAG_STAGE NATIVE_FAILED_LISTING_JSON_VALUE'),"
LABELS = ''.join(f"        ('{s}', 'JOINED_DIAG_STAGE {s}'),\n" for s in (READ, VALUE))


def prepare():
    raw = PARENT.read_bytes()
    if sha256(raw).hexdigest() != '90d1841d5952b6e6b05b3c15838d15e6c21d4cd0e953d52f12ec3efd7808e56e':
        raise ValueError('C10_PARENT_DRIFT')
    ns = {'__file__':str(PARENT),'__name__':'pinned_c9'}
    exec(compile(raw, '<c9>', 'exec'), ns)
    _, base = ns['prepare']()
    if base.count(ANCHOR) != 1 or base.count(MARK) != 1:
        raise ValueError('C10_COMPOSITION_DRIFT')
    result = base.replace(ANCHOR, INSERT + ANCHOR).replace(MARK, LABELS + MARK)
    if sha256(result.encode()).hexdigest() != '369066f8a1d05cebbdf48cc3d7a41b24b2d7a51099da3b37e636082bc9609ba4':
        raise ValueError('C10_PROGRAM_DRIFT')
    return base, result

if __name__ == '__main__':
    try:
        _, source = prepare()
        driver = HERE.parents[2] / 'gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py'
        print('JOINED_PHASE_COUNTS: child-output-derived diagnostics only; FULL is not a receipt or proof of rollback.', flush=True)
        sys.argv = [str(driver)]
        sys.path[0] = str(driver.parent)
        exec(compile(source, str(driver), 'exec'), {'__file__':str(driver),'__name__':'__main__','__package__':None})
    except Exception:
        print('JOINED_CALLER_FAILED', flush=True)
        sys.exit(1)
