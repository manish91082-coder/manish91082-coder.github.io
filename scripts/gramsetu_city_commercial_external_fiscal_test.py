from uuid import uuid4
from hashlib import sha256
import psycopg
def exercise_city_external_fiscal_document_boundary(db,order,buyer,other):
    def one(q,*a):return db.execute(q,a).fetchone()[0]
    def actor(u):db.execute('RESET ROLE');db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(u),));db.execute('SET LOCAL ROLE authenticated')
    def deny(code,q,*a):
        with db.transaction(force_rollback=True):
            try:db.execute(q,a)
            except psycopg.Error as e:assert e.sqlstate==code,(e.sqlstate,str(e))
            else:raise AssertionError('unexpected external fiscal action')
    db.execute('RESET ROLE')
    assert one('SELECT marketplace.require_city_external_fiscal_document(%s)',order) is True
    assert one('SELECT marketplace.lock_city_external_fiscal_review(%s,%s,true)',uuid4(),order) is False
    deny('55000','SELECT marketplace.admit_city_external_fiscal_document(%s)',uuid4())
    actor(buyer);assert one('SELECT marketplace.read_my_city_external_fiscal_document(%s)',order) is None
    deny('42501','SELECT * FROM marketplace.city_commercial_external_fiscal_reviews')
    deny('42501','SELECT marketplace.admit_city_external_fiscal_document(%s)',uuid4())
    actor(other);assert one('SELECT marketplace.read_my_city_external_fiscal_document(%s)',order) is None
    db.execute('RESET ROLE')
    assert one('SELECT count(*) FROM marketplace.city_commercial_reviewed_fiscal_documents')==0
    print('PASS 0202 test pickup unchanged; test mode no external fiscal admission, no owner or foreign retrieval, no direct client review access')
