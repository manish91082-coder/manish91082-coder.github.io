"""Pure source-only diagnostic proposal. Never executes the composed driver."""
import hashlib
from pathlib import Path
BASE = 'f564116f2b35404bdf62b3ce62388c6321bb95219e5b0f954d26d170c0efa76a'
HELPER = '73f503e0e3e083778f22e09922de1ab6a33d237b8977ce3ab9685f15e7758f8b'

def transform(text, helper):
    if hashlib.sha256(text.encode()).hexdigest()!=BASE or hashlib.sha256(helper.encode()).hexdigest()!=HELPER:
        raise ValueError('JOINED_DIAGNOSTIC_SOURCE_MISMATCH')
    def once(old,new):
        nonlocal text
        if text.count(old)!=1:
            raise ValueError('JOINED_DIAGNOSTIC_COMPOSER_ANCHOR_MISMATCH')
        text=text.replace(old,new)
    once('\ndef replay(work, sha):','\n'+helper+'\n\ndef replay(work, sha):')
    once('    for name, body in files.items():','    files["browser.cjs"] = instrument_browser(files["browser.cjs"])\n    for name, body in files.items():')
    once('    lines = result.stdout.decode(errors="replace").splitlines()','    lines = result.stdout.decode(errors="replace").splitlines()\n    if result.returncode:\n        for diagnostic in summarize(lines):\n            print(diagnostic, flush=True)')
    compile(text,'<diagnostic-candidate>','exec')
    return text
