"""Execute the reviewed composition at the original driver location."""
import hashlib
import sys
from pathlib import Path

def main():
    folder = Path(__file__).resolve().parent
    root = folder.parents[2]
    driver = root / "gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py"
    def pinned_composer(path, expected):
        raw = path.read_bytes()
        if hashlib.sha256(raw).hexdigest() != expected:
            raise ValueError("composer mismatch")
        scope = {"__name__": "reviewed_composer", "__file__": str(path)}
        exec(compile(raw, "<composer>", "exec"), scope)
        return scope["compose"]

    phase = pinned_composer(folder.parent / "joined-phase-proposal/compose.py", '900a1b5f2209fcfb307a9cb5da365a634a83b746ca9f2021bead9edb3938d779')
    delivery = pinned_composer(folder / "compose.py", '9ccc4e23265eff08d422cde576b54999e8e8a4843fb37a73d5d73ee85fae8cd5')
    program = delivery(phase(driver.read_bytes()))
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
