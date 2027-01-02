"""Source proposal only. Launch and close once; no page, application or database."""
import importlib.metadata
import json
import os
from pathlib import Path
import signal
import subprocess
import sys

# A non-listening loopback proxy substitutes for the fixture's ephemeral loopback
# proxy address. There is no route to exercise and no proxy service to start.
PROXY = "http://127.0.0.1:9"
CATEGORIES = {
    0: "LAUNCH_AND_CLOSE_OK",
    10: "RUNTIME_MISMATCH",
    11: "EXECUTABLE_MISSING",
    12: "EXECUTABLE_UNUSABLE",
    13: "DRIVER_START_FAILED",
    14: "LAUNCH_TIMEOUT",
    15: "BROWSER_CLOSED_DURING_LAUNCH",
    16: "LAUNCH_OTHER",
    17: "CLOSE_FAILED",
    18: "DRIVER_SHUTDOWN_FAILED",
}


def launch_once(chromium, executable, timeout_type, closed_type):
    try:
        browser = chromium.launch(executable_path=executable, args=["--no-sandbox"],
                                  proxy={"server": PROXY})
    except timeout_type:
        return 14
    except closed_type:
        return 15
    except Exception:
        return 16
    try:
        browser.close()
    except Exception:
        return 17
    return 0


def child():
    if (sys.implementation.name, sys.version_info[:3]) != ("cpython", (3, 12, 16)):
        return 10
    if importlib.metadata.version("playwright") != "1.62.0":
        return 10
    from playwright.sync_api import sync_playwright, TimeoutError
    from playwright._impl._errors import TargetClosedError
    path = os.environ.get("GS_TEST_CHROMIUM")
    if not path or not Path(path).is_absolute() or not Path(path).is_file():
        return 11
    if not os.access(path, os.X_OK):
        return 12
    try:
        playwright = sync_playwright().start()
    except Exception:
        return 13
    try:
        result = launch_once(playwright.chromium, path, TimeoutError, TargetClosedError)
    finally:
        try:
            playwright.stop()
        except Exception:
            if 'result' in locals() and result == 0:
                result = 18
    return result


def observe(argv, seconds):
    proc = subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL, start_new_session=True)
    try:
        code = proc.wait(timeout=seconds)
        if code < 0:
            return "CHILD_SIGNAL"
        return CATEGORIES.get(code, "UNCLASSIFIED_EXIT")
    except subprocess.TimeoutExpired:
        return "SUPERVISOR_TIMEOUT"
    finally:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        proc.wait()


if __name__ == "__main__":
    if sys.argv[1:] == ["--child"]:
        try:
            status = child()
        except Exception:
            status = 19
        sys.exit(status)
    if sys.argv[1:]:
        sys.exit(19)
    try:
        category = observe([sys.executable, "-I", __file__, "--child"], 60)
    except Exception:
        category = "SUPERVISOR_FAILED"
    print(json.dumps({"startup_smoke":category}))
    sys.exit(0 if category == CATEGORIES[0] else 1)
