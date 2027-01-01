from pathlib import Path
import sys
from diagnostic import compose, digest, need
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'producer-request-correlation'))
from runner import prepare

if __name__ == '__main__':
    try:
        program = compose(prepare())
        need(digest(program)=='5f5280a72ced9e2dc9f34594412871df24a81eeaf606a5882f602fc945fc60f6')
        driver = HERE.parents[2] / 'gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py'
        sys.argv = [str(driver)]
        sys.path[0] = str(driver.parent)
        print('JOINED_PHASE_COUNTS: child-output-derived diagnostics only; FULL is not a receipt or proof of rollback.', flush=True)
        exec(compile(program, str(driver), 'exec'), {'__file__':str(driver),'__name__':'__main__','__package__':None})
    except Exception:
        print('JOINED_CALLER_FAILED', flush=True)
        sys.exit(1)
