"""Actual disposable canonical approved source, no browser/hosted changes."""
from uuid import UUID,uuid4
from review_local_errors import DBError
def exercise_collection_page(db,scope):
 def run(q,*a):return db.execute(q,a)
 def one(q,*a):return run(q,*a).fetchone()[0]
 def deny(q,*a):
  with db.transaction(force_rollback=True):
   try:one(q,*a)
   except DBError as e:assert e.sqlstate in ('22023','42501'),repr(e)
   else:raise AssertionError('unexpected allowed')
 sql="SELECT marketplace.list_city_commercial_pickup_collection_page(%s,%s,%s,%s,%s,%s,%s)"
 def page(coll='ALL',search='',origin='ANY',cursor=None,limit=5,pin='456001',mode='test'):
  return one(sql,pin,coll,mode,search,origin,cursor,limit)
 def clone(id,revision,category,invalid=False):
  run("""INSERT INTO marketplace.city_commercial_offer_scopes
  SELECT (jsonb_populate_record(NULL::marketplace.city_commercial_offer_scopes,
   to_jsonb(s)||jsonb_build_object('id',%s::uuid,'revision',%s::bigint,'category_class',%s::text,'unit_price_minor',CASE WHEN %s::boolean THEN s.unit_price_minor+1 ELSE s.unit_price_minor END))).*
  FROM marketplace.city_commercial_offer_scopes s WHERE s.id=%s""",id,revision,category,invalid,scope)
 with db.transaction(force_rollback=True):
  assert one('SELECT marketplace.city_commercial_offer_scope_is_current(%s,true)',scope)
  assert one('SELECT marketplace.city_commercial_scope_source_current(%s)',scope)
  expected={str(scope)}
  # More than first 80 active-but-ineligible candidates. Stable UUID order.
  for i in range(1,82):clone(UUID(int=i),i+1,'MP_ART_HANDLOOM',True)
  for i in range(83,97):
   x=uuid4();clone(x,i,'MP_ART_HANDLOOM');expected.add(str(x))
  village=uuid4();clone(village,97,'VILLAGE_NONFOOD')
  cow=uuid4();clone(cow,98,'VILLAGE_COW_BASED') # synthetic misclassified ART must not be shown
  food=uuid4();clone(food,99,'MP_FOOD_SPECIALTY') # ART is not food
  run('SET LOCAL ROLE anonymous')
  first=page('MP_ART_HANDLOOM');assert first['offers']==[] and first['limited'] is True and len(first['next_cursor'])==64,first
  assert all(str(UUID(int=i)) not in first['next_cursor'] for i in range(1,82))
  cursor=first['next_cursor'];seen=[]
  while cursor:
   p=page('MP_ART_HANDLOOM',cursor=cursor);seen+= [x['id'] for x in p['offers']]
   assert all(x['category_class']=='MP_ART_HANDLOOM' and x['mode']=='test' and set(x)=={'id','revision','mode','sale_model','category_class','unit_price_minor','tax_per_unit_minor','pickup_fee_minor','max_quantity','product_name','sku_code','net_quantity','quantity_unit','public_name','district','village','activity_claim','location_name'} for x in p['offers'])
   assert p['limited']==bool(p['next_cursor']);cursor=p['next_cursor']
  assert set(seen)==expected and len(seen)==len(expected),seen
  assert page('VILLAGE_ORIGIN',origin='MADE_OR_PROCESSED')['offers'][0]['id']==str(village)
  assert page('VILLAGE_ORIGIN',origin='GROWN')['offers']==[]
  assert page('VILLAGE_ORIGIN',origin='PACKED')['offers']==[]
  assert page('VILLAGE_COW_BASED')['offers']==[]
  assert page('MP_LOCAL_FOOD')['offers']==[]
  assert page('VILLAGE_ORIGIN',search='कपड़ा')['offers'][0]['id']==str(village)
  assert page('VILLAGE_ORIGIN',search='ＱＡ  कपड़ा')['offers'][0]['id']==str(village)
  assert page('VILLAGE_ORIGIN',search='दूध')['offers']==[]
  assert page('VILLAGE_ORIGIN',pin='456002')['offers']==[]
  assert page('VILLAGE_ORIGIN',mode='live')['offers']==[]
  assert page('MP_LOCAL_FOOD',mode='live')['offers']==[]
  assert page('VILLAGE_COW_BASED',mode='live')['offers']==[]
  deny(sql,'456002','MP_ART_HANDLOOM','test','','ANY',first['next_cursor'],5)
  deny(sql,'456001','VILLAGE_ORIGIN','test','','ANY',first['next_cursor'],5)
  deny(sql,'456001','MP_ART_HANDLOOM','test','कपड़ा','ANY',first['next_cursor'],5)
  deny(sql,'456001','ALL','test','','GROWN',None,5)
  deny(sql,'456001','ALL','test','','ANY','0'*64,5)
  deny(sql,'456001','ALL','test','','ANY',None,21)
  deny('SELECT marketplace.city_commercial_collection_cursor(%s,%s,%s,%s,%s,%s)','456001','ALL','test','','ANY',scope)
  deny('SELECT count(*) FROM marketplace.city_commercial_offer_scopes')
  # Cursor remains usable after prior scanned candidate revoked.
  p=page('MP_ART_HANDLOOM',cursor=first['next_cursor']);last=p['offers'][-1]['id'];tail=p['next_cursor']
  run('RESET ROLE');run('UPDATE marketplace.city_commercial_offer_scopes SET sales_enabled=false,fulfilment_enabled=false,revoked_at=clock_timestamp() WHERE id=%s',last)
  run('SET LOCAL ROLE anonymous');after=page('MP_ART_HANDLOOM',cursor=tail);assert last not in [x['id'] for x in after['offers']]
  run('RESET ROLE')
 print('PASS 0221 actual reviewed Hindi SKU, 81 ineligible head rows then exact paginated art, village origin filters, fake cow/food hidden, normalized Hindi/fullwidth search, no nearby PIN or LIVE fallback, cursor context/revocation/role denial, rollback')
