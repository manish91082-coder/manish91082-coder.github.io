"""Run the exact C2 composition with independently reviewed fixed diagnostics only."""
import hashlib
import sys
from pathlib import Path

C2 = 'd49bcded3eebe44bebc78651b2fd2eebfa7d8e56ad50cd7351ba070ad6ac323f'
TRANSFORM = 'd1a74ceb25687f330b82c55f08684d13521c561bae4ffee7ef7c8f55e366fa75'
FINAL = '0ca7ac792903b9c2e5597c4e40abdcb5fa52dd8d6a10bbdd0afd7e34d3bdd5c9'


def pinned(path, expected):
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != expected:
        raise ValueError('JOINED_DIAGNOSTIC_COMPOSER_MISMATCH')
    ns = {'__name__': 'reviewed_composer', '__file__': str(path)}
    exec(compile(raw, '<exact-reviewed-composer>', 'exec'), ns)
    return ns


def programs(folder):
    root = folder.parents[2]
    driver = root / 'gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py'
    prior = pinned(folder.parent / 'producer-orders-composer-successor/compose.py', C2)['compose'](driver.read_bytes())
    helper = (folder / 'diagnostics.py').read_text()
    result = pinned(folder / 'transform.py', TRANSFORM)['transform'](prior, helper)
    if hashlib.sha256(result.encode()).hexdigest() != FINAL:
        raise ValueError('JOINED_DIAGNOSTIC_FINAL_MISMATCH')
    return driver, prior, result


def main():
    driver, _, program = programs(Path(__file__).resolve().parent)
    print('JOINED_PHASE_COUNTS: child-output-derived diagnostics only; FULL is not a receipt or proof of rollback.', flush=True)
    sys.argv = [str(driver)]
    sys.path[0] = str(driver.parent)
    exec(compile(program, str(driver), 'exec'), {'__file__': str(driver), '__name__': '__main__', '__package__': None})


if __name__ == '__main__':
    try:
        main()
    except Exception:
        print('JOINED_CALLER_FAILED', flush=True)
        sys.exit(1)
