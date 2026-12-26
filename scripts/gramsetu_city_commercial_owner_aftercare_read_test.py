"""0201 private historical owner read: exact absent-release/role rejection and native projection.
No live release, real customer, or provider call is manufactured; positive host routing is mocked separately.
"""
from pathlib import Path
from uuid import uuid4
import psycopg
from psycopg.types.json import Jsonb

def exercise_city_commercial_owner_aftercare_read(db, buyer):
    def deny(sql,args=()):
        with db.transaction(force_rollback=True):
            try: db.execute(sql,args).fetchone()
            except psycopg.Error as exc: assert exc.sqlstate=='42501',exc.sqlstate
            else: raise AssertionError('unreviewed historical aftercare readable')
    statement='SELECT marketplace.read_my_city_pickup_aftercare(%s,NULL,50)'
    binding={'releaseId':str(uuid4()),'releasePacketSha256':'a'*64,'sourceSha':'b'*40,'deploymentProvider':'VERCEL','originalDeploymentId':'dpl_FixtureOnly','hostname':'fixture.invalid','backendBindingSha256':'c'*64,'neonProjectId':'qa','neonBranchId':'br-fixture','merchantAccountId':'acc_TestFixture'}
    with db.transaction(force_rollback=True):
        db.execute('RESET ROLE')
        sql=(Path(__file__).resolve().parents[1]/'gramsetu/marketplace/db/proposed/0201_city_commercial_owner_aftercare_read.sql').read_text()
        query=sql[sql.index(' SELECT coalesce(jsonb_agg(to_jsonb(w)'):sql.index(" RETURN jsonb_build_object('read_only'")]
        db.execute("CREATE OR REPLACE FUNCTION pg_temp.validate_aftercare_query() RETURNS jsonb LANGUAGE plpgsql STABLE AS $$ DECLARE actor uuid;rel marketplace.city_commercial_live_launch_releases;result jsonb;p_order uuid;p_limit integer:=50;BEGIN "+query+" RETURN result; END $$;")
        assert db.execute('SELECT pg_temp.validate_aftercare_query()').fetchone()[0]==[]
        db.execute("SELECT set_config('request.jwt.claim.sub',%s,true)",(str(buyer),))
        db.execute('SET LOCAL ROLE authenticated');deny(statement,(Jsonb(binding),));deny(statement,(Jsonb({}),));db.execute('RESET ROLE')
        db.execute('SET LOCAL ROLE anonymous');deny(statement,(Jsonb(binding),));db.execute('RESET ROLE')
    print('PASS 0201 actual native historical projection and exact absent release/anonymous deny; no live release simulated')
