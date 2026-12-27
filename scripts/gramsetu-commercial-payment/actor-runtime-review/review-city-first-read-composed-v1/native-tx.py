"""Disposable socket-only test driver for the dedicated read transactions."""
import json
from pathlib import Path
import re
import sys
import psycopg
from psycopg.rows import dict_row

socket, database, role, read_only = sys.argv[1:]
socket_path = Path(socket).resolve()
assert socket_path.is_dir() and re.fullmatch(
    r"/(?:dev/shm|run/shm)/gs-city-native-race\.[A-Za-z0-9]+/socket", str(socket_path)
)
assert re.fullmatch(r"gramsetu_stock_test_[a-f0-9]{12}", database)
assert role in {"gs_first_read_guest_fixture", "gs_first_read_owner_fixture"}
assert read_only in {"true", "false"}
statements = {
    "SELECT current_database() AS database, current_user AS role, session_user AS login_role, "
    "current_setting('transaction_read_only') AS read_only",
    "SELECT marketplace.list_city_commercial_pickup_collection_offers($1::text,$2::text,$3::text,$4::integer) AS value",
    "SELECT set_config('request.jwt.claim.sub',$1::text,true) AS actor",
    "SELECT marketplace.list_my_city_commercial_orders($1::integer) AS value",
}

def response(message):
    print(json.dumps(message), flush=True)

try:
    with psycopg.connect(host=str(socket_path), hostaddr="", port=5432,
                         dbname=database, user=role, connect_timeout=2,
                         row_factory=dict_row) as connection:
        connection.execute("SET TRANSACTION READ ONLY" if read_only == "true" else "SET TRANSACTION READ WRITE")
        for line in sys.stdin:
            packet = json.loads(line)
            if packet == {"finish": True}:
                connection.commit()
                response({"committed": True})
                break
            statement = packet["query"]
            assert " ".join(statement.split()) in statements
            query = re.sub(r"\$[1-4]", "%s", statement)
            response({"rows": connection.execute(query, packet["args"]).fetchall()})
        else:
            connection.rollback()
except Exception as error:
    print(f"local fixture: {type(error).__name__}: {error}", file=sys.stderr)
    response({"failed": True})
    sys.exit(1)
