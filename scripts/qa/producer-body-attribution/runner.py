"""Classify body read and JSON decode failures in the pinned synthetic fixture."""
import sys
from hashlib import sha256
from pathlib import Path

HERE = Path(__file__).resolve().parent
PARENT = HERE.parent / 'producer-listing-attribution/runner.py'
LABEL_NAMES = tuple('NATIVE_FAILED_'+role+'_'+stage for role in ('PERMISSION','LISTING') for stage in ('BODY_READ','JSON_DECODE'))
OLD = """      const capture = response => {
        // Observe parse failure immediately, then propagate it at the original assertion site.
        const outcome = response.json().then(value => ({value}), error => ({error}));
        return {json: async () => {
          const result = await outcome;
          if ('error' in result) throw result.error;
          return result.value;
        }};
      };
      const [permission,listing]=await Promise.all([
        permissionRead().then(capture), catalogueRead().then(capture), trigger()
      ]);"""
NEW = """      const capture = (bodyFailure, decodeFailure) => response => {
        let stage = bodyFailure;
        const read = async () => {
          const text = await response.text();
          stage = decodeFailure;
          return JSON.parse(text);
        };
        const outcome = read().then(value => ({value}), error => ({error,stage}));
        return {json: async () => {
          const result = await outcome;
          if ('error' in result) {
            console.error('JOINED_DIAG_STAGE '+result.stage);
            throw result.error;
          }
          return result.value;
        }};
      };
      const [permission,listing]=await Promise.all([
        permissionRead().then(capture('NATIVE_FAILED_PERMISSION_BODY_READ','NATIVE_FAILED_PERMISSION_JSON_DECODE')),
        catalogueRead().then(capture('NATIVE_FAILED_LISTING_BODY_READ','NATIVE_FAILED_LISTING_JSON_DECODE')),
        trigger()
      ]);"""
ANCHOR = '    return source[:a]+part+source[b:]\ndef transform_stage6'
INSERT = (f'    old, new = {OLD!r}, {NEW!r}\n'
          '    if part.count(old) != 1: raise ValueError("C11_BROWSER_DRIFT")\n'
          '    part = part.replace(old, new)\n')
MARK = "        ('NATIVE_FAILED_LISTING_JSON_VALUE', 'JOINED_DIAG_STAGE NATIVE_FAILED_LISTING_JSON_VALUE'),"
LABELS = ''.join(f"        ('{s}', 'JOINED_DIAG_STAGE {s}'),\n" for s in LABEL_NAMES)


def prepare():
    raw = PARENT.read_bytes()
    if sha256(raw).hexdigest() != 'a884ecae7a9bcb83aea567d9621a8619b8a50ae002b7d97527b30c2d95168437':
        raise ValueError('C11_PARENT_DRIFT')
    ns = {'__file__':str(PARENT),'__name__':'pinned_c9'}
    exec(compile(raw, '<c9>', 'exec'), ns)
    _, base = ns['prepare']()
    if base.count(ANCHOR) != 1 or base.count(MARK) != 1:
        raise ValueError('C11_COMPOSITION_DRIFT')
    result = base.replace(ANCHOR, INSERT + ANCHOR).replace(MARK, LABELS + MARK)
    if sha256(result.encode()).hexdigest() != 'dc83dcd462c8a016f8faf2a1dfa5d72c9cd438b3c06e6bc22fbaf92bb0db7202':
        raise ValueError('C11_PROGRAM_DRIFT')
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
