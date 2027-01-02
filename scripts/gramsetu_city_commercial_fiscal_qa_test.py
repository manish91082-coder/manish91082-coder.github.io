from uuid import uuid4
from hashlib import sha256
import psycopg
def exercise_city_commercial_fiscal_qa(db,order,buyer,other,seller,verifier,finance,ops,scope):
    def run(q,*a):return db.execute(q,a)
    def one(q,*a):return run(q,*a).fetchone()[0]
    def actor(u):run('RESET ROLE');run("SELECT set_config('request.jwt.claim.sub',%s,true)",str(u));run('SET LOCAL ROLE authenticated')
    def deny(code,q,*a):
        with db.transaction(force_rollback=True):
            try:run(q,*a)
            except psycopg.Error as e:assert e.sqlstate==code,(e.sqlstate,str(e))
            else:raise AssertionError('unexpected success')
    read='SELECT marketplace.read_my_city_commercial_fiscal_qa_draft(%s)'
    issue='SELECT marketplace.issue_city_commercial_fiscal_qa_draft(%s,%s,%s,true)'
    with db.transaction(force_rollback=True):
        actor(buyer);assert one(read,order) is None
        receipt=one('SELECT marketplace.read_my_city_commercial_customer_receipt(%s)',order);assert receipt['captureMinor']==3000
        run('RESET ROLE')
        issuer=one('SELECT seller_organisation_id FROM marketplace.orders WHERE id=%s',order)
        doc=one("""INSERT INTO marketplace.city_commercial_fiscal_policies(offer_scope_id,issuer_org_id,mode,version,document_kind,issuer_legal_review_sha256,registration_review_sha256,tax_classification_review_sha256,template_sha256,numbering_review_sha256,recipient_privacy_review_sha256,credit_note_review_sha256,e_invoice_applicability,e_invoice_review_sha256,private_evidence_reference,verifier_id,finance_id,ops_id,reviewed_at,expires_at)
          VALUES(%s,%s,'test',1,'TAX_INVOICE',%s,%s,%s,%s,%s,%s,%s,'NOT_REQUIRED',%s,%s,%s,%s,%s,clock_timestamp(),clock_timestamp()+interval '1 hour') RETURNING id""",scope,issuer,*[sha256(str(i).encode()).hexdigest() for i in range(8)],uuid4(),verifier,finance,ops)
        req=uuid4();actor(buyer);deny('42501',issue,order,doc,req)
        actor(other);deny('42501',issue,order,doc,req)
        actor(seller);deny('55000',issue,order,uuid4(),req)
        run('RESET ROLE')
        with db.transaction(force_rollback=True):
            run('INSERT INTO marketplace.city_commercial_fiscal_policy_revocations(policy_id,reason_sha256) VALUES(%s,%s)',doc,'a'*64)
            actor(seller);deny('55000',issue,order,doc,req);run('RESET ROLE')
        actor(seller);rid=one(issue,order,doc,req);assert one(issue,order,doc,req)==rid;deny('22023',issue,order,doc,uuid4());assert one(read,order) is None
        actor(buyer);draft=one(read,order);assert draft['draftId']==str(rid) and draft['draftNumber'].startswith('QA-DRAFT-') and draft['testOnly'] is True
        assert draft['taxInvoice'] is False and draft['governmentValidated'] is False and draft['fiscalSerial'] is False and draft['totalMinor']==3000
        assert draft['subtotalMinor']+draft['taxMinor']+draft['fulfilmentMinor']==draft['totalMinor']
        actor(other);assert one(read,order) is None;deny('42501','SELECT * FROM marketplace.city_commercial_fiscal_qa_drafts')
        run('RESET ROLE');deny('55000',"UPDATE marketplace.city_commercial_fiscal_qa_drafts SET qa_number='QA-DRAFT-99' WHERE id=%s",rid)
        deny('55000',"""INSERT INTO marketplace.city_commercial_reviewed_fiscal_documents(order_id,policy_id,issuer_org_id,issue_fiscal_year,issued_serial,issued_at,currency,subtotal_minor,tax_minor,fulfilment_minor,total_minor,verified_document_sha256,private_document_reference,issuer_signature_review_sha256) VALUES(%s,%s,%s,'2026-27','QA',clock_timestamp(),'INR',2500,0,500,3000,%s,%s,%s)""",order,doc,issuer,'a'*64,uuid4(),'b'*64)
        assert one('SELECT count(*) FROM marketplace.city_commercial_reviewed_fiscal_documents')==0
    print('PASS 0200 exact seller-issued QA fiscal draft, owner-only read, immutable numbering, replay, revoked policy, no live fiscal issuance')
