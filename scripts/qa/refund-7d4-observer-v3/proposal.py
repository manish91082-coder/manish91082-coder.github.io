"""Detached offline proposal. No browser, process, database or workflow start target."""
import ast
import dis
import hashlib
from pathlib import Path

BROWSER_SHA = "454867c76185fe02a956e290c1cdb49cc3bd88dc3a52cce3c21f26c8d12b12a7"
NATIVE_SHA = "dcb4200a9196ce1684522415f9ab508e4b0973d326ae70584d915f43e4cc24d4"
CHECKS = ("WIRING", "MARKETPLACE_COUNTS", "GRANTS_BINDING", "ISSUER_ROWS",
          "PROFILE_KEYS", "REFUND_SCOPE")
# Names are public test-stage labels, never derived from arguments or exception text.
STAGES = ((29, "PREFLIGHT"), (32, "BROWSER_SETUP"), (41, "BUYER_CHECKOUT"),
          (45, "SELLER_ACCEPT"), (56, "SIMULATED_CAPTURE"), (61, "SELLER_PACK"),
          (66, "COUNTER_HANDOVER"), (73, "BUYER_RECEIPT"), (86, "RETURN"),
          (90, "FINANCE_APPROVAL"), (100, "REFUND_LOOKUP"), (109, "REFUND_AFTERCARE"),
          (116, "RELOAD_AND_CLOSE"))


def pinned(path, digest):
    raw = Path(path).read_bytes()
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError("SOURCE_MISMATCH")
    return raw.decode("utf-8")


def span(node):
    return node.lineno, node.end_lineno, node.col_offset, node.end_col_offset


def catalogue(source):
    function, = [n for n in ast.parse(source).body
                 if isinstance(n, ast.FunctionDef) and n.name == "run_browser"]
    entries = {}

    def visit(node):
        if isinstance(node, (ast.FunctionDef, ast.Lambda, ast.ClassDef)) and node is not function:
            return
        if isinstance(node, (ast.Call, ast.Assert)):
            kind = "CALL" if isinstance(node, ast.Call) else "ASSERT"
            line, _, col, _ = span(node)
            stage = next(code for limit, code in STAGES if line <= limit)
            entries[kind, span(node)] = f"{stage}_{kind}_{line}_{col}"
        for child in ast.iter_child_nodes(node):
            visit(child)

    visit(function)
    if len(entries) != len(set(entries.values())):
        raise ValueError("NONUNIQUE_SITE")
    return entries


def site_for_instruction(ins, sites):
    kind = {"CALL": "CALL", "CALL_FUNCTION_EX": "CALL", "RAISE_VARARGS": "ASSERT"}.get(ins.opname)
    if kind is None or ins.positions is None:
        return "UNMAPPED"
    position = tuple(ins.positions)
    if None in position:
        return "UNMAPPED"
    if kind == "CALL":
        return sites.get((kind, position), "UNMAPPED")
    if ins.arg != 1:
        return "UNMAPPED"
    # CPython 3.12 attributes an assertion raise to the test expression.
    # A Python raise statement cannot occur inside an assert expression.
    line, end, col, end_col = position
    if (line, col) >= (end, end_col):
        return "UNMAPPED"
    candidates = [name for (tag, (start, stop, left, right)), name in sites.items()
                  if tag == "ASSERT" and (start, left) <= (line, col)
                  and (end, end_col) <= (stop, right)]
    return candidates[0] if len(candidates) == 1 else "UNMAPPED"


def classify(trace, expected_code, sites):
    """Parent call site only. Bind to the actual pinned function code object at setup."""
    while trace is not None:
        if trace.tb_frame.f_code is expected_code:
            # Python 3.11+ may leave tb_lasti on an inline cache for CALL.
            ops = dis.get_instructions(expected_code, show_caches=False)
            instruction = next((op for op in reversed(list(ops)) if op.offset <= trace.tb_lasti), None)
            return site_for_instruction(instruction, sites) if instruction else "UNMAPPED"
        trace = trace.tb_next
    return "UNMAPPED"


def rollback_probe(native_source):
    """Compile only the original six checks preceded by the actual outer ROLLBACK.
    Run only in a future reviewed native process with its own DB and before-counts.
    """
    if not __debug__:
        raise ValueError("OPTIMIZED")
    tree = ast.parse(native_source)
    rows = [n for n in ast.walk(tree) if isinstance(n, ast.Assert) and 651 <= n.lineno <= 656]
    rows.sort(key=lambda n: n.lineno)
    if [n.lineno for n in rows] != list(range(651, 657)):
        raise ValueError("CHECKS_MISMATCH")
    body = ast.parse("db.execute('ROLLBACK')\nrecord('OUTER_ROLLBACK_RETURNED')").body
    for key, assertion in zip(CHECKS, rows):
        body.append(assertion)
        body.extend(ast.parse(f"record({key!r})").body)
    return compile(ast.fix_missing_locations(ast.Module(body, [])), "<outer-proof>", "exec", optimize=0)


def rollback_status(events, exit_code, stage_failure):
    expected = ("OUTER_ROLLBACK_RETURNED", *CHECKS)
    complete = type(events) is tuple and events == expected
    ordinary_exit = type(exit_code) is int and ((exit_code == 0 and stage_failure is False)
                                              or (exit_code == 1 and stage_failure is True))
    return "VERIFIED" if ordinary_exit and complete else "UNVERIFIED"
