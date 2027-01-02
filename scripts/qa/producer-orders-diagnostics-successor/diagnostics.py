"""Fixed output-only diagnostics for a disposable synthetic child failure.
Does not print, persist, or interpolate any child-provided text.
"""

def summarize(lines):
    import re
    markers = (
        ('POST_DOCS_START', 'JOINED_DIAG_STAGE POST_DOCS_START'),
        ('DELIVERY_REVOKE_READBACK', 'JOINED_DIAG_STAGE DELIVERY_REVOKE_READBACK'),
        ('ROLE_MISMATCH_DONE', 'JOINED_DIAG_STAGE ROLE_MISMATCH_DONE'),
        ('STALE_SESSION_DONE', 'JOINED_DIAG_STAGE STALE_SESSION_DONE'),
        ('OUTSIDER_LOGIN_START', 'JOINED_DIAG_STAGE OUTSIDER_LOGIN_START'),
        ('OUTSIDER_DOCUMENT_DENIAL', 'JOINED_DIAG_STAGE OUTSIDER_DOCUMENT_DENIAL'),
        ('CATALOGUE_SETUP', 'PASS joined exact browser-enrolled actor activation IDs and newly generated seller/producer sites (no preseeded listing/stock)'),
        ('SELLER_AUTHOR', 'PASS joined same enrolled seller author browser'),
        ('SELLER_ADD_390', 'PASS grouped catalogue readback /workspace/seller/add-product 390'),
        ('SELLER_ADD_1440', 'PASS grouped catalogue readback /workspace/seller/add-product 1440'),
        ('SELLER_PRODUCTS_390', 'PASS grouped catalogue readback /workspace/seller/products 390'),
        ('SELLER_PRODUCTS_1440', 'PASS grouped catalogue readback /workspace/seller/products 1440'),
        ('PRODUCER_CONSENT', 'PASS joined same enrolled producer consent browser'),
        ('PRODUCER_PRODUCTS_390', 'PASS grouped catalogue readback /workspace/producer/products 390'),
        ('PRODUCER_PRODUCTS_1440', 'PASS grouped catalogue readback /workspace/producer/products 1440'),
        ('PRODUCER_ORDERS_390', 'PASS original producer supply consent readback 390'),
        ('PRODUCER_ORDERS_1440', 'PASS original producer supply consent readback 1440'),
        ('PRODUCER_BOUNDARY', 'PASS original producer supply consent foreign and signed-out boundary'),
        ('VERIFIER', 'PASS joined independent verifier browser'),
        ('OPS_PUBLICATION', 'PASS joined independent ops publication browser'),
        ('OPS_CATALOGUE_390', 'PASS original Ops published catalogue readback /workspace/ops/catalogue 390'),
        ('OPS_CATALOGUE_1440', 'PASS original Ops published catalogue readback /workspace/ops/catalogue 1440'),
        ('SELLER_STOCK_FOREIGN_DENIAL', 'PASS joined same enrolled seller stock and foreign denial browser'),
        ('CATALOGUE_NATIVE_STOCK', 'PASS joined same browser-enrolled seller/producer SKU, 4 quarantined, independent 3 accepted/1 held, exact replay and foreign denial'),
        ('CATALOGUE_NATIVE_JOINED', 'PASS one same-identity joined browser registration to catalogue/publish/stock, no sale or commerce'),
    )
    lookup = {literal: code for code, literal in markers}
    count = {code: 0 for code, _ in markers}
    errors = set()
    py = re.compile(r'^(AssertionError|TimeoutError|ValueError|TypeError|ReferenceError|SyntaxError|CalledProcessError|RuntimeError|KeyError|IndexError|ConnectionError|BrokenPipeError|OperationalError|DatabaseError)(?::|$)')
    limit = 30000
    for line in lines[:limit]:
        if not isinstance(line, str) or len(line) > 4096:
            continue
        clean = line.strip()
        code = lookup.get(clean)
        if code is not None:
            count[code] = min(count[code] + 1, 2)
        browser_error = re.fullmatch(r'JOINED_DIAG_CHILD_ERROR (AssertionError|TimeoutError|TypeError|ReferenceError|SyntaxError|RangeError|Error|UNKNOWN)', clean)
        if browser_error:
            errors.add('BROWSER_' + browser_error.group(1))
        match = py.match(clean)
        if match:
            errors.add(match.group(1))
        if re.match(r'^(?:locator|page|browser|browserContext)\.[A-Za-z]+: Timeout\b', clean):
            errors.add('PLAYWRIGHT_TIMEOUT')
        if re.match(r'^FAIL (?:ERR_ASSERTION|ETIMEDOUT|ENOENT|EPIPE)(?:\s|$)', clean):
            errors.add('NODE_CHILD_ERROR')
    observed = ','.join(code + ':' + str(count[code]) for code, _ in markers if count[code]) or 'NONE'
    error_codes = ','.join(sorted(errors)) or 'UNKNOWN'
    return (
        'JOINED_DIAGNOSTIC_MARKERS ' + observed,
        'JOINED_DIAGNOSTIC_ERROR_CLASSES ' + error_codes,
        'JOINED_DIAGNOSTIC_SCAN ' + ('TRUNCATED' if len(lines) > limit else 'COMPLETE'),
    )


def instrument_browser(source):
    """Add only fixed progress markers to the exact already-composed TEST driver."""
    def once(anchor, replacement):
        nonlocal source
        if source.count(anchor) != 1:
            raise ValueError('JOINED_DIAGNOSTIC_ANCHOR_MISMATCH')
        source = source.replace(anchor, replacement)
    points = (
        ("  const card=docs.locator('[data-membership-kind=ROLE_CARD]')", 'POST_DOCS_START'),
        ("  let count=nativeCount;assert.equal((await raw('/api/gramsetu/ops/private/read_my_city_commercial_enrollments'", 'DELIVERY_REVOKE_READBACK'),
        ("  const m=byRole.get('DELIVERY');m.generation++", 'ROLE_MISMATCH_DONE'),
        ('  m.generation--;verified=false;', 'STALE_SESSION_DONE'),
        ("  await login('OUTSIDER');assert.deepEqual(await rpc('OUTSIDER','read_my_city_commercial_enrollments',{}),[]);", 'OUTSIDER_LOGIN_START'),
        ("  const c=await cb('catalogue_setup',{});", 'OUTSIDER_DOCUMENT_DENIAL'),
    )
    for anchor, code in points:
        once(anchor, "  console.error('JOINED_DIAG_STAGE " + code + "');\n" + anchor)
    old = '})().catch(e=>{console.error(e.message);process.exit(1)});'
    new = "})().catch(e=>{let observedName;try{observedName=e?.name}catch{}const name=typeof observedName==='string'&&['AssertionError','TimeoutError','TypeError','ReferenceError','SyntaxError','RangeError','Error'].includes(observedName)?observedName:'UNKNOWN';console.error('JOINED_DIAG_CHILD_ERROR '+name);console.error(e.message);process.exit(1)});"
    once(old, new)
    return source
