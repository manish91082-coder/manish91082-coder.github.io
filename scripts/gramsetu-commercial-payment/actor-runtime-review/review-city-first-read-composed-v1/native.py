"""Exercise the typed City read ports with dedicated disposable PostgreSQL logins."""
import inspect
import json
import subprocess
from hashlib import sha256
from pathlib import Path
import sys
from uuid import uuid4

import psycopg
from psycopg import sql
from psycopg.types.json import Jsonb
import gramsetu_city_commercial_checkout_integration_test as checkout
import gramsetu_city_commercial_fixture as fixture

socket = Path(sys.argv[1]).resolve()
assert socket.parent.name.startswith('gs-city-native-race.') and socket.is_relative_to('/dev/shm')
conn = dict(host=str(socket), hostaddr='', port=5432, user='gramsetu_test', connect_timeout=5)
with psycopg.connect(dbname='postgres', autocommit=True, **conn) as admin:
    assert admin.execute('SHOW listen_addresses').fetchone() == ('',)
    assert admin.execute('SELECT inet_server_addr()').fetchone() == (None,)
    admin.execute('CREATE ROLE authenticated; CREATE ROLE anonymous')

def value(db, statement, args=()):
    return db.execute(statement, args).fetchone()[0]

def actor(db, user):
    value(db, "SELECT set_config('request.jwt.claim.sub',%s,true)", (str(user),))
    db.execute('SET LOCAL ROLE authenticated')

def digest(label):
    return sha256(label.encode()).hexdigest()


def prepare(db, f, scope, slot, lot, approval):
    buyer = f['buyer_user']
    db.execute("UPDATE marketplace.assisted_pickup_slots SET capacity=2,remaining_capacity=2 WHERE id=%s", (slot,))
    actor(db, buyer)
    quote = value(db, 'SELECT marketplace.read_my_city_commercial_pickup_quote(%s,%s,1)', (scope,slot))
    order = value(db, 'SELECT marketplace.submit_my_city_commercial_pickup(%s,%s,%s,1,%s,%s,true)',
                  (uuid4(),scope,slot,Jsonb(quote),digest('local synthetic pickup proof')))
    db.execute('RESET ROLE')
    return dict(order=str(order), buyer=str(buyer), other=str(f['other_user']), scope=str(scope))

# Only this socket-only clone commits the fixture to let both sessions see it.
fixture_src = inspect.getsource(fixture.city_commercial_fixture)
assert fixture_src.count('db.transaction(force_rollback=True)') == 1
fixture_src = fixture_src.replace('db.transaction(force_rollback=True)','db.transaction()',1)
fixture_ns = vars(fixture).copy()
exec(compile(fixture_src,'disposable concurrent fixture','exec'), fixture_ns)
prefix,separator,_ = inspect.getsource(checkout.exercise_city_commercial_checkout).partition('        exercise_city_commercial_collection_browse(db,scope)')
assert separator
start=prefix.index('        with db.transaction(force_rollback=True):',prefix.index('# no reviewed lot yet'))
end=prefix.index('        db.execute("INSERT INTO marketplace.city_commercial_lot_evidence',prefix.index("        print('PASS copied inspection"))
prefix=prefix[:start]+prefix[end:]
prefix=prefix.replace("dispatch_city_inventory_custody(%s,%s,%s,1,%s,true)", "dispatch_city_inventory_custody(%s,%s,%s,2,%s,true)")
prefix=prefix.replace("receive_city_inventory_custody(%s,1,true,%s,true)", "receive_city_inventory_custody(%s,2,true,%s,true)")
prefix=prefix.replace("(lot,))==1", "(lot,))==2").replace("(source_lot,))==1", "(source_lot,))==0")
prefix+='        return prepare(db,f,scope,slot,lot,site_approval)\n'
checkout_ns={**vars(checkout), 'city_commercial_fixture':fixture_ns['city_commercial_fixture'], 'prepare':prepare}
exec(compile(prefix,'disposable checkout prefix','exec'),checkout_ns)
db_files = Path('gramsetu/marketplace/db')
migrations = (db_files/'checks/p0_checkout_replay_order.txt').read_text().splitlines()

target = migrations.index('proposed/0212_city_pickup_centre_availability.sql')
name='gramsetu_stock_test_'+uuid4().hex[:12]
with psycopg.connect(dbname='postgres', autocommit=True, **conn) as admin:
    admin.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(name)))
    admin.execute("CREATE ROLE gs_first_read_guest_fixture LOGIN; CREATE ROLE gs_first_read_owner_fixture LOGIN")
open_db=lambda: psycopg.connect(dbname=name, autocommit=True, **conn)
with open_db() as db:
    db.execute("""CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id uuid PRIMARY KEY);
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;""")
    for migration in migrations[:target+1]:
        db.execute((db_files/migration).read_text())
    context=checkout_ns['exercise_city_commercial_checkout'](db)
    db.execute("""GRANT USAGE ON SCHEMA marketplace TO gs_first_read_guest_fixture, gs_first_read_owner_fixture;
      GRANT EXECUTE ON FUNCTION marketplace.list_city_commercial_pickup_collection_offers(text,text,text,integer) TO gs_first_read_guest_fixture;
      GRANT EXECUTE ON FUNCTION marketplace.list_my_city_commercial_orders(integer) TO gs_first_read_owner_fixture""")
    for role,own,other in (
        ('gs_first_read_guest_fixture','list_city_commercial_pickup_collection_offers(text,text,text,integer)','list_my_city_commercial_orders(integer)'),
        ('gs_first_read_owner_fixture','list_my_city_commercial_orders(integer)','list_city_commercial_pickup_collection_offers(text,text,text,integer)')
    ):
        assert value(db,"SELECT has_function_privilege(%s,%s,'EXECUTE')",(role,'marketplace.'+own))
        assert not value(db,"SELECT has_function_privilege(%s,%s,'EXECUTE')",(role,'marketplace.'+other))
        assert not value(db,"SELECT has_function_privilege(%s,'marketplace.read_my_city_commercial_customer_receipt(uuid)','EXECUTE')",(role,))
        assert not value(db,"SELECT has_table_privilege(%s,'marketplace.orders','SELECT,UPDATE,INSERT,DELETE')",(role,))

    def snapshot():
        return db.execute("""SELECT (SELECT count(*) FROM marketplace.orders),
          (SELECT count(*) FROM marketplace.payments),
          (SELECT count(*) FROM marketplace.inventory_movements),
          (SELECT count(*) FROM marketplace.stock_reservations),
          (SELECT count(*) FROM marketplace.city_commercial_customer_receipts)""").fetchone()
    before=snapshot()
    script=Path(__file__).with_name('native.mjs')
    p=subprocess.run(['node',str(script),json.dumps({**context,'socket':str(socket),'database':name})],
      text=True,capture_output=True,timeout=45)
    print(p.stdout,end='')
    if p.returncode:
        print(p.stderr.strip(),file=sys.stderr)
    assert p.returncode==0
    assert snapshot()==before and before[0]==1 and before[1]==before[-1]==0
    print('PASS distinct local PostgreSQL login grants and canonical fixture unchanged')
