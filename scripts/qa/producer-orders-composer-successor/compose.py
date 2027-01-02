"""Exact synthetic producer-orders caller composition successor.

Prior reviewed helpers remain immutable. This only admits the independently
reviewed C1 test driver and exact derived compositions; no runtime grant
or production code changes.
"""
from hashlib import sha256
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
QA = ROOT / "scripts/qa"
DRIVER = "a1c56ee97bad952f793206e9cd36a2cc4a70f6c16027c9f350a7a0e697e907f3"
OUTER = "009dea9595861ee2299beb6a723dbb45cee182cafb7e591fac455751a076145a"
OUTER_NEW = "46f2dfdbb44f22fa52a65bb309af8d1e3d5c8f229546f19917d33e2d52190207"
OUTER_PROGRAM = "394828f0e8f9937e7435d9989c644440a6cc9842f59aa30b2c6a3e7b70d706ed"
PHASE = "900a1b5f2209fcfb307a9cb5da365a634a83b746ca9f2021bead9edb3938d779"
PHASE_PROGRAM = "6388a70d155e5430d1b89b8009248f712ab85cbe1a4caede14bf61545bdc0a56"
DELIVERY = "9ccc4e23265eff08d422cde576b54999e8e8a4843fb37a73d5d73ee85fae8cd5"
DELIVERY_NEW = "538e94a33039cbbb175c3c1220f7dbb3c999e43a667161ff1fe8255d88729dce"
DELIVERY_INSERT = "545685f6293576e7024fc8c49e791f5498fcaeda9add51634a408c2e1c1b2b3c"
FINAL = "f564116f2b35404bdf62b3ce62388c6321bb95219e5b0f954d26d170c0efa76a"


def exact(raw, expected, code):
    if sha256(raw).hexdigest() != expected:
        raise ValueError(code)
    return raw


def replace_once(text, old, new):
    if text.count(old) != 1:
        raise ValueError("JOINED_SUCCESSOR_ANCHOR_MISMATCH")
    return text.replace(old, new)


def load_exact(raw, filename):
    ns = {"__name__": "reviewed_composer", "__file__": str(filename)}
    exec(compile(raw, "<exact-reviewed-composer>", "exec"), ns)
    return ns


def compose(raw):
    exact(raw, DRIVER, "JOINED_SOURCE_MISMATCH")
    outer_path = QA / "joined-child-status/compose.py"
    outer = exact(outer_path.read_bytes(), OUTER, "JOINED_PRIOR_OUTER_MISMATCH").decode()
    outer = replace_once(outer, "bbe1985e9ba5e71511ffc20ee231e2edc026399f1ef178bb2a455cf344dab4d5", DRIVER)
    program = load_exact(exact(outer.encode(), OUTER_NEW, "JOINED_DERIVED_OUTER_MISMATCH"), outer_path)["compose"](raw)
    exact(program.encode(), OUTER_PROGRAM, "JOINED_OUTER_PROGRAM_MISMATCH")

    phase_path = QA / "joined-phase-proposal/compose.py"
    phase = load_exact(exact(phase_path.read_bytes(), PHASE, "JOINED_PRIOR_PHASE_MISMATCH"), phase_path)
    count, before, report = phase["COUNT"], phase["BEFORE"], phase["REPORT"]
    if program.count(count) != 1 or program.count(before) != 1 or program.index(count) < program.index(before):
        raise ValueError("JOINED_PHASE_SITE_MISMATCH")
    program = program.replace(count, "").replace(before, count + report + before)
    exact(program.encode(), PHASE_PROGRAM, "JOINED_PHASE_PROGRAM_MISMATCH")

    delivery_path = QA / "delivery-application-successor/compose.py"
    exact(delivery_path.with_name("insertion.txt").read_bytes(), DELIVERY_INSERT, "JOINED_DELIVERY_INSERT_MISMATCH")
    delivery = exact(delivery_path.read_bytes(), DELIVERY, "JOINED_PRIOR_DELIVERY_MISMATCH").decode()
    delivery = replace_once(delivery, "b5ff7b65c005512cf82b50fde75707029bdd6cf5f82f6949d8b5e3eb0d9384d5", PHASE_PROGRAM)
    delivery = replace_once(delivery, "dict(ops_published=", "dict(producer_orders=")
    delivery = replace_once(delivery, "dict(delivery_application=delivery, ops_published=", "dict(delivery_application=delivery, producer_orders=")
    result = load_exact(exact(delivery.encode(), DELIVERY_NEW, "JOINED_DERIVED_DELIVERY_MISMATCH"), delivery_path)["compose"](program)
    exact(result.encode(), FINAL, "JOINED_FINAL_PROGRAM_MISMATCH")
    return result
