"""Execute exact real dual-authority signed TEST fixture prefix; no live issuer."""
from pathlib import Path
from hashlib import sha256
P=Path(__file__).resolve().parent
original=P.parent/'increment-0225/0225-actual-core-final.py'
source=original.read_bytes()
assert sha256(source).hexdigest()=='c9d6096b7246e869183f74331339cc9dbf437a9adebee33594b6bc4c59cdedf4'
s=source.decode()
# Temporary exact function/schema access solely to the known synthetic lane.
# Included in temporary dual-authority profile ACL pin; outer rollback destroys it.
marker="  actors={S:[su]"
assert s.count(marker)==1
s=s.replace(marker,"  db.execute('GRANT USAGE ON SCHEMA gramsetu_stock_scope_review_private TO gs_ops_catalogue_seller_rpc')\n  db.execute('GRANT EXECUTE ON FUNCTION gramsetu_stock_scope_review_private.read_exact_signed_scope_v1(uuid) TO gs_ops_catalogue_seller_rpc')\n"+marker)
# Reach the review bridge only after existing canonical bind_actor succeeds.
marker="  result=val('SELECT gramsetu_ops_runtime.'"
assert s.count(marker)==1
s=s.replace(marker,"""  if route=='list_my_city_commercial_stock_dashboard':
   # Real MAC, exact current dual-reviewed profile and grant have succeeded.
   assert val('SELECT gramsetu_ops_runtime.confirm_actor()')==user
   db.execute('SAVEPOINT review_scope_bridge')
   try:val('SELECT gramsetu_stock_scope_review_private.read_exact_signed_scope_v1(%s)',scope_handle)
   except DBError as e:
    assert e.sqlstate=='42501' and 'route/args denied' in str(e),str(e)
   else:raise AssertionError('legacy signed stock grant reached scoped projection')
   db.execute('ROLLBACK TO SAVEPOINT review_scope_bridge');db.execute('RELEASE SAVEPOINT review_scope_bridge')
"""+marker)
marker="  assert rpc(su,S,'list_my_city_commercial_stock_dashboard',{'p_limit':20}) is not None"
assert s.count(marker)==1
s=s[:s.index(marker)]+'''
  # Actual current seller site and inspected lot from existing signed object chain.
  scope_handle=val("""INSERT INTO gramsetu_stock_scope_review_private.bindings(id,version,actor_id,activation_id,member_id,site_id,lot_id,scope_kind,review_sha256,valid_from,valid_until)
  VALUES(%s,1,%s,%s,%s,%s,%s,'SELLER_ORIGINAL',%s,clock_timestamp()-interval '1 second',clock_timestamp()+interval '5 minutes') RETURNING id""",
   uuid4(),su,f['seller_activation'],f['seller_member'],loc,accepted,digest('stock independent scoped review'))
  assert val('SELECT gramsetu_stock_scope_review_private.read_bound_lot_v1(%s,%s)',scope_handle,su)['view_scope']=='OWNER'
  old_grant=grant(su,S,'list_my_city_commercial_stock_dashboard',{'p_limit':20},role='SELLER',policy=loc,aux=accepted)
  assert val("""SELECT gramsetu_stock_scope_review_private.scope_grant_matches_v1(b,g)
    FROM gramsetu_stock_scope_review_private.bindings b,gramsetu_ops_private.operation_grants g WHERE b.id=%s AND g.id=%s""",scope_handle,old_grant) is False
  assert rpc(su,S,'list_my_city_commercial_stock_dashboard',{'p_limit':20},gid=old_grant) is not None
  # The future exact shape may match but current canonical grant constraints
  # reject actual insertion; no global enum or grant policy change.
  v1="""WITH scoped AS (SELECT b, jsonb_populate_record(g,jsonb_build_object(
   'id',gen_random_uuid(),'operation','read_my_city_stock_role_scope_v1','resource_kind','stock_scope_v1','resource_id',b.id,
   'policy_id',b.site_id,'aux_id',b.lot_id,'actor_user_id',b.actor_id,'application_role','SELLER',
   'review_evidence_sha256',gramsetu_stock_scope_review_private.scope_sha_v1(b),
   'approved_args_sha256',encode(sha256(convert_to(gramsetu_actor_private.canonical_arg(jsonb_build_object('p_handle',b.id)),'UTF8')),'hex'))) g
   FROM gramsetu_stock_scope_review_private.bindings b,gramsetu_ops_private.operation_grants g WHERE b.id=%s AND g.id=%s)
   """
  assert val(v1+'SELECT gramsetu_stock_scope_review_private.scope_grant_matches_v1(b,g) FROM scoped',scope_handle,old_grant) is True
  for field,value in [('resource_id',str(uuid4())),('actor_user_id',str(uuid4())),('policy_id',str(uuid4())),('aux_id',str(uuid4())),('application_role','FRANCHISE'),('lane',RCV),('review_evidence_sha256','a'*64),('approved_args_sha256','a'*64)]:
   assert val(v1+'SELECT gramsetu_stock_scope_review_private.scope_grant_matches_v1(b,jsonb_populate_record(g,jsonb_build_object(%s::text,%s::text))) FROM scoped',scope_handle,old_grant,field,value) is False
  db.execute('SAVEPOINT invalid_v1')
  try:db.execute(v1+'INSERT INTO gramsetu_ops_private.operation_grants SELECT (g).* FROM scoped',(scope_handle,old_grant))
  except DBError as e:assert e.sqlstate=='23514',str(e)
  else:raise AssertionError('unreviewed stock_scope_v1 issued')
  db.execute('ROLLBACK TO SAVEPOINT invalid_v1');db.execute('RELEASE SAVEPOINT invalid_v1')
  with db.transaction(force_rollback=True):
   db.execute('UPDATE gramsetu_stock_scope_review_private.bindings SET revoked_at=clock_timestamp() WHERE id=%s',(scope_handle,))
   assert val(v1+'SELECT gramsetu_stock_scope_review_private.scope_grant_matches_v1(b,g) FROM scoped',scope_handle,old_grant) is False
  print('PASS genuine current signed old stock grant denied by new exact route while original aggregate remains usable; valid future scope shape matched; eight substitutions and revocation denied; canonical v1 grant insert rejected')
 admin();db.execute('ROLLBACK')
 assert val('SELECT count(*) FROM gramsetu_stock_scope_review_private.bindings')==0
 assert val('SELECT count(*) FROM gramsetu_ops_private.operation_grants')==0
 assert val("SELECT has_function_privilege('gs_ops_catalogue_seller_rpc','gramsetu_stock_scope_review_private.read_exact_signed_scope_v1(uuid)','EXECUTE')") is False
 assert val("SELECT has_schema_privilege('gs_ops_catalogue_seller_rpc','gramsetu_stock_scope_review_private','USAGE')") is False
 assert val('SELECT gramsetu_ops_private.reviewed_wiring()') is False
 print('PASS rollback; temporary exact lane test grant, profile, scope, operation grants removed; no live/real data')
finally:db.close()
'''
exec(compile(s,'pinned-0225-signed-fixture-prefix.py','exec'),{'__file__':str(original),'__name__':'__main__'})
