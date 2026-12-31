"""Execute only the independently pinned synthetic C1 composition."""
import hashlib
import sys
from pathlib import Path


def main():
    folder = Path(__file__).resolve().parent
    root = folder.parents[2]
    driver = root / "gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py"
    helper = (folder / "compose.py").read_bytes()
    if hashlib.sha256(helper).hexdigest() != "d49bcded3eebe44bebc78651b2fd2eebfa7d8e56ad50cd7351ba070ad6ac323f":
        raise ValueError("composer mismatch")
    bindings = {"__name__": "reviewed_composer", "__file__": str(folder / "compose.py")}
    exec(compile(helper, "<composer>", "exec"), bindings)
    program = bindings["compose"](driver.read_bytes())
    print("JOINED_PHASE_COUNTS: child-output-derived diagnostics only; FULL is not a receipt or proof of rollback.", flush=True)
    sys.argv = [str(driver)]
    sys.path[0] = str(driver.parent)
    exec(compile(program, str(driver), "exec"), {"__file__": str(driver), "__name__": "__main__", "__package__": None})


if __name__ == "__main__":
    try:
        main()
    except Exception:
        print("JOINED_CALLER_FAILED", flush=True)
        sys.exit(1)
