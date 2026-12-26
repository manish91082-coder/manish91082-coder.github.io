from pathlib import Path
from hashlib import sha256
import os
p=Path(__file__).parent
base=Path(os.environ['GS_FRANCHISE_COMMITTED'])/'chain.py'
s=base.read_text()
assert sha256(base.read_bytes()).hexdigest()==os.environ['GS_FRANCHISE_CHAIN_SHA']
needle='        actor(ops);val("SELECT marketplace.approve_city_commercial_franchise_retail(%s,%s,true)",(review,uuid4()));trusted()\n'
assert s.count(needle)==1
s=s.replace(needle,'')
i=s.index('        convert="SELECT marketplace.convert_city_commercial_wholesale_title')
setup=s[:i]+'''        # All state retained only in disposable local DB; synthetic metadata
        # passed in memory to the independent test host, never API responses.
        from json import dumps
        import sys
        print(dumps({k:locals_copy[k] for k in []})) if False else None
        names="buyer other customer producer source seller ss franchise fs partner verifier ops draft sku listing supply origin receipt inspection source_lot lot first2 dist_lot2 transfer2 title_source staff finance member merchant_f merchant_scope_f review purchase scope slot route account settlement_s".split()
        names.remove("settlement_s")
        values=locals().copy()
        payload={k:values[k] for k in names};payload.update(f=f,baseline=baseline)
    print("GS_STAGE_META "+__import__('json').dumps(payload,default=str),flush=True)
'''
# Remove intentionally dead statement from generated fixture output.
setup=setup.replace('        print(dumps({k:locals_copy[k] for k in []})) if False else None\n','').replace('        import sys\n','')
# New finish uses exact already committed child returned by actual native signed action.
start=s.index('        # Distinct reviewed F listing')
prefix=s[:s.index('    with city_commercial_fixture')]
prefix=prefix.replace('def exercise_city_commercial_business_chain(db):','def exercise_city_commercial_business_chain(db,metadata):')
# restore initial baseline from exact setup, no new synthetic actor/stock.
prefix=prefix.replace('    baseline=rollback_counts()\n','''    baseline=tuple(metadata.pop('baseline'))
    def restore(v):
        if isinstance(v,dict):return {k:restore(x) for k,x in v.items()}
        if isinstance(v,str):
            try:return UUID(v)
            except ValueError:return v
        return v
    v=restore(metadata);f=v['f']
    buyer,other,customer,producer,source,seller,ss,franchise,fs,partner,verifier,ops,draft,sku,listing,supply,origin,receipt,inspection,source_lot,lot,first2,dist_lot2,transfer2,title_source,staff,finance,member,merchant_f,merchant_scope_f,review,purchase,scope,slot,route,account=(v[k] for k in "buyer other customer producer source seller ss franchise fs partner verifier ops draft sku listing supply origin receipt inspection source_lot lot first2 dist_lot2 transfer2 title_source staff finance member merchant_f merchant_scope_f review purchase scope slot route account".split())
    with db.transaction():
        child=val("SELECT destination_lot_id FROM marketplace.city_commercial_wholesale_title_conversions WHERE purchase_id=%s",(purchase,))
        assert child is not None
        assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(title_source,))==0
        assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(lot,))==1
        assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",(child,))==1
        assert val("SELECT count(*) FROM marketplace.city_commercial_wholesale_title_conversions WHERE source_lot_id=%s",(title_source,))==1
        assert val("SELECT sum(quantity_delta) FROM marketplace.inventory_movements WHERE reference_type='CITY_COMMERCIAL_WHOLESALE_TITLE' AND reference_id=%s",(purchase,))==0
        dist_operator=val("SELECT receiver_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s",(first2,))
        receiver=val("SELECT receiver_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s",(transfer2,))
''')
finish=prefix+s[start:]
# actual profile does exist now and was separately scoped; final assertion exact one.
finish=finish.replace("assert val(\"SELECT count(*) FROM gramsetu_test_private.profiles\")==0","assert val(\"SELECT count(*) FROM gramsetu_test_private.profiles\")==1")
(p/'setup-chain.py').write_text(setup);(p/'finish-chain.py').write_text(finish)
