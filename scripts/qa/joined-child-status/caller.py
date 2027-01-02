"""Execute the reviewed composition at the original driver location."""
import hashlib
import sys
from pathlib import Path

def main():
    folder = Path(__file__).resolve().parent
    root = folder.parents[2]
    driver = root / "gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py"
    helper = (folder / "compose.py").read_bytes()
    if hashlib.sha256(helper).hexdigest() != "009dea9595861ee2299beb6a723dbb45cee182cafb7e591fac455751a076145a":
        raise ValueError("composer mismatch")
    bindings = {"__name__": "reviewed_composer"}
    exec(compile(helper, "<composer>", "exec"), bindings)
    program = bindings["compose"](driver.read_bytes())
    sys.argv = [str(driver)]
    sys.path[0] = str(driver.parent)
    exec(compile(program, str(driver), "exec"), {"__file__": str(driver), "__name__": "__main__", "__package__": None})

if __name__ == "__main__":
    try:
        main()
    except Exception:
        print("JOINED_CALLER_FAILED", flush=True)
        sys.exit(1)
