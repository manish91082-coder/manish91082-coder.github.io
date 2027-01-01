"""Execute existing disposable synthetic fixture only with reviewed grouped markers."""
import sys
from c12_compose import prepare,HERE
if __name__ == '__main__':
    try:
        _, source, _, _, _ = prepare()
        driver = HERE.parents[2] / 'gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py'
        print('JOINED_PHASE_COUNTS: child-output-derived diagnostics only; FULL is not a receipt or proof of rollback.', flush=True)
        sys.argv = [str(driver)]
        sys.path[0] = str(driver.parent)
        exec(compile(source, str(driver), 'exec'), {'__file__':str(driver),'__name__':'__main__','__package__':None})
    except Exception:
        print('JOINED_CALLER_FAILED', flush=True)
        sys.exit(1)
