from pathlib import Path
import sys
from diagnostic import compose, digest, need
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'producer-request-correlation'))
from runner import prepare


def refine_listing(program):
    need(digest(program) == '5f5280a72ced9e2dc9f34594412871df24a81eeaf606a5882f602fc945fc60f6')
    old = "if(outcome&&'error' in outcome)gateFailure(name,'CAPTURED_BODY_OR_DECODE');"
    new = '''if(outcome&&'error' in outcome){
            if(name==='listing' && firstReload){
              const label = outcome.stage==='NATIVE_FAILED_LISTING_BODY_READ' ? 'PRODUCER_GATE_LISTING_CAPTURED_BODY_READ'
                : outcome.stage==='NATIVE_FAILED_LISTING_JSON_DECODE' ? 'PRODUCER_GATE_LISTING_CAPTURED_JSON_DECODE'
                : 'PRODUCER_GATE_LISTING_CAPTURED_UNKNOWN';
              try { console.error('JOINED_DIAG_STAGE '+label); } catch { /* observation only */ }
            } else gateFailure(name,'CAPTURED_BODY_OR_DECODE');
          }'''
    anchor = '    return source[:a]+part+source[b:]\ndef transform_stage6'
    summary = "        ('PRODUCER_BOUNDARY',"
    need(program.count(anchor) == program.count(summary) == 1)
    transform = (f"    if part.count({old!r}) != 1: raise ValueError('LISTING_STAGE_DRIFT')\n"
                 f"    part = part.replace({old!r}, {new!r}, 1)\n")
    labels = ['PRODUCER_GATE_LISTING_CAPTURED_' + s for s in ('BODY_READ', 'JSON_DECODE', 'UNKNOWN')]
    rows = ''.join(f"        ({label!r}, {'JOINED_DIAG_STAGE '+label!r}),\n" for label in labels)
    return program.replace(anchor, transform + anchor).replace(summary, rows + summary)


NAV_LABEL = 'BOUNDARY_OUTSIDER_NAVIGATION_RETURNED'
NAV_LINE = "      try { console.error('JOINED_DIAG_STAGE " + NAV_LABEL + "'); } catch { /* observation only */ }\n"

def observe_navigation(program):
    need(digest(program) == '2b53755846e4bd338345db94647b2458c5d01fcc10a76941a8f8066c776ffae8')
    anchor = '    return source[:a]+part+source[b:]\ndef transform_stage6'
    summary = "        ('PRODUCER_BOUNDARY',"
    old = "      await go(route);\n      const closed=panel.getByRole("
    new = old.replace('      const closed=', NAV_LINE + '      const closed=')
    need(program.count(anchor) == program.count(summary) == 1)
    transform = ("    browser = source[:a]+part+source[b:]\n"
                 f"    if browser.count({old!r}) != 1: raise ValueError('NAVIGATION_SITE_DRIFT')\n"
                 f"    return browser.replace({old!r}, {new!r}, 1)\ndef transform_stage6")
    row = f"        ({NAV_LABEL!r}, {'JOINED_DIAG_STAGE '+NAV_LABEL!r}),\n"
    return program.replace(anchor, transform).replace(summary, row + summary)

if __name__ == '__main__':
    try:
        program = compose(prepare())
        need(digest(program)=='5f5280a72ced9e2dc9f34594412871df24a81eeaf606a5882f602fc945fc60f6')
        program = observe_navigation(refine_listing(program))
        driver = HERE.parents[2] / 'gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py'
        sys.argv = [str(driver)]
        sys.path[0] = str(driver.parent)
        print('JOINED_PHASE_COUNTS: child-output-derived diagnostics only; FULL is not a receipt or proof of rollback.', flush=True)
        exec(compile(program, str(driver), 'exec'), {'__file__':str(driver),'__name__':'__main__','__package__':None})
    except Exception:
        print('JOINED_CALLER_FAILED', flush=True)
        sys.exit(1)
