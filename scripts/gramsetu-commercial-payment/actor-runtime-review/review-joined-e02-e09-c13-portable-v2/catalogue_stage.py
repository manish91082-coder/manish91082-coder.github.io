"""Joined synthetic current actor catalogue/stock stage; no real stock or sale."""
from uuid import UUID,uuid4
from hashlib import sha256
import base64,struct,zlib
from review_local_errors import DBError,Jsonb
class JoinedCatalogueStage:
    def __init__(self,n,actors,eids,docids):
        self.n=n;self.db=n['db'];self.val=n['val'];self.admin=n['admin'];self.rpc=n['rpc'];self.grant=n['grant'];self.issue=n['issue'];self.digest=n['digest'];self.actors=actors;self.eids=eids;self.docids=docids
        self.lanes={r:n[k] for r,k in [('SELLER','S'),('PRODUCER','P'),('VERIFIER','V'),('OPS','O')]};self.details=None;self.draft=None;self.manifest=None;self.pub=None;self.lot=None;self.calls=[]
    def setup(self):
        assert self.details is None and len(self.eids)==6 and len(self.docids)==18;self.admin();a=self.actors;v=self.val
        for role in ('BUYER','PRODUCER','SELLER','FRANCHISE','DISTRIBUTOR'):
            assert v('SELECT count(*) FROM marketplace.city_commercial_actor_activations WHERE enrollment_id=%s AND actor_user_id=%s AND role=%s AND marketplace.city_commercial_actor_activation_is_current(id)',self.eids[role],a[role],role)==1
        assert v('SELECT count(*) FROM marketplace.city_commercial_catalogue_submissions')==0 and v('SELECT count(*) FROM marketplace.inventory_lots')==0
        seller,loc=self.db.execute("SELECT organisation_id,inventory_location_id FROM marketplace.city_commercial_actor_activations WHERE enrollment_id=%s AND actor_user_id=%s AND role='SELLER'",(self.eids['SELLER'],a['SELLER'])).fetchone()
        producer,site=self.db.execute("SELECT organisation_id,producer_site_id FROM marketplace.city_commercial_actor_activations WHERE enrollment_id=%s AND actor_user_id=%s AND role='PRODUCER'",(self.eids['PRODUCER'],a['PRODUCER'])).fetchone()
        assert seller!=producer and loc and site
        family=v("INSERT INTO marketplace.catalogue_families(family_name,category_code,category_group,record_class) VALUES('QA commercial art','ART','handicraft','OWNER_SUPPLIED_PROFILE') RETURNING id")
        terms='QA synthetic reviewed local terms; no actual supplier commitment';termsSha=self.digest(terms)
        policy=v("INSERT INTO marketplace.city_commercial_catalogue_policies(mode,category_code,approval_sha256,supply_terms_sha256,required_compliance_types,effective_at,expires_at,enabled) VALUES('test','ART',%s,%s,ARRAY['QA_ART'],clock_timestamp(),clock_timestamp()+interval '1 day',true) RETURNING id",self.digest('joined synthetic approval'),termsSha)
        self.db.execute("INSERT INTO marketplace.listing_draft_site_access(location_id,user_id,capability) VALUES(%s,%s,'AUTHOR'),(%s,%s,'REVIEWER')",(loc,a['SELLER'],loc,a['VERIFIER']))
        v("INSERT INTO marketplace.city_commercial_catalogue_source_discovery_grants(seller_organisation_id,seller_location_id,producer_organisation_id,producer_site_id,consent_evidence_sha256,expires_at) VALUES(%s,%s,%s,%s,%s,clock_timestamp()+interval '1 hour') RETURNING id",seller,loc,producer,site,self.digest('joined synthetic discovery consent'))
        self.details=dict(location=loc,site=site,family=family,policy=policy,seller=seller,producer=producer,termsText=terms,termsSha=termsSha)
        print('PASS joined exact browser-enrolled actor activation IDs and newly generated seller/producer sites (no preseeded listing/stock)',flush=True)
        return self.details
    def accepts(self,method,role):
        return self.details is not None and method in {'read_my_city_commercial_catalogue_context','list_my_city_commercial_catalogue_work','read_my_city_commercial_catalogue_permissions','submit_city_commercial_catalogue_draft','confirm_city_commercial_catalogue_producer','read_city_commercial_catalogue_review_evidence','review_city_commercial_catalogue','publish_city_commercial_catalogue','list_my_city_commercial_stock_dashboard'}
    def call(self,role,method,args):
        d=self.details;a=self.actors;kw={};allowed=False;lane=self.lanes.get(role)
        if method=='list_my_city_commercial_catalogue_work':allowed=role in self.lanes and args=={'p_limit':30}
        elif method=='read_my_city_commercial_catalogue_permissions':allowed=role in self.lanes and self.draft is not None and args=={'p_draft':str(self.draft)}
        elif method=='read_my_city_commercial_catalogue_context':allowed=role=='SELLER' and set(args)=={'p_category','p_search','p_limit'} and args['p_category']=='ART' and args['p_limit']==30 and isinstance(args['p_search'],str) and len(args['p_search'])<=100
        elif method=='submit_city_commercial_catalogue_draft':
            expected=dict(p_policy=str(d['policy']),p_location=str(d['location']),p_family=str(d['family']),p_producer_site=str(d['site']),p_name='QA woven item',p_variant='blue',p_quantity=1,p_unit='piece',p_materials='QA cotton',p_activity='MADE',p_price_minor=2500,p_confirmed=True,p_draft=args.get('p_draft'))
            allowed=role=='SELLER' and args==expected and self.draft is None;kw={'policy':d['policy'],'aux':d['location']}
            if allowed:UUID(args['p_draft'])
        elif method=='confirm_city_commercial_catalogue_producer':allowed=role=='PRODUCER' and self.draft is not None and args=={'p_draft':str(self.draft),'p_request':args.get('p_request'),'p_confirmed':True};kw={'policy':d['policy']}
        elif method=='read_city_commercial_catalogue_review_evidence':allowed=role=='VERIFIER' and self.manifest is not None and args=={'p_draft':str(self.draft),'p_manifest':str(self.manifest)};kw={'aux':self.manifest}
        elif method=='review_city_commercial_catalogue':allowed=role=='VERIFIER' and self.manifest is not None and args=={'p_draft':str(self.draft),'p_manifest':str(self.manifest),'p_request':args.get('p_request'),'p_confirmed':True};kw={'aux':self.manifest}
        elif method=='publish_city_commercial_catalogue':allowed=role=='OPS' and self.manifest is not None and self.pub is None and args=={'p_draft':str(self.draft),'p_request':args.get('p_request'),'p_confirmed':True}
        elif method=='list_my_city_commercial_stock_dashboard':allowed=role=='SELLER' and args=={'p_limit':20}
        if not allowed:return 403,None
        if 'p_request' in args:UUID(args['p_request'])
        try:
            value=self.rpc(a[role],lane,method,args,**kw);self.calls.append((role,method))
            if method=='submit_city_commercial_catalogue_draft':
                self.draft=UUID(str(value));assert self.draft==UUID(args['p_draft']);assert self.rpc(a[role],lane,method,args,**kw)==self.draft
                assert self.val('SELECT count(*) FROM marketplace.city_commercial_catalogue_submissions WHERE draft_id=%s AND author_id=%s AND seller_id=%s AND producer_id=%s',self.draft,a['SELLER'],d['seller'],d['producer'])==1
            elif method in ('confirm_city_commercial_catalogue_producer','review_city_commercial_catalogue'):
                assert UUID(str(value))==self.draft;assert self.rpc(a[role],lane,method,args,**kw)==self.draft
            elif method=='publish_city_commercial_catalogue':
                assert value['sale_ready'] is False;self.pub=value;assert self.rpc(a[role],lane,method,args,**kw)==value
            return 200,value
        except DBError as e:
            print('joined native deny '+role+' '+method+' '+e.sqlstate,flush=True);raise
    def artifact(self,role,kind,args):
        d=self.details
        if d is None:return None
        if kind=='terms' and role=='PRODUCER' and args=={'policyId':str(d['policy']),'termsSha256':d['termsSha']}:return {'text':d['termsText']}
        if kind=='evidence' and role=='VERIFIER' and self.manifest and args=={'draftId':str(self.draft),'manifestId':str(self.manifest),'manifestSha256':self.manifestSha}:return self.evidence_bytes
        return None
    def evidence(self):
        assert self.draft and self.manifest is None and ('PRODUCER','confirm_city_commercial_catalogue_producer') in self.calls;self.admin();a=self.actors
        assert self.val('SELECT count(*) FROM marketplace.city_commercial_catalogue_producer_consents WHERE draft_id=%s AND producer_actor_id=%s',self.draft,a['PRODUCER'])==1
        def chunk(t,b):return struct.pack('!I',len(b))+t+b+struct.pack('!I',zlib.crc32(t+b)&0xffffffff)
        png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('!IIBBBBB',8,8,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(b''.join(b'\x00'+bytes([20,40,80])*8 for _ in range(8))))+chunk(b'IEND',b'')
        e={'manifestText':'QA synthetic manifest, not real provenance','originText':'QA synthetic origin, not verified real village','rightsText':'QA synthetic test bytes only, no commercial rights','complianceTexts':{'QA_ART':'QA synthetic compliance, no real certification'},'mediaType':'image/png','mediaBase64':base64.b64encode(png).decode()};self.evidence_bytes=e;self.manifestSha=self.digest(e['manifestText'])
        self.manifest=self.val("INSERT INTO marketplace.city_commercial_catalogue_evidence_manifests(draft_id,private_evidence_reference,manifest_sha256,origin_private_object_key,origin_sha256,media_object_key,media_sha256,media_rights_basis,rights_evidence_sha256,compliance_evidence,expires_at) VALUES(%s,%s,%s,%s,%s,%s,%s,'QA synthetic rights',%s,%s,clock_timestamp()+interval '1 day') RETURNING id",self.draft,uuid4(),self.manifestSha,'private/qa/origin',self.digest(e['originText']),'public/qa/media',sha256(png).hexdigest(),self.digest(e['rightsText']),Jsonb({'QA_ART':self.digest(e['complianceTexts']['QA_ART'])}))
        return {'draft':self.draft,'manifest':self.manifest,'manifestSha':self.manifestSha}
    def stock(self):
        assert self.pub and self.lot is None;self.admin();a=self.actors;d=self.details;v=self.val;n=self.n;sku,listing=self.pub['sku_id'],self.pub['listing_id'];su,ver=a['SELLER'],a['VERIFIER'];R,I=n['R'],n['I'];independent_o=n['independent_o']
        assert v('SELECT count(*) FROM marketplace.city_commercial_catalogue_publications WHERE draft_id=%s AND approved_by=%s',self.draft,a['OPS'])==1
        self.db.execute("INSERT INTO marketplace.fulfilment_handling_policies(product_sku_id,handling_class,requires_lot_expiry,verification_status) VALUES(%s,'AMBIENT',false,'VERIFIED')",(sku,))
        receipt,shipment,inspection=uuid4(),uuid4(),uuid4();loc=d['location'];rec=dict(p_listing=listing,p_location=loc,p_receipt=receipt,p_shipment_ref=shipment,p_quantity=4,p_confirmed=True)
        self.rpc(su,R,'receive_city_commercial_source_inventory',rec,policy=loc,aux=listing,error=('42501',))
        packet="INSERT INTO marketplace.city_commercial_inbound_packets(id,receipt_id,listing_id,location_id,shipment_ref,actor_id,approved_by,mode,operation,counted,accepted,evidence_sha256,evidence_reference,valid_until) VALUES(%s,%s,%s,%s,%s,%s,%s,'test',%s,%s,%s,%s,%s,clock_timestamp()+interval '1 hour')"
        self.db.execute(packet,(receipt,receipt,listing,loc,shipment,su,independent_o,'RECEIVE',4,None,self.digest('joined receive'),uuid4()))
        self.rpc(a['OUTSIDER'],R,'receive_city_commercial_source_inventory',rec,policy=loc,aux=listing,error=('42501',))
        rg=self.grant(su,R,'receive_city_commercial_source_inventory',rec,policy=loc,aux=listing,evidence=self.digest('joined receive'));handle=self.issue(rg,receipt);assert self.issue(rg,receipt)==handle
        r=self.rpc(su,R,'receive_city_commercial_source_inventory',rec,policy=loc,aux=listing,gid=rg);assert not r['replayed'];assert self.rpc(su,R,'receive_city_commercial_source_inventory',rec,policy=loc,aux=listing,gid=rg)['replayed'];assert v('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',r['quarantine_lot_id'])==0
        ins=dict(p_receipt=receipt,p_inspection=inspection,p_counted=4,p_accepted=3,p_confirmed=True);self.rpc(ver,I,'inspect_city_commercial_source_inventory',ins,aux=inspection,error=('42501',))
        self.db.execute(packet,(inspection,receipt,listing,loc,shipment,ver,independent_o,'INSPECT',4,3,self.digest('joined inspect'),uuid4()));ig=self.grant(ver,I,'inspect_city_commercial_source_inventory',ins,aux=inspection,evidence=self.digest('joined inspect'));self.issue(ig,inspection)
        self.rpc(su,I,'inspect_city_commercial_source_inventory',ins,aux=inspection,error=('42501',));i=self.rpc(ver,I,'inspect_city_commercial_source_inventory',ins,aux=inspection,gid=ig);assert i['accepted_quantity']==3 and i['quarantine_quantity']==1;assert self.rpc(ver,I,'inspect_city_commercial_source_inventory',ins,aux=inspection,gid=ig)['replayed']
        self.lot=UUID(i['accepted_lot_id']);assert v('SELECT marketplace.city_commercial_source_lineage_current(%s,%s,%s)',self.lot,d['seller'],sku) is True;assert v('SELECT quantity_available FROM marketplace.inventory_lots WHERE id=%s',self.lot)==3
        assert v('SELECT count(*) FROM marketplace.orders')==0 and v('SELECT count(*) FROM marketplace.payments')==0
        print('PASS joined same browser-enrolled seller/producer SKU, 4 quarantined, independent 3 accepted/1 held, exact replay and foreign denial',flush=True)
        return {'lot':self.lot}
    def verify_final(self):
        assert self.lot and self.pub and self.details and all(x in self.calls for x in [('SELLER','submit_city_commercial_catalogue_draft'),('PRODUCER','confirm_city_commercial_catalogue_producer'),('VERIFIER','review_city_commercial_catalogue'),('OPS','publish_city_commercial_catalogue'),('SELLER','list_my_city_commercial_stock_dashboard')])
        assert self.calls.count(('SELLER','submit_city_commercial_catalogue_draft'))==1
        self.rpc(self.actors['OUTSIDER'],self.lanes['SELLER'],'list_my_city_commercial_catalogue_work',{'p_limit':30},error=('42501',));self.rpc(self.actors['OUTSIDER'],self.lanes['SELLER'],'list_my_city_commercial_stock_dashboard',{'p_limit':30},error=('42501',))
        assert self.val('SELECT count(*) FROM marketplace.city_commercial_catalogue_submissions')==1 and self.val('SELECT count(*) FROM marketplace.city_commercial_catalogue_publications')==1
        assert self.val('SELECT count(*) FROM marketplace.orders')==0 and self.val('SELECT count(*) FROM marketplace.payments')==0
        print('PASS one same-identity joined browser registration to catalogue/publish/stock, no sale or commerce',flush=True)
