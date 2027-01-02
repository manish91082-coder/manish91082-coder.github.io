"""Fixed, additive diagnostics for the existing Producer Orders synthetic phase."""
from hashlib import sha256

BASE='0ca7ac792903b9c2e5597c4e40abdcb5fa52dd8d6a10bbdd0afd7e34d3bdd5c9'
STAGES=(
    'PRODUCER_ORDERS_PRECHECK_START', 'PRODUCER_ORDERS_PRECHECK_DONE',
    'PRODUCER_ORDERS_FIRST_WIDTH_START', 'PRODUCER_ORDERS_FIRST_WIDTH_WORKSPACES',
    'PRODUCER_ORDERS_FIRST_WIDTH_LINK_READY', 'PRODUCER_ORDERS_NATIVE_READ_START',
    'PRODUCER_ORDERS_NATIVE_RESPONSES', 'PRODUCER_ORDERS_NATIVE_ROWS_VERIFIED',
    'PRODUCER_ORDERS_UI_START', 'PRODUCER_ORDERS_UI_VERIFIED',
    'PRODUCER_ORDERS_FIRST_WIDTH_CLICK_VERIFIED','PRODUCER_ORDERS_FIRST_WIDTH_RELOAD_VERIFIED',
    'PRODUCER_ORDERS_FIRST_WIDTH_ALLOWLIST_START','PRODUCER_ORDERS_FIRST_WIDTH_ALLOWLIST_VERIFIED',
)

# Every marker is a fixed literal; no child value is printed.
# Work only in the uniquely bounded existing TEST phase, never other route code.
def instrument_producer_orders(source):
    start='  // Synthetic TEST-only observation after the already reviewed consent write.\n'
    end="  const e=await cb('catalogue_evidence',{});"
    if source.count(start)!=1 or source.count(end)!=1:
        raise ValueError('JOINED_PRODUCER_DIAGNOSTIC_PHASE_MISMATCH')
    a=source.index(start);b=source.index(end,a);part=source[a:b]
    points=(
      ('    assert.equal(actionRole,null);','PRODUCER_ORDERS_PRECHECK_START',False),
      ("    const route='/workspace/producer/orders',originalViewport=page.viewportSize();",'PRODUCER_ORDERS_PRECHECK_DONE',False),
      ('        await page.setViewportSize({width,height:900});','PRODUCER_ORDERS_FIRST_WIDTH_START',True),
      ("        const link=panel.locator('a[href=\"#'+route+'\"]');",'PRODUCER_ORDERS_FIRST_WIDTH_WORKSPACES',True),
      ('        await verify(()=>link.click());','PRODUCER_ORDERS_FIRST_WIDTH_LINK_READY',True),
      ('      const [permission,listing]=await Promise.all([permissionRead(),catalogueRead(),trigger()]);','PRODUCER_ORDERS_NATIVE_READ_START',False),
      ('      const p=(await permission.json()).value,rows=(await listing.json()).value;','PRODUCER_ORDERS_NATIVE_RESPONSES',False),
      ("        await panel.getByRole('heading',{name:'उत्पादक ऑर्डर · आपूर्ति सहमति',exact:true}).waitFor();",'PRODUCER_ORDERS_NATIVE_ROWS_VERIFIED',False),
      ("        await panel.getByText('इस खाते की उत्पादक भूमिका के नियंत्रित रीड-ओनली रिकॉर्ड।',{exact:true}).waitFor();",'PRODUCER_ORDERS_UI_START',False),
      ('    };\n    producerOrdersPhase=true;', 'PRODUCER_ORDERS_UI_VERIFIED',False),
      ('        await verify(()=>page.reload());','PRODUCER_ORDERS_FIRST_WIDTH_CLICK_VERIFIED',True),
      ('        assert.equal(await page.evaluate(()=>innerWidth),width);','PRODUCER_ORDERS_FIRST_WIDTH_RELOAD_VERIFIED',True),
      ('        assert.ok(requests.every(name=>producerOrdersReads.includes(name)));','PRODUCER_ORDERS_FIRST_WIDTH_ALLOWLIST_START',True),
      ("        console.error('PASS original producer supply consent readback '+width);",'PRODUCER_ORDERS_FIRST_WIDTH_ALLOWLIST_VERIFIED',True),
    )
    if tuple(code for _,code,_ in points)!=STAGES:
        raise ValueError('JOINED_PRODUCER_DIAGNOSTIC_STAGE_SET_MISMATCH')
    for anchor,code,first in points:
        if part.count(anchor)!=1:
            raise ValueError('JOINED_PRODUCER_DIAGNOSTIC_ANCHOR_MISMATCH')
        # Insert UI_VERIFIED inside verify() after all existing UI assertions.
        if code=='PRODUCER_ORDERS_UI_VERIFIED':
            prefix="      console.error('JOINED_DIAG_STAGE "+code+"');\n"
        else:
            indent=anchor[:len(anchor)-len(anchor.lstrip())]
            prefix=indent+('if(width===390)' if first else '')+"console.error('JOINED_DIAG_STAGE "+code+"');\n"
        part=part.replace(anchor,prefix+anchor)
    return source[:a]+part+source[b:]


def transform_stage4(text, helper):
    if sha256(text.encode()).hexdigest()!=BASE:
        raise ValueError('JOINED_PRODUCER_DIAGNOSTIC_BASE_MISMATCH')
    def once(old,new):
        nonlocal text
        if text.count(old)!=1:
            raise ValueError('JOINED_PRODUCER_DIAGNOSTIC_COMPOSER_MISMATCH')
        text=text.replace(old,new)
    # Add only fixed literal marker table entries to the existing sanitized reporter.
    marker="        ('PRODUCER_ORDERS_390', 'PASS original producer supply consent readback 390'),"
    addition=''.join("        ('"+s+"', 'JOINED_DIAG_STAGE "+s+"'),\n" for s in STAGES)
    once(marker,addition+marker)
    once('    files["browser.cjs"] = instrument_browser(files["browser.cjs"])','    files["browser.cjs"] = instrument_producer_orders(instrument_browser(files["browser.cjs"]))')
    once('\ndef replay(work, sha):','\n'+helper+'\n\ndef replay(work, sha):')
    compile(text,'<producer-diagnostic-c4>','exec')
    return text
