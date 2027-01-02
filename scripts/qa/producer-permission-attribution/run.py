"""Run the reviewed permission-attribution program in the existing fixture context."""
from hashlib import sha256
from pathlib import Path
import sys

COMPOSER = '02e1960e84abac679628b68d8580542547c6cdb23a9ab349c408243c6585ab84'
PROGRAM = '4610091824d3d0f89ce58ae062e875254a8fae59939494c61ec467bfb1aa3154'


def prepare():
    folder = Path(__file__).resolve().parent
    path = folder / 'compose.py'
    raw = path.read_bytes()
    if sha256(raw).hexdigest() != COMPOSER:
        raise ValueError('C8_COMPOSER_DRIFT')
    ns = {'__file__': str(path), '__name__': 'reviewed_composer'}
    exec(compile(raw, '<pinned-c8>', 'exec'), ns)
    _, source, _ = ns['compose']()
    if sha256(source.encode()).hexdigest() != PROGRAM:
        raise ValueError('C8_PROGRAM_DRIFT')
    driver = folder.parents[2] / 'gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py'
    return driver, compile(source, str(driver), 'exec')


if __name__ == '__main__':
    try:
        driver, program = prepare()
        print('JOINED_PHASE_COUNTS: child-output-derived diagnostics only; FULL is not a receipt or proof of rollback.', flush=True)
        sys.argv = [str(driver)]
        sys.path[0] = str(driver.parent)
        exec(program, {'__file__':str(driver),'__name__':'__main__','__package__':None})
    except Exception:
        print('JOINED_CALLER_FAILED', flush=True)
        sys.exit(1)
