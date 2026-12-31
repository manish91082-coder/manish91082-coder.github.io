"""Fixed, additive second-width Producer Orders TEST diagnostics only."""
from hashlib import sha256

C5_BASE='4c3802356c3dff18779669212153629abf098497f771e38789b7274a03abc86d'
C5_PREFIX='PRODUCER_ORDERS_SECOND_WIDTH_'
C5_VERIFY=('ENTRY','RESPONSES','NATIVE_ROWS','HEADING','UI_VERIFIED')
C5_STAGES=tuple(C5_PREFIX+s for s in (
    'START','VIEWPORT_SET','WORKSPACES','LINK_READY',
    *('CLICK_'+s for s in C5_VERIFY),'CLICK_HASH_VERIFIED',
    *('RELOAD_'+s for s in C5_VERIFY),'RELOAD_RETURNED','RELOAD_VIEWPORT_VERIFIED',
    'RELOAD_HASH_VERIFIED','ALLOWLIST_START','ALLOWLIST_VERIFIED',
))

def instrument_second_width(source):
    start='  // Synthetic TEST-only observation after the already reviewed consent write.\n'
    end="  const e=await cb('catalogue_evidence',{});"
    if source.count(start)!=1 or source.count(end)!=1:
        raise ValueError('JOINED_SECOND_WIDTH_PHASE_MISMATCH')
    a=source.index(start);b=source.index(end,a);part=source[a:b]
    def insert(anchor,addition):
        nonlocal part
        if part.count(anchor)!=1:
            raise ValueError('JOINED_SECOND_WIDTH_ANCHOR_MISMATCH')
        part=part.replace(anchor,addition+anchor)
    def marker(s):
        return "console.error('JOINED_DIAG_STAGE "+C5_PREFIX+s+"');\n"
    # This variable is diagnostic-only; it never gates a read, assertion, or action.
    insert('    const verify=async trigger=>{','    let secondWidthDiagnostic=null;\n')
    for anchor,stage,indent in (
       ("      console.error('JOINED_DIAG_STAGE PRODUCER_ORDERS_NATIVE_READ_START');",'ENTRY','      '),
       ("      console.error('JOINED_DIAG_STAGE PRODUCER_ORDERS_NATIVE_RESPONSES');",'RESPONSES','      '),
       ("        console.error('JOINED_DIAG_STAGE PRODUCER_ORDERS_NATIVE_ROWS_VERIFIED');",'NATIVE_ROWS','        '),
       ("        console.error('JOINED_DIAG_STAGE PRODUCER_ORDERS_UI_START');",'HEADING','        '),
       ("      console.error('JOINED_DIAG_STAGE PRODUCER_ORDERS_UI_VERIFIED');",'UI_VERIFIED','      '),
    ):
        insert(anchor,indent+"if(secondWidthDiagnostic==='click')"+marker('CLICK_'+stage)+indent+"if(secondWidthDiagnostic==='reload')"+marker('RELOAD_'+stage))
    for anchor,stage in (
       ("        if(width===390)console.error('JOINED_DIAG_STAGE PRODUCER_ORDERS_FIRST_WIDTH_START');",'START'),
       ("        await go('/workspaces');",'VIEWPORT_SET'),
       ("        if(width===390)console.error('JOINED_DIAG_STAGE PRODUCER_ORDERS_FIRST_WIDTH_WORKSPACES');",'WORKSPACES'),
       ("        if(width===390)console.error('JOINED_DIAG_STAGE PRODUCER_ORDERS_FIRST_WIDTH_LINK_READY');",'LINK_READY'),
       ("        if(width===390)console.error('JOINED_DIAG_STAGE PRODUCER_ORDERS_FIRST_WIDTH_CLICK_VERIFIED');",'CLICK_HASH_VERIFIED'),
       ("        if(width===390)console.error('JOINED_DIAG_STAGE PRODUCER_ORDERS_FIRST_WIDTH_RELOAD_VERIFIED');",'RELOAD_RETURNED'),
       ("        assert.equal(new URL(page.url()).hash,'#'+route);\n        if(width===390)console.error('JOINED_DIAG_STAGE PRODUCER_ORDERS_FIRST_WIDTH_ALLOWLIST_START');",'RELOAD_VIEWPORT_VERIFIED'),
       ("        if(width===390)console.error('JOINED_DIAG_STAGE PRODUCER_ORDERS_FIRST_WIDTH_ALLOWLIST_START');",'RELOAD_HASH_VERIFIED'),
       ("        assert.ok(requests.every(name=>producerOrdersReads.includes(name)));",'ALLOWLIST_START'),
       ("        if(width===390)console.error('JOINED_DIAG_STAGE PRODUCER_ORDERS_FIRST_WIDTH_ALLOWLIST_VERIFIED');",'ALLOWLIST_VERIFIED'),
    ):
        insert(anchor,'        if(width===1440)'+marker(stage))
    insert('        await verify(()=>link.click());',"        if(width===1440)secondWidthDiagnostic='click';\n")
    insert('        await verify(()=>page.reload());',"        if(width===1440)secondWidthDiagnostic='reload';\n")
    return source[:a]+part+source[b:]

def transform_stage5(text,helper):
    if sha256(text.encode()).hexdigest()!=C5_BASE:
        raise ValueError('JOINED_SECOND_WIDTH_BASE_MISMATCH')
    def once(old,new):
        nonlocal text
        if text.count(old)!=1:
            raise ValueError('JOINED_SECOND_WIDTH_COMPOSER_MISMATCH')
        text=text.replace(old,new)
    marker="        ('PRODUCER_ORDERS_390', 'PASS original producer supply consent readback 390'),\n"
    addition=''.join("        ('"+s+"', 'JOINED_DIAG_STAGE "+s+"'),\n" for s in C5_STAGES)
    once(marker,addition+marker)
    once('    files["browser.cjs"] = instrument_producer_orders(instrument_browser(files["browser.cjs"]))\n','    files["browser.cjs"] = instrument_second_width(instrument_producer_orders(instrument_browser(files["browser.cjs"])))\n')
    once('\ndef replay(work, sha):','\n'+helper+'\n\ndef replay(work, sha):')
    compile(text,'<producer-diagnostic-c5>','exec')
    return text
