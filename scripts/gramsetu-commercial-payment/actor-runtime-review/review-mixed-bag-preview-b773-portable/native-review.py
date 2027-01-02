"""Actual canonical quote setup + local disposable owner mixed review, no order."""
from pathlib import Path
from hashlib import sha256
from uuid import uuid4
import types,sys,json,os
P=Path(__file__).resolve().parent
for p in [P.parent/'increment-0219',P.parent/'increment-0215-0217',P.parent/'increment-0213-0214',P.parent]:
 sys.path.append(str(p))
from review_bridge import DB
from review_local_errors import DBError

def pinned(p,h):
 b=p.read_bytes();assert sha256(b).hexdigest()==h,p.name
 return b.decode()

def exercise_mixed(db,f,home_scope,same_home_scope,home_slot,addr):
 def run(s,*a):return db.execute(s,a)
 def one(s,*a):return run(s,*a).fetchone()[0]
 def actor(u=None,role=None):
  run('RESET ROLE');run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(u) if u else '')
  if role:run('SET LOCAL ROLE '+role)
 def denied(c,s,*a):
  with db.transaction(force_rollback=True):
   try:one(s,*a)
   except DBError as e:assert e.sqlstate==c,(e.sqlstate,c,str(e))
   else:raise AssertionError('unexpected mixed quote success')
 query='SELECT gs_mixed_bag_review.read_quote(%s,%s,%s,%s,%s,%s,%s)'
 actor(f['buyer'])
 pickup=one("""SELECT slot.id FROM marketplace.assisted_pickup_slots slot JOIN marketplace.partner_pickup_site_approvals a ON a.pickup_location_id=slot.pickup_location_id JOIN marketplace.city_commercial_offer_scopes x ON x.pickup_approval_id=a.id WHERE x.id=%s AND slot.slot_status='OPEN' AND marketplace.pickup_public_remaining(slot)>0 ORDER BY slot.id LIMIT 1""",f['offer'])
 assert pickup
 args=(f['offer'],pickup,1,home_scope,home_slot,addr,1)
 # Compare full canonical JSON rows, not just counts. No raw data emitted.
 tables=['orders','order_lines','order_events','stock_reservations','inventory_lots','assisted_pickup_slots','fulfilment_slot_capacity','fulfilment_slot_holds','payments','payment_events','returns','partner_assignments']
 def snapshot():
  actor(f['buyer']);return {t:one('SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY to_jsonb(x)::text),\'[]\'::jsonb) FROM marketplace.'+t+' x') for t in tables}
 before=snapshot()
 q=one(query,*args)
 assert set(q)=={'version','mode','currency','status','reserved','orderCreated','paymentInitiated','checkoutAvailable','separateConfirmationRequired','reviewUntil','subtotalMinor','taxMinor','feeMinor','totalMinor','lines'}
 assert q['version']=='GS_MIXED_BAG_QUOTE_REVIEW_V1' and q['mode']=='test' and q['status']=='REVIEW_ONLY_NOT_BOOKABLE' and q['currency']=='INR'
 assert all(q[k] is False for k in ('reserved','orderCreated','paymentInitiated','checkoutAvailable')) and q['separateConfirmationRequired'] is True
 p,h=q['lines'];assert p['journey']=='PICKUP' and h['journey']=='HOME' and p['scopeId']==str(f['offer']) and h['scopeId']==str(home_scope)
 assert p['seller']!=h['seller'] and p['totalMinor']==3000 and h['totalMinor']==3700 and p['feeMinor']==500 and h['feeMinor']==700
 assert q['totalMinor']==6700 and q['feeMinor']==1200 and q['subtotalMinor']+q['taxMinor']+q['feeMinor']==q['totalMinor']
 assert all(set(x)=={'journey','scopeId','slotId','revision','termsSha256','product','seller','destination','quantity','unitMinor','subtotalMinor','taxMinor','feeMinor','totalMinor','opensAt','closesAt'} for x in q['lines'])
 assert not any(k in json.dumps(q) for k in ('customer_profile_id','address_review_id','recipient_name','phone_ciphertext','QA-CIPHERTEXT','inventory_lot_id','merchant_account_id'))
 assert snapshot()==before
 # Replay is read-only and quote validity can legitimately move, with no mutation.
 replay=one(query,*args);assert {k:v for k,v in replay.items() if k!='reviewUntil'}=={k:v for k,v in q.items() if k!='reviewUntil'}
 actor(f['buyer'],'authenticated');denied('42501',query,*args)
 actor(None);denied('42501',query,*args)
 actor(f['other']);denied('42501',query,*args)
 actor(f['buyer']);denied('22023',query,*args[:3],same_home_scope,*args[4:])
 denied('55000',query,*((args[0],uuid4(),*args[2:])))
 denied('55000',query,*args[:-1],2)
 denied('42501',query,*args[:-1],0)
 with db.transaction(force_rollback=True):
  run('UPDATE marketplace.city_commercial_home_quote_scopes SET quotes_enabled=false WHERE id=%s',home_scope)
  denied('55000',query,*args)
 with db.transaction(force_rollback=True):
  run('UPDATE marketplace.city_commercial_offer_scopes SET sales_enabled=false,fulfilment_enabled=false WHERE id=%s',f['offer'])
  denied('55000',query,*args)
 with db.transaction(force_rollback=True):
  run('UPDATE marketplace.city_commercial_home_address_reviews SET revoked_at=clock_timestamp() WHERE id=%s',addr)
  denied('55000',query,*args)
 assert snapshot()==before
 assert not one("SELECT gramsetu_actor_private.reviewed_actor_wiring()") and not one("SELECT gramsetu_ops_private.reviewed_wiring()")
 # Private fixture only, synthetic canonical quote projection, no owner identity
 # or address ID written. Used as exact input of the following detached UI test.
 out=Path(os.environ['GS_MIXED_QUOTE_OUT']);assert not out.exists();out.write_text(json.dumps(q,ensure_ascii=False)+'\n')
 print('PASS mixed canonical pickup+HOME review independent owners 3000+3700 total6700, fees500+700; exact owner/no broad grants, same physical scope, wrong slot/quantity/address/revoke deny; canonical full row parity')
 # Restore exact actor context expected by canonical parent fixture.
 actor(f['buyer'],'authenticated')

# Use the exact established home/retail independent-custody fixture only up to
# its real canonical quote setup, then run the new no-write mixed review.
name='gramsetu_city_commercial_home_quote_test';p=P.parent/'increment-0213-0214'/f'{name}.py'
s=pinned(p,'c393d4e22c45ee159f81c349ef7f600988b49ce4c9e345bfcb29712fda421403')
marker="    assert retail_quote['total_minor']==3700 and retail_quote['seller_name']!=q['seller_name'] and retail_quote['reserved'] is False"
assert s.count(marker)==1
# Tail intentionally out of scope; full original proof remains frozen elsewhere.
s=s[:s.index(marker)+len(marker)]+"\n    exercise_mixed(db,f,retail_home,scope,slot,addr_review)\n"
m=types.ModuleType(name);m.__file__=str(p);m.__dict__.update(exercise_mixed=exercise_mixed);exec(compile(s,'exact-review-home-quote-prefix-mixed','exec'),m.__dict__);sys.modules[name]=m
p=P.parent/'increment-0219/gramsetu_city_commercial_franchise_owned_retail_test.py'
s=pinned(p,'d7959dbafdd74514444c456541b5925aa1609f33de37f0b144c5173aa1f0f13f')
marker='        secrets_by_order={}'
assert s.count(marker)==1;s=s[:s.index(marker)]+"        print('PASS isolated mixed quote fixture; original downstream checkout not executed in this review')\n"
ns={};exec(compile(s,'exact-reviewed-franchise-mixed-prefix','exec'),ns)
db=DB()
try:
 ns['exercise_city_commercial_franchise_owned_retail'](db)
 for t in ('orders','stock_reservations','payments','fulfilment_slot_holds','partner_assignments'):
  assert db.execute('SELECT count(*) FROM marketplace.'+t).fetchone()[0]==0,t
 print('PASS disposable mixed quote fixture full rollback')
finally:db.close()
