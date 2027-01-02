"""Fixed stage-only diagnostics for existing second-width reload readback."""
from hashlib import sha256
C6_BASE='37479810d9abb05d91dd819099292d225279e8ff1e1fbf6103ae27777451c57e'
C6_PREFIX='PRODUCER_ORDERS_SECOND_WIDTH_RELOAD_'
C6_STAGES=tuple(C6_PREFIX+x for x in (
    'PERMISSION_PARSED','LISTING_PARSED','DRAFT_VERIFIED','PERMISSION_VERIFIED',
    'ROWS_FILTERED','ROW_COUNT_VERIFIED','OWN_COUNT_VERIFIED','CONSENT_VERIFIED',
))
C6_OLD="      const p=(await permission.json()).value,rows=(await listing.json()).value;\n"
C6_SPLIT="      const p=(await permission.json()).value;\n      const rows=(await listing.json()).value;\n"
def instrument_reload_readback(source):
    start='  // Synthetic TEST-only observation after the already reviewed consent write.\n'
    end="  const e=await cb('catalogue_evidence',{});"
    if source.count(start)!=1 or source.count(end)!=1:
        raise ValueError('JOINED_RELOAD_READBACK_PHASE_MISMATCH')
    a=source.index(start);b=source.index(end,a);part=source[a:b]
    # Preserve exactly the original left-to-right await/value evaluation.
    if part.count(C6_OLD)!=1:
        raise ValueError('JOINED_RELOAD_READBACK_ANCHOR_MISMATCH')
    part=part.replace(C6_OLD,C6_SPLIT)
    anchors=(
       '      const p=(await permission.json()).value;\n',
       '      const rows=(await listing.json()).value;\n',
       '      assert.equal(p.draft_id,cat.draft);\n',
       '      assert.equal(p.can_producer_confirm,true);\n',
       '      const own=rows.filter(x=>x.draft_id===cat.draft);\n',
       '      assert.equal(rows.length,1);\n',
       '      assert.equal(own.length,1);\n',
       '      assert.equal(own[0].producer_confirmed,true);\n',
    )
    for anchor,code in zip(anchors,C6_STAGES):
        if part.count(anchor)!=1:
            raise ValueError('JOINED_RELOAD_READBACK_ANCHOR_MISMATCH')
        marker="      if(secondWidthDiagnostic==='reload')console.error('JOINED_DIAG_STAGE "+code+"');\n"
        part=part.replace(anchor,anchor+marker)
    return source[:a]+part+source[b:]
def transform_stage6(text,helper):
    if sha256(text.encode()).hexdigest()!=C6_BASE:
        raise ValueError('JOINED_RELOAD_READBACK_BASE_MISMATCH')
    def once(old,new):
        nonlocal text
        if text.count(old)!=1:
            raise ValueError('JOINED_RELOAD_READBACK_COMPOSER_MISMATCH')
        text=text.replace(old,new)
    marker="        ('PRODUCER_ORDERS_390', 'PASS original producer supply consent readback 390'),\n"
    addition=''.join("        ('"+s+"', 'JOINED_DIAG_STAGE "+s+"'),\n" for s in C6_STAGES)
    once(marker,addition+marker)
    once('    files["browser.cjs"] = instrument_second_width(instrument_producer_orders(instrument_browser(files["browser.cjs"])))\n','    files["browser.cjs"] = instrument_reload_readback(instrument_second_width(instrument_producer_orders(instrument_browser(files["browser.cjs"]))))\n')
    once('\ndef replay(work, sha):','\n'+helper+'\n\ndef replay(work, sha):')
    compile(text,'<producer-diagnostic-c6>','exec')
    return text
