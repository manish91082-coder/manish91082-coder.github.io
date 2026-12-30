"""Fixed-vocabulary evidence for the isolated 7d4 fixture. No arguments or SQL are logged."""
import json
import os

BROWSER_PHASES = {
    80: "RETURN_REQUEST", 81: "BUYER_RETURN_INITIAL_READ",
    82: "SELLER_RETURN_QUEUE", 83: "SELLER_RETURN_APPROVAL",
    84: "COUNTER_RETURN_QUEUE", 85: "COUNTER_RECEIPT",
    86: "BUYER_RETURN_RECEIVED_READ", 90: "REFUND_APPROVAL",
    98: "OWNER_REFUND_LIST", 99: "OWNER_REFUND_READ",
    100: "FINANCE_REFUND_LIST_OR_READ", 103: "SIMULATED_REFUND_RUN",
    104: "OWNER_REFUND_RESULT", 105: "FINANCE_REFUND_RESULT",
    106: "OTHER_OWNER_LIST", 107: "FINANCE_SCOPE_CHANGE",
    108: "FINANCE_READ_AFTER_CHANGE", 109: "OWNER_FINAL_READ",
    112: "ORDER_RECEIPT_RELOAD",
}


def classify(error, driver_file):
    phase = "NATIVE_OR_FIXTURE"
    trace = error.__traceback__
    while trace is not None:
        code = trace.tb_frame.f_code
        if code.co_filename == driver_file and code.co_name == "run_browser":
            phase = BROWSER_PHASES.get(trace.tb_lineno, "OTHER_BROWSER_STEP")
        trace = trace.tb_next
    if isinstance(error, AssertionError):
        category = "ASSERTION"
    elif isinstance(error, TimeoutError) or type(error).__name__ == "TimeoutError":
        category = "TIMEOUT"
    elif getattr(error, "sqlstate", None) in ("42501", "22023", "P0002", "55000", "23505"):
        category = "KNOWN_DB_ERROR"
    else:
        category = "OTHER_ERROR"
    return phase, category


def write_event(record):
    # The reviewed supervisor must provide a fresh owner-only regular file.
    with open(os.environ["GS_7D4_DIAGNOSTIC_RECORD"], "a", encoding="ascii") as stream:
        stream.write(json.dumps(record, separators=(",", ":")) + "\n")
        stream.flush()


def failure(error, driver_file, ordinal):
    phase, category = classify(error, driver_file)
    write_event({"event": "STAGE_FAILURE", "phase": phase, "category": category,
                 "request_ordinal": ordinal if type(ordinal) is int and 1 <= ordinal <= 100 else None})


def rollback(verified):
    write_event({"event": "OUTER_ROLLBACK", "state": "VERIFIED" if verified is True else "UNVERIFIED"})
