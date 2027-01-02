"""LOCAL disposable 0206 six typed wrapper proof + actual canonical test business path.
No hosted calls, real release, real Auth accounts, QA transport key or funds.
Only one outer synthetic transaction, with explicit local-only gate substitutions.
All fixture state and overrides rolled back. Cross-transaction replay is NOT proven by rollback-only fixture."""
import os,sys,json,subprocess,time,hmac,hashlib,secrets
from pathlib import Path
from uuid import UUID,uuid4,uuid5
from decimal import Decimal
from contextlib import contextmanager
sys.path.append(str(Path(__file__).resolve().parent.parent))
from review_local_errors import DBError
from review_local_errors import Jsonb

D=Path(__file__).parent
class Result:
 def __init__(self,data):
  types=[f['dataTypeID'] for f in data['fields']]
  def cv(v,t):
   if v is None:return v
   if t==2950:return UUID(v)
   if t==1700:return Decimal(str(v))
   if t in (20,21,23):return int(v)
   return v
  self.rows=[tuple(cv(v,t) for v,t in zip(row,types)) for row in data['rows']]
 def fetchone(self):return self.rows[0] if self.rows else None
 def fetchall(self):return self.rows
class DB:
 def __init__(self):
  self.p=subprocess.Popen(['node',str(D.parent/'0210-local-db-adapter.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True);assert json.loads(self.p.stdout.readline())=={'ready':True}
  self.actor=None;self.seq=0
 def execute(self,sql,args=()):
  for i in range(len(args)):sql=sql.replace('%s',f'${i+1}',1)
  self.p.stdin.write(json.dumps({'sql':sql,'params':[json.dumps(a.obj,default=str) if isinstance(a,Jsonb) else a for a in args]},default=str)+'\n');self.p.stdin.flush()
  data=json.loads(self.p.stdout.readline())
  if 'code' in data:raise DBError(data['code'],data['message'])
  return Result(data)
 def select_admin(self):self.execute('RESET ROLE');self.actor=None
 def select_actor(self,u):
  self.select_admin();self.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(u),));self.execute('SET LOCAL ROLE authenticated');self.actor=u
 def next_id(self):self.seq+=1;return uuid5(run,'0206-local-actual:'+str(self.seq))
 def rpc(self,name,args):
  assert self.actor
  assert name in allowed_fixture
  vals=[Jsonb(v) if isinstance(v,(dict,list)) else v for v in args.values()]
  sql='SELECT marketplace.'+name+'('+','.join(k+' => %s' for k in args)+')'
  result=self.execute(sql,vals).fetchone()[0];return str(result) if isinstance(result,UUID) else result
 @contextmanager
 def fixture_guard(self):yield
 @contextmanager
 def transaction(self,force_rollback=False):
  self.seq+=1;n='fixture'+str(self.seq);self.execute('SAVEPOINT '+n)
  try:
   yield
   if force_rollback:self.execute('ROLLBACK TO SAVEPOINT '+n)
   self.execute('RELEASE SAVEPOINT '+n)
  except BaseException:
   self.execute('ROLLBACK TO SAVEPOINT '+n);self.execute('RELEASE SAVEPOINT '+n);raise
 def close(self):self.p.stdin.close();self.p.wait()
# All overrides in one outer rollback transaction, exact disposable DB only.
from datetime import datetime,timedelta,timezone
D=Path(__file__).parent
db=DB()
def val(q,*a):return db.execute(q,a).fetchone()[0]
def admin():db.execute('SET SESSION AUTHORIZATION postgres');db.select_admin();assert val('SELECT session_user')=='postgres'
def sqlreplace(sig,old,new):
 s=val('SELECT pg_get_functiondef(%s::regprocedure)',sig);assert s.count(old)==1,(sig,old,s.count(old));db.execute(s.replace(old,new))
def reset():
 for k in ['grant','actor','session_sha','route','kind','resource','args_sha','expiry','proof']:
  db.execute("SELECT set_config(%s,'',true)",('gramsetu.ops_'+k,))
S,P,V,O,R,I,DSP,RCV=['gs_ops_catalogue_seller_rpc','gs_ops_catalogue_producer_rpc','gs_ops_catalogue_verifier_rpc','gs_ops_catalogue_publish_rpc','gs_ops_source_receive_rpc','gs_ops_source_inspect_rpc','gs_ops_custody_dispatch_rpc','gs_ops_custody_receive_rpc']
keys={lane:secrets.token_bytes(32) for lane in [S,P,V,O,R,I,DSP,RCV]}
contract=json.loads((D.parent/'0212-external-route-manifest.json').read_text())
contract.update({'list_my_reviewed_packet_actions':{'resource_kind':'self_list','resource_key':None},'resolve_my_reviewed_packet_action':{'resource_kind':'reviewed_packet_action','resource_key':'p_handle'}})
digest=lambda x:hashlib.sha256(x.encode()).hexdigest()
jsoncanon=lambda args:json.dumps(args,sort_keys=True,separators=(',',':'),ensure_ascii=False,default=str)
buyer,applicant,verifier,ops,independent_v,independent_o,outsider=[uuid4() for _ in range(7)]
def grant(user,lane,route,args,role=None,policy=None,aux=None,evidence=None,valid_seconds=240):
 info=contract[route];kind=info['resource_kind'];rid=args.get(info['resource_key']) if info['resource_key'] else None
 row=dict(id=str(uuid4()),lane=lane,actor_user_id=str(user),operation=route,resource_kind=kind,resource_id=rid,aux_id=aux,application_role=role,policy_id=policy,approved_args_sha256=digest(jsoncanon(args)),scope_sha256='a'*64,review_evidence_sha256=evidence or digest('synthetic local review'),independent_reviewer_id=str(independent_v),independent_approver_id=str(independent_o),valid_from=datetime.now(timezone.utc).isoformat(),valid_until=(datetime.now(timezone.utc)+timedelta(seconds=valid_seconds)).isoformat(),revoked_at=None)
 return val("""WITH g AS (SELECT jsonb_populate_record(NULL::gramsetu_ops_private.operation_grants,%s::jsonb) r),h AS (SELECT jsonb_populate_record(r,jsonb_build_object('scope_sha256',gramsetu_ops_private.grant_scope_sha(r))) r FROM g) INSERT INTO gramsetu_ops_private.operation_grants SELECT (r).* FROM h RETURNING id""",Jsonb(row))
def rpc(user,lane,route,args,role=None,policy=None,aux=None,error=None,override=None,do_rollback=False,gid=None,claim_actor=None,expire=False):
 admin();reset();db.execute('SAVEPOINT op')
 try:
  if gid is None:gid=grant(user,lane,route,args,role,policy,aux)
  db.execute('SET SESSION AUTHORIZATION '+lane)
  c=val("SELECT gramsetu_ops_runtime.challenge(%s)",gid)
  call_args=args if override is None else override
  info=contract[route];kind=info['resource_kind'];rid=call_args.get(info['resource_key']) if info['resource_key'] else None
  argsha=digest(jsoncanon(call_args));sid=digest('local verified synthetic subject '+str(user));claim=claim_actor or user;expiry=int(time.time())+18 if not expire else int(time.time())-1
  parts=['GS-OPS-ACTOR-v1',c['deployment_id'],c['project'],c['branch'],c['database'],str(gid),c['lane'],c['key_id'],c['transport_review_sha256'],c['role_review_sha256'],c['allowlist_sha256'],c['scope_sha256'],c['xid'],str(c['pid']),sid,str(claim),route,kind,str(rid) if rid else '-',argsha,str(expiry)]
  mac=hmac.new(keys[lane],'|'.join(parts).encode(),hashlib.sha256).hexdigest()
  assert val('SELECT gramsetu_ops_runtime.bind_actor(%s,%s,%s,%s,%s,%s::uuid,%s,%s,%s)',gid,claim,sid,route,kind,rid,argsha,expiry,mac)==user
  result=val('SELECT gramsetu_ops_runtime.'+route+'('+','.join(k+' => %s' for k in call_args)+')',*[Jsonb(x) if isinstance(x,(dict,list)) else x for x in call_args.values()])
  assert val('SELECT gramsetu_ops_runtime.confirm_actor()')==user
  if error:raise AssertionError('unexpected allow '+route)
  admin()
  if do_rollback:db.execute('ROLLBACK TO SAVEPOINT op')
  db.execute('RELEASE SAVEPOINT op');admin();reset()
  return result
 except DBError as exc:
  db.execute('ROLLBACK TO SAVEPOINT op');db.execute('RELEASE SAVEPOINT op');admin();reset()
  if not error:raise
  assert exc.sqlstate in error,(route,exc.sqlstate,str(exc));return None
from importlib import import_module
city_commercial_fixture=import_module('0212_assigned_fixture').city_commercial_fixture
def issue(gid,source,deny=False):
 admin();db.execute('SAVEPOINT issuer')
 try:
  db.execute('SET SESSION AUTHORIZATION gs_ops_packet_issuer')
  h=val('SELECT gramsetu_ops_private.issue_reviewed_packet_action(%s,%s)',gid,source)
  if deny:raise AssertionError('issuer unexpectedly allowed')
  admin();db.execute('RELEASE SAVEPOINT issuer');return h
 except DBError as e:
  db.execute('ROLLBACK TO SAVEPOINT issuer');db.execute('RELEASE SAVEPOINT issuer');admin()
  if not deny:raise
  assert e.sqlstate in ('42501','P0002','23505'),e
def projection(u,lane,h,gid,args):
 rows=rpc(u,lane,'list_my_reviewed_packet_actions',{'p_limit':30})
 row=next(x for x in rows if x['action_handle']==str(h));assert row['status']=='PENDING'
 assert set(row)=={'action_handle','operation','label_hi','planned_quantity','accepted_quantity','site_label_hi','expires_at','status'}
 d=rpc(u,lane,'resolve_my_reviewed_packet_action',{'p_handle':h})
 assert d['status']=='PENDING' and d['grant_id']==str(gid) and d['args']==json.loads(jsoncanon(args))
 return row
def custody_review(u,route,lot,transfer,op,q,intact,hash_):
 return val("""INSERT INTO gramsetu_ops_private.custody_packet_reviews(operation,actor_id,transfer_id,route_id,source_lot_id,quantity,intact,evidence_sha256,evidence_reference,independent_reviewer_id,independent_approver_id,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp()+interval '1 hour') RETURNING id""",op,u,transfer,route,lot,q,intact,hash_,uuid4(),independent_v,independent_o)
try:
 assert val('SELECT current_database()')=='gramsetu_stock_test_918273645abc' and val('SELECT gramsetu_ops_private.reviewed_wiring()') is False
 tables=['city_commercial_catalogue_submissions','city_commercial_catalogue_publications','city_commercial_inbound_receipts','city_commercial_inbound_inspections','inventory_lots','orders','payments','city_commercial_live_launch_releases']
 before=[val('SELECT count(*) FROM marketplace.'+t) for t in tables];assert before==[0]*len(tables)
 # Exact default-closed ACL, no table privileges for runtime or issuer.
 issuer='gs_ops_packet_issuer'
 assert val("SELECT rolcanlogin FROM pg_roles WHERE rolname=%s",issuer) is False
 assert val("SELECT count(*) FROM gramsetu_ops_private.reviewed_packet_actions")==0
 q_acl="""SELECT p.oid::regprocedure::text sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname NOT IN('pg_catalog','information_schema','pg_toast') AND n.nspname!~'^pg_(toast_)?temp_[0-9]+$' AND has_schema_privilege(%s,n.oid,'USAGE') AND has_function_privilege(%s,p.oid,'EXECUTE') ORDER BY 1"""
 acl=[r[0] for r in db.execute(q_acl,(issuer,issuer)).fetchall()];assert acl==['gramsetu_ops_private.issue_reviewed_packet_action(uuid,uuid)'],acl
 for lane in [R,I,DSP,RCV,issuer]:
  assert val("SELECT rolcanlogin FROM pg_roles WHERE rolname=%s",lane) is False
  assert not val("SELECT has_table_privilege(%s,'gramsetu_ops_private.reviewed_packet_actions','SELECT')",lane)
  assert not val("SELECT has_table_privilege(%s,'gramsetu_ops_private.custody_packet_reviews','INSERT')",lane)
  db.execute('SET SESSION AUTHORIZATION '+lane)
  try:db.execute('SELECT * FROM gramsetu_ops_private.reviewed_packet_actions')
  except DBError as e:assert e.sqlstate=='42501'
  else:raise AssertionError('raw table grant')
  admin()
 db.execute('SET SESSION AUTHORIZATION '+issuer)
 try:val('SELECT gramsetu_ops_private.issue_reviewed_packet_action(%s,%s)',uuid4(),uuid4())
 except DBError as e:assert e.sqlstate=='42501'
 else:raise AssertionError('closed issuer allowed')
 admin()
 print('PASS default closed NOLOGIN issuer exact sole EXECUTE and all 4 roles no raw private access')
 db.execute('BEGIN');sqlreplace('gramsetu_ops_private.reviewed_wiring()','SELECT false','SELECT true')
 sqlreplace('gramsetu_ops_private.current_lane()', "current_database()~*'test|synthetic|qa|sandbox|disposable'", "current_database()<>'gramsetu_stock_test_918273645abc'")
 sqlreplace('gramsetu_ops_private.current_lane()', 'b.database_name<>current_database()', "b.database_name<>'gramsetu_fixture'")
 sqlreplace('gramsetu_ops_private.packet_action_data(uuid,uuid)','b.database_name IS DISTINCT FROM current_database()', "b.database_name IS DISTINCT FROM 'gramsetu_fixture'")
 for u,l in [(independent_v,'VERIFIER'),(independent_o,'OPERATIONS_ADMIN')]:
  db.execute('INSERT INTO neon_auth."user"(id,"emailVerified") VALUES(%s,true)',(u,));db.execute('INSERT INTO marketplace.platform_roles(user_id,platform_role) VALUES(%s,%s)',(u,l))
 for j,l in enumerate(keys):
  allow=val('SELECT gramsetu_ops_private.effective_allowlist_sha(%s)',l);print('ACL',l,allow)
  db.execute("""INSERT INTO gramsetu_ops_private.lane_binding(lane,project_id,branch_id,database_name,deployment_id,key_id,key_material,transport_review_sha256,role_review_sha256,allowlist_sha256,valid_from,valid_until) VALUES(%s,'synthetic-local','br-localfixture','gramsetu_fixture','dpl_LOCALONLY',%s,decode(%s,'hex'),%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '10 min')""",(l,'localkey'+str(j),keys[l].hex(),digest('local transport'),digest(l),allow))
 with city_commercial_fixture(db) as f:
  admin()
  for u in (f['seller_user'],f['producer_user'],f['verifier'],f['ops'],f['other_user'],f['franchise_user']):db.execute('UPDATE neon_auth."user" SET "emailVerified"=true WHERE id=%s',(u,))
  seller,producer,loc,site,verifier,ops=(f[k] for k in ('seller_org','producer_org','seller_site','producer_site','verifier','ops'))
  su,pu,ou=f['seller_user'],f['producer_user'],f['other_user']
  family=val("INSERT INTO marketplace.catalogue_families(family_name,category_code,category_group,record_class) VALUES('QA commercial art','ART','handicraft','OWNER_SUPPLIED_PROFILE') RETURNING id")
  draft=uuid4();terms=digest('local terms')
  policy=val("""INSERT INTO marketplace.city_commercial_catalogue_policies(mode,category_code,approval_sha256,supply_terms_sha256,required_compliance_types,effective_at,expires_at,enabled) VALUES('test','ART',%s,%s,ARRAY['QA_ART'],clock_timestamp(),clock_timestamp()+interval '1 day',true) RETURNING id""",digest('approval'),terms)
  db.execute("INSERT INTO marketplace.listing_draft_site_access(location_id,user_id,capability) VALUES(%s,%s,'AUTHOR'),(%s,%s,'REVIEWER')",(loc,su,loc,verifier))
  assert rpc(su,S,'read_city_commercial_catalogue_policy',{'p_category':'ART'},policy=policy)['supply_terms_sha256']==terms
  context=rpc(su,S,'read_my_city_commercial_catalogue_context',{'p_category':'ART','p_search':'QA','p_limit':20});assert context['policy']['policy_id']==str(policy) and any(x['location_id']==str(loc) for x in context['seller_sites'])
  submit=dict(p_draft=draft,p_policy=policy,p_location=loc,p_family=family,p_producer_site=site,p_name='QA woven item',p_variant='blue',p_quantity=1,p_unit='piece',p_materials='QA cotton',p_activity='MADE',p_price_minor=2500,p_confirmed=True)
  rpc(su,S,'submit_city_commercial_catalogue_draft',submit,policy=policy,aux=loc,do_rollback=True)
  assert val('SELECT count(*) FROM marketplace.city_commercial_catalogue_submissions')==0
  rpc(ou,S,'submit_city_commercial_catalogue_draft',submit,policy=policy,aux=loc,error=('42501',))
  rpc(su,S,'submit_city_commercial_catalogue_draft',submit,policy=policy,aux=loc,override={**submit,'p_price_minor':1},error=('42501',))
  assert rpc(su,S,'submit_city_commercial_catalogue_draft',submit,policy=policy,aux=loc)==draft
  assert rpc(su,S,'submit_city_commercial_catalogue_draft',submit,policy=policy,aux=loc)==draft
  assert rpc(su,S,'list_my_city_commercial_catalogue_work',{'p_limit':30})[0]['sale_ready'] is False
  assert rpc(su,S,'read_my_city_commercial_catalogue_permissions',{'p_draft':draft})['is_author']
  assert rpc(ou,S,'read_my_city_commercial_catalogue_permissions',{'p_draft':draft}) is None
  ca=dict(p_draft=draft,p_request=uuid4(),p_confirmed=True)
  rpc(ou,P,'confirm_city_commercial_catalogue_producer',ca,policy=policy,error=('42501',))
  assert rpc(pu,P,'confirm_city_commercial_catalogue_producer',ca,policy=policy)==draft
  assert rpc(pu,P,'confirm_city_commercial_catalogue_producer',ca,policy=policy)==draft
  m=val("""INSERT INTO marketplace.city_commercial_catalogue_evidence_manifests(draft_id,private_evidence_reference,manifest_sha256,origin_private_object_key,origin_sha256,media_object_key,media_sha256,media_rights_basis,rights_evidence_sha256,compliance_evidence,expires_at) VALUES(%s,%s,%s,%s,%s,%s,%s,'QA synthetic rights',%s,%s,clock_timestamp()+interval '1 day') RETURNING id""",draft,uuid4(),digest('manifest'),'private/qa/origin',digest('origin'),'public/qa/media',digest('media'),digest('rights'),Jsonb({'QA_ART':digest('compliance')}))
  ev=rpc(verifier,V,'read_city_commercial_catalogue_review_evidence',{'p_draft':draft,'p_manifest':m},aux=m);assert ev['manifest_id']==str(m) and 'private_evidence_reference' not in ev and 'media_object_key' not in ev
  rev=dict(p_draft=draft,p_manifest=m,p_request=uuid4(),p_confirmed=True)
  rpc(su,V,'review_city_commercial_catalogue',rev,aux=m,error=('42501',))
  assert rpc(verifier,V,'review_city_commercial_catalogue',rev,aux=m)==draft
  pub=dict(p_draft=draft,p_request=uuid4(),p_confirmed=True)
  rpc(verifier,O,'publish_city_commercial_catalogue',pub,error=('42501',))
  result=rpc(ops,O,'publish_city_commercial_catalogue',pub);assert result['sale_ready'] is False and rpc(ops,O,'publish_city_commercial_catalogue',pub)==result
  sku,listing=result['sku_id'],result['listing_id']
  print('PASS typed seller draft and exact replay/rollback, producer current terms, independent reviewer + Ops canonical publish, no sale-ready')
  db.execute("INSERT INTO marketplace.fulfilment_handling_policies(product_sku_id,handling_class,requires_lot_expiry,verification_status) VALUES(%s,'AMBIENT',false,'VERIFIED')",(sku,))
  receipt,shipment,inspection=uuid4(),uuid4(),uuid4()
  rec=dict(p_listing=listing,p_location=loc,p_receipt=receipt,p_shipment_ref=shipment,p_quantity=4,p_confirmed=True)
  rpc(su,R,'receive_city_commercial_source_inventory',rec,policy=loc,aux=listing,error=('42501',))
  packet="""INSERT INTO marketplace.city_commercial_inbound_packets(id,receipt_id,listing_id,location_id,shipment_ref,actor_id,approved_by,mode,operation,counted,accepted,evidence_sha256,evidence_reference,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,'test',%s,%s,%s,%s,%s,clock_timestamp()+interval '1 hour')"""
  db.execute(packet,(receipt,receipt,listing,loc,shipment,su,independent_o,'RECEIVE',4,None,digest('receive'),uuid4()))
  rpc(ou,R,'receive_city_commercial_source_inventory',rec,policy=loc,aux=listing,error=('42501',))
  wrong=grant(su,R,'receive_city_commercial_source_inventory',rec,policy=loc,aux=listing,evidence=digest('wrong reviewed bytes'));issue(wrong,receipt,deny=True)
  stale=grant(su,R,'receive_city_commercial_source_inventory',rec,policy=loc,aux=listing,evidence=digest('receive'),valid_seconds=.01);time.sleep(.05);issue(stale,receipt,deny=True)
  rg=grant(su,R,'receive_city_commercial_source_inventory',rec,policy=loc,aux=listing,evidence=digest('receive'))
  handle=issue(rg,receipt);assert issue(rg,receipt)==handle
  issue(rg,uuid4(),deny=True)
  projection(su,R,handle,rg,rec)
  assert rpc(ou,R,'list_my_reviewed_packet_actions',{'p_limit':30})==[]
  rpc(ou,R,'resolve_my_reviewed_packet_action',{'p_handle':handle},error=('42501','P0002'))
  with db.transaction(force_rollback=True):
   db.execute('UPDATE gramsetu_ops_private.operation_grants SET revoked_at=clock_timestamp() WHERE id=%s',(rg,))
   assert rpc(su,R,'list_my_reviewed_packet_actions',{'p_limit':30})==[]
   rpc(su,R,'resolve_my_reviewed_packet_action',{'p_handle':handle},error=('42501','P0002'))
  r=rpc(su,R,'receive_city_commercial_source_inventory',rec,policy=loc,aux=listing,gid=rg);assert not r['replayed']
  assert rpc(su,R,'resolve_my_reviewed_packet_action',{'p_handle':handle})=={'status':'ALREADY_APPLIED'}
  issue(rg,receipt,deny=True)
  print('PASS opaque receipt projection/issuer exact replay, foreign/unknown/revoked grant denial, completed handle no internal args')
  rpc(su,R,'receive_city_commercial_source_inventory',rec,policy=loc,aux=listing,error=('42501',))
  assert rpc(su,R,'receive_city_commercial_source_inventory',rec,policy=loc,aux=listing,gid=rg)['replayed']
  lot=r['quarantine_lot_id'];assert val("SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s",lot)==0
  ins=dict(p_receipt=receipt,p_inspection=inspection,p_counted=4,p_accepted=3,p_confirmed=True)
  rpc(verifier,I,'inspect_city_commercial_source_inventory',ins,aux=inspection,error=('42501',))
  db.execute(packet,(inspection,receipt,listing,loc,shipment,verifier,independent_o,'INSPECT',4,3,digest('inspect'),uuid4()))
  ig=grant(verifier,I,'inspect_city_commercial_source_inventory',ins,aux=inspection,evidence=digest('inspect'))
  ih=issue(ig,inspection);projection(verifier,I,ih,ig,ins)
  with db.transaction(force_rollback=True):
   db.execute("INSERT INTO marketplace.city_commercial_inbound_packet_revocations(packet_id) VALUES(%s)",(receipt,))
   assert rpc(verifier,I,'list_my_reviewed_packet_actions',{'p_limit':30})==[]
   rpc(verifier,I,'resolve_my_reviewed_packet_action',{'p_handle':ih},error=('42501','P0002'))
   rpc(verifier,I,'inspect_city_commercial_source_inventory',ins,aux=inspection,gid=ig,error=('42501',))
   rpc(verifier,I,'inspect_city_commercial_source_inventory',ins,aux=inspection,error=('42501',))
  i=rpc(verifier,I,'inspect_city_commercial_source_inventory',ins,aux=inspection,gid=ig);assert i['accepted_quantity']==3 and i['quarantine_quantity']==1
  rpc(verifier,I,'inspect_city_commercial_source_inventory',ins,aux=inspection,error=('42501',))
  assert rpc(verifier,I,'inspect_city_commercial_source_inventory',ins,aux=inspection,gid=ig)['replayed']
  accepted=i['accepted_lot_id']
  assert val('SELECT marketplace.city_commercial_source_lineage_current(%s,%s,%s)',accepted,seller,sku) is True
  print('PASS typed physical inbound reviewed packet, quarantine, independent partial release, balanced lineage, replay/revocation rejection')
  fs,fr=f['franchise_site'],f['franchise_org'];receiver=uuid4()
  db.execute('INSERT INTO neon_auth."user"(id,"emailVerified") VALUES(%s,true)',(receiver,))
  member=val("INSERT INTO marketplace.organisation_members(organisation_id,user_id,member_role,membership_status) VALUES(%s,%s,'INVENTORY_OPERATOR','ACTIVE') RETURNING id",fr,receiver)
  route=val("INSERT INTO marketplace.inventory_transfer_routes(stock_owner_id,product_sku_id,source_location_id,destination_location_id,authorisation_status) VALUES(%s,%s,%s,%s,'VERIFIED') RETURNING id",seller,sku,loc,fs)
  for me,direction in [(f['seller_member'],'DISPATCH'),(member,'RECEIVE')]:db.execute("INSERT INTO marketplace.city_inventory_custody_authorizations(route_id,organisation_member_id,direction,approval_evidence_sha256,valid_until) VALUES(%s,%s,%s,%s,clock_timestamp()+interval '1 day')",(route,me,direction,digest(direction)))
  work=rpc(su,DSP,'list_city_inventory_custody_work',{'p_direction':'DISPATCH','p_limit':30});assert any(x['source_lot_id']==str(accepted) for x in work)
  rpc(su,DSP,'list_city_inventory_custody_work',{'p_direction':'RECEIVE','p_limit':30},error=('42501',))
  transfer=uuid4();dis=dict(p_transfer_id=transfer,p_route_id=route,p_source_lot_id=accepted,p_quantity=1,p_confirmed=True)
  manual=val("INSERT INTO marketplace.inventory_lots(organisation_id,product_sku_id,inventory_location_id,lot_code,quantity_received,quantity_available,lot_status) VALUES(%s,%s,%s,%s,1,1,'AVAILABLE') RETURNING id",seller,sku,loc,'QA manual untraced '+str(uuid4()))
  rpc(su,DSP,'dispatch_city_inventory_custody',{**dis,'p_source_lot_id':manual},policy=manual,aux=route,error=('42501',))
  with db.transaction(force_rollback=True):
   db.execute("INSERT INTO marketplace.city_commercial_inbound_packet_revocations(packet_id) VALUES(%s)",(inspection,))
   rpc(su,DSP,'dispatch_city_inventory_custody',dis,policy=accepted,aux=route,error=('42501',))
  print('PASS typed dispatch rejects untraced stock and revoked accepted source after exact signed grant')
  cg=grant(su,DSP,'dispatch_city_inventory_custody',dis,policy=accepted,aux=route,evidence=digest('dispatch review'))
  packet=custody_review(su,route,accepted,transfer,'dispatch_city_inventory_custody',1,None,digest('dispatch review'));dh=issue(cg,packet);projection(su,DSP,dh,cg,dis)
  with db.transaction(force_rollback=True):
   db.execute('INSERT INTO gramsetu_ops_private.custody_packet_revocations(packet_id) VALUES(%s)',(packet,))
   assert rpc(su,DSP,'list_my_reviewed_packet_actions',{'p_limit':30})==[]
   rpc(su,DSP,'resolve_my_reviewed_packet_action',{'p_handle':dh},error=('42501','P0002'))
   assert val('SELECT revoked_at IS NULL FROM gramsetu_ops_private.operation_grants WHERE id=%s',cg)
   rpc(su,DSP,'dispatch_city_inventory_custody',dis,policy=accepted,aux=route,gid=cg,error=('42501',))
   assert val('SELECT count(*) FROM marketplace.inventory_transfer_dispatches WHERE transfer_id=%s',transfer)==0
  rpc(su,DSP,'dispatch_city_inventory_custody',dis,policy=accepted,aux=route,error=('42501',))
  rpc(ou,DSP,'dispatch_city_inventory_custody',dis,policy=accepted,aux=route,gid=cg,claim_actor=ou,error=('42501',))
  assert rpc(su,DSP,'dispatch_city_inventory_custody',dis,policy=accepted,aux=route,gid=cg)['status']=='DISPATCHED'
  assert any(x['transfer_id']==str(transfer) for x in rpc(receiver,RCV,'list_city_inventory_custody_work',{'p_direction':'RECEIVE','p_limit':30}))
  rec2=dict(p_transfer_id=transfer,p_received_quantity=1,p_received_intact=True,p_confirmed=True)
  rpc(su,RCV,'receive_city_inventory_custody',rec2,error=('42501',))
  g2=grant(receiver,RCV,'receive_city_inventory_custody',rec2,evidence=digest('receive custody review'))
  p2=custody_review(receiver,route,accepted,transfer,'receive_city_inventory_custody',1,True,digest('receive custody review'));h2=issue(g2,p2);projection(receiver,RCV,h2,g2,rec2)
  rpc(su,RCV,'resolve_my_reviewed_packet_action',{'p_handle':h2},error=('42501','P0002'))
  with db.transaction(force_rollback=True):
   db.execute('INSERT INTO gramsetu_ops_private.custody_packet_revocations(packet_id) VALUES(%s)',(p2,))
   assert val('SELECT revoked_at IS NULL FROM gramsetu_ops_private.operation_grants WHERE id=%s',g2)
   rpc(receiver,RCV,'receive_city_inventory_custody',rec2,gid=g2,error=('42501',))
   assert val('SELECT count(*) FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s',transfer)==0
  rpc(receiver,RCV,'receive_city_inventory_custody',rec2,error=('42501',))
  r=rpc(receiver,RCV,'receive_city_inventory_custody',rec2,gid=g2);assert r['status']=='AVAILABLE'
  assert rpc(receiver,RCV,'resolve_my_reviewed_packet_action',{'p_handle':h2})=={'status':'ALREADY_APPLIED'}
  print('PASS atomic native custody dispatch/receipt after resolver: revoked packet denies still-current exact grant, foreign/unissued grant denied, rollback revoke restores valid action and exact same grant; no duplicate')
  dest=val('SELECT destination_lot_id FROM marketplace.inventory_transfer_receipts WHERE transfer_id=%s',transfer)
  assert val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',dest)==1 and val('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',accepted)==2
  assert val('SELECT marketplace.city_commercial_source_lineage_current(%s,%s,%s)',accepted,seller,sku) is True
  assert rpc(su,S,'list_my_city_commercial_stock_dashboard',{'p_limit':20}) is not None
  print('PASS all 15 typed wrapper routes including catalogue context/permissions/evidence, custody direction and stock dashboard')
  print('PASS typed independent dispatch/receive with server-reviewed digest only, destination 1, source 2, no commercial order')
  assert all(val('SELECT count(*) FROM marketplace.'+t)==0 for t in tables[-3:])
 admin();db.execute('ROLLBACK');assert val('SELECT gramsetu_ops_private.reviewed_wiring()') is False and [val('SELECT count(*) FROM marketplace.'+t) for t in tables]==before
 print('PASS outer rollback removes all temporary records and overrides')
finally:db.close()
