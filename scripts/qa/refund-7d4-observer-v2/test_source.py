"""Offline controls only. No historical process, DB, browser or service."""
from pathlib import Path
import json
import sys
import subprocess
import unittest
from diagnostic import classify
from observe import read_record, summarize
from compose import NAME, NODE_EXIT_CLASS, compose, compose_driver, compose_verifier, NATIVE_EXIT_CHECK


class Controls(unittest.TestCase):
    def test_source(self):
        hook = compose(ROOT)
        compile(hook, "<source>", "exec")
        self.assertIn("if not __debug__", hook)

    def test_stage_and_redaction(self):
        marker = "private-value-must-never-appear"
        ns = {}
        exec(compile("def run_browser():\n" + "\n" * 80 + " raise AssertionError(" + repr(marker) + ")", "pinned-browser", "exec"), ns)
        try:
            ns["run_browser"]()
        except AssertionError as error:
            phase, category = classify(error, "pinned-browser")
            self.assertEqual((phase, category), ("SELLER_RETURN_QUEUE", "ASSERTION"))
            self.assertEqual(classify(error, "different-browser")[0], "NATIVE_OR_FIXTURE")
        self.assertNotIn(marker, json.dumps([phase, category]))

    def test_partial_and_duplicate_evidence(self):
        failure = b'{"event":"STAGE_FAILURE","phase":"SELLER_RETURN_QUEUE","category":"ASSERTION","request_ordinal":7}\n'
        duplicate = b'{"event":"OUTER_ROLLBACK","state":"UNVERIFIED","state":"VERIFIED"}'
        for tail in (b'', b'{"event":"OUT', duplicate):
            report = read_record(failure + tail, 124)
            self.assertEqual((report["phase"],report["request_ordinal"]), ("SELLER_RETURN_QUEUE",7))
            self.assertEqual((report["result"],report["outer_rollback"]), ("FAILED","UNVERIFIED"))
        self.assertEqual(read_record(duplicate,0)["outer_rollback"], "UNVERIFIED")
        ok = b'{"event":"OUTER_ROLLBACK","state":"VERIFIED"}'
        self.assertEqual(read_record(ok,124)["result"], "FAILED")
        self.assertEqual(read_record(ok+b'\n{',0)["outer_rollback"], "UNVERIFIED")
        self.assertEqual(read_record(b'x'*2049,0)["result"], "FAILED")

    def test_interrupted_exit_cannot_confirm_rollback(self):
        verified = b'{"event":"OUTER_ROLLBACK","state":"VERIFIED"}'
        stage = b'{"event":"STAGE_FAILURE","phase":"SELLER_RETURN_QUEUE","category":"ASSERTION","request_ordinal":7}\n'
        for code in (124, -9, -15, 137, 143, 125, None, True):
            for prefix in (b"", stage):
                with self.subTest(code=code, stage=bool(prefix)):
                    report = read_record(prefix + verified, code)
                    self.assertEqual(report["result"], "FAILED")
                    self.assertEqual(report["outer_rollback"], "UNVERIFIED")
                    self.assertEqual(report["request_ordinal"], 7 if prefix else None)
        ordinary_failure = read_record(stage + verified, 1)
        self.assertEqual((ordinary_failure["result"], ordinary_failure["outer_rollback"]), ("FAILED", "VERIFIED"))
        normal = read_record(verified, 0)
        self.assertEqual((normal["result"], normal["outer_rollback"]), ("FULL_FIXTURE_PASS", "VERIFIED"))

    def test_native_signal_survives_driver_and_node(self):
        # An unrelated OS child exits on SIGTERM; the benign driver sees EOF.
        # Neither a browser nor a fixture is used by this process-chain control.
        stub = ("import subprocess,sys\n"
                "proc=subprocess.Popen([sys.executable,'-c','import os,signal; os.kill(os.getpid(),signal.SIGTERM)'], stdout=subprocess.PIPE)\n"
                "try:\n assert proc.stdout.readline()\nfinally:\n"
                " if proc.poll() is None:proc.kill()\n")
        script = ("try { require('node:child_process').execFileSync(process.argv[1],"
                  "['-c',process.argv[2]],{stdio:'ignore'}); } catch(e) {process.exitCode=" + NODE_EXIT_CLASS + ";}")
        code = subprocess.run(["node","-e",script,sys.executable,compose_driver(stub)]).returncode
        self.assertEqual(code,124)
        verified = b'{"event":"OUTER_ROLLBACK","state":"VERIFIED"}'
        failure = b'{"event":"STAGE_FAILURE","phase":"SELLER_RETURN_QUEUE","category":"ASSERTION","request_ordinal":7}\n'
        self.assertEqual(read_record(verified,1)["outer_rollback"],"UNVERIFIED")
        self.assertEqual(read_record(failure+verified,code)["outer_rollback"],"UNVERIFIED")
        self.assertEqual(read_record(failure+verified,1)["outer_rollback"],"VERIFIED")
        source = (ROOT/NAME/"drive.py").read_text()
        self.assertEqual(compose_driver(source),source+NATIVE_EXIT_CHECK)
        compiled = compose_verifier((ROOT/NAME/"verify.mjs").read_text())
        subprocess.run(["node","--check","--input-type=module","-"],input=compiled,text=True,check=True)

    def test_terminal_evidence(self):
        ok = {"event": "OUTER_ROLLBACK", "state": "VERIFIED"}
        failure = {"event": "STAGE_FAILURE", "phase": "SELLER_RETURN_QUEUE",
                   "category": "ASSERTION", "request_ordinal": 73}
        self.assertEqual(summarize([ok], 0)["result"], "FULL_FIXTURE_PASS")
        self.assertEqual(summarize([failure, ok], 1)["outer_rollback"], "VERIFIED")
        for code, records in [(1,[ok]),(0,[]),(0,[failure,ok]),(0,[ok,ok]),(0,[failure]),
                              (0,[dict(failure,category="raw data"),ok]),(0,[dict(failure,request_ordinal=True),ok]),
                              (0,[dict(failure,request_ordinal=101),ok]),(0,[dict(ok,extra="raw data")])]:
            with self.subTest(code=code, records=records):
                self.assertEqual(summarize(records, code)["result"], "FAILED")
                self.assertNotIn("raw data",json.dumps(summarize(records,code)))


if __name__ == "__main__":
    ROOT = Path(sys.argv.pop(1))
    unittest.main()
