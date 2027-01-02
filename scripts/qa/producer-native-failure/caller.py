"""Compose the pinned C6 program with fixed synchronous failure attribution."""
import hashlib
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
PRIOR = HERE.parent / 'producer-orders-reload-readback-diagnostics-successor'
OPS = (
    ('PERMISSION_JSON_VALUE', 'const p=(await permission.json()).value;'),
    ('LISTING_JSON_VALUE', 'const rows=(await listing.json()).value;'),
    ('DRAFT_ID', 'assert.equal(p.draft_id,cat.draft);'),
    ('CONFIRM_PERMISSION', 'assert.equal(p.can_producer_confirm,true);'),
    ('FILTER_ROWS', 'const own=rows.filter(x=>x.draft_id===cat.draft);'),
    ('ROW_COUNT', 'assert.equal(rows.length,1);'),
    ('OWN_COUNT', 'assert.equal(own.length,1);'),
    ('CONSENT', 'assert.equal(own[0].producer_confirmed,true);'),
)


def edit(text, old, new):
    if text.count(old) != 1:
        raise ValueError('NATIVE_DIAGNOSTIC_SOURCE_DRIFT')
    return text.replace(old, new)


def browser_edits():
    edits = []
    for index, (label, statement) in enumerate(OPS):
        line = '      ' + statement + '\n'
        prefix = '      let nativeFailure;\n      try {\n' if index == 0 else ''
        suffix = ''
        if index == len(OPS) - 1:
            suffix = "      } catch (error) { console.error('JOINED_DIAG_STAGE '+nativeFailure); throw error; }\n"
        edits.append((line, prefix + "      nativeFailure='NATIVE_FAILED_" + label + "';\n" + line + suffix))
    return edits


def program():
    path = PRIOR / 'caller.py'
    if hashlib.sha256(path.read_bytes()).hexdigest() != '71e5d894b388c425bbe39144a925c5db370d29fe7d0707f987e229520a2ba71d':
        raise ValueError('NATIVE_DIAGNOSTIC_PARENT_DRIFT')
    namespace = {'__file__': str(path), '__name__': 'prior_caller'}
    exec(compile(path.read_bytes(), str(path), 'exec'), namespace)
    driver, *_, base = namespace['programs'](PRIOR)
    anchor = '    return source[:a]+part+source[b:]\ndef transform_stage6'
    addition = '    for old,new in ' + repr(browser_edits()) + ':\n        if part.count(old)!=1: raise ValueError("NATIVE_DIAGNOSTIC_SOURCE_DRIFT")\n        part=part.replace(old,new)\n'
    marker = "        ('PRODUCER_ORDERS_SECOND_WIDTH_RELOAD_PERMISSION_PARSED', 'JOINED_DIAG_STAGE PRODUCER_ORDERS_SECOND_WIDTH_RELOAD_PERMISSION_PARSED'),"
    labels = ''.join("        ('NATIVE_FAILED_"+k+"', 'JOINED_DIAG_STAGE NATIVE_FAILED_"+k+"'),\n" for k, _ in OPS)
    changes = [(anchor, addition + anchor), (marker, labels + marker)]
    result = base
    for old, new in changes:
        result = edit(result, old, new)
    return driver, base, result, changes


if __name__ == '__main__':
    try:
        driver, _, source, _ = program()
        print('JOINED_PHASE_COUNTS: child-output-derived diagnostics only; FULL is not a receipt or proof of rollback.', flush=True)
        sys.argv = [str(driver)]
        sys.path[0] = str(driver.parent)
        exec(compile(source, str(driver), 'exec'), {'__name__':'__main__','__file__':str(driver),'__package__':None})
    except Exception:
        print('JOINED_CALLER_FAILED', flush=True)
        sys.exit(1)
