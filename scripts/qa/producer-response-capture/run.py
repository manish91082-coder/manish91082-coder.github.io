"""Capture matched response bodies while the UI trigger is still in flight."""
from hashlib import sha256
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
PARENT = HERE.parent / 'producer-permission-attribution/compose.py'
OLD = '      const [permission,listing]=await Promise.all([permissionRead(),catalogueRead(),trigger()]);'
NEW = """      const capture = response => {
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
ANCHOR = '    return source[:a]+part+source[b:]\ndef transform_stage6'
INSERT = (f'    old, new = {OLD!r}, {NEW!r}\n'
          '    if part.count(old) != 1: raise ValueError("C9_BROWSER_DRIFT")\n'
          '    part = part.replace(old, new)\n')


def prepare():
    raw = PARENT.read_bytes()
    if sha256(raw).hexdigest() != '02e1960e84abac679628b68d8580542547c6cdb23a9ab349c408243c6585ab84':
        raise ValueError('C9_PARENT_DRIFT')
    ns = {'__file__': str(PARENT), '__name__': 'pinned_c8'}
    exec(compile(raw, '<c8>', 'exec'), ns)
    _, prior, _ = ns['compose']()
    if sha256(prior.encode()).hexdigest() != '4610091824d3d0f89ce58ae062e875254a8fae59939494c61ec467bfb1aa3154' or prior.count(ANCHOR) != 1:
        raise ValueError('C9_PROGRAM_DRIFT')
    result = prior.replace(ANCHOR, INSERT + ANCHOR)
    if sha256(result.encode()).hexdigest() != 'cbcd7f1e566ea6fa2b38eaf332a4e5de283a79ad14766a99b9158c56abd83378':
        raise ValueError('C9_COMPOSITION_DRIFT')
    return prior, result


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
