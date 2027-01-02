import json
import sys

EXPECTED = {
    'browser_captures': 2,
    'independent_backends': 3,
    'observed_blocked_peer': True,
    'unique_orders': 2,
    'typed_owner_receipt': True,
    'wrong_actor_and_session_denials': True,
    'stock_slot_restored_once': True,
    'sibling_unchanged': True,
    'ledger_balanced': True,
    'rollback_retry_fenced': True,
    'second_offer_stock_and_slot_rollback': True,
    'cancel_scope_denied': True,
    'residual_rows': 0,
}

with open(sys.argv[1], encoding='utf-8') as stream:
    received = json.load(stream)
if not isinstance(received, dict) or received.keys() != EXPECTED.keys():
    raise SystemExit('FAIL detached summary exact key set')
if any(type(received[k]) is not type(v) or received[k] != v for k, v in EXPECTED.items()):
    raise SystemExit('FAIL detached summary required values')
print(json.dumps(received, separators=(',', ':'), sort_keys=True))
