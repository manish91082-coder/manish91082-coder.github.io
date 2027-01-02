"""Detached composer; reports only the outer Node process result, before original checks."""
from hashlib import sha256
from pathlib import Path
PIN = 'bbe1985e9ba5e71511ffc20ee231e2edc026399f1ef178bb2a455cf344dab4d5'
START = '    if result.returncode:\n        import re\n'
END = '    phases = ['
BLOCK = """    if result.returncode:
        print('JOINED_OUTER_CHILD_SIGNAL' if result.returncode < 0 else 'JOINED_OUTER_CHILD_NONZERO')
"""
def compose(raw):
    if sha256(raw).hexdigest() != PIN:
        raise ValueError('JOINED_SOURCE_MISMATCH')
    text = raw.decode()
    if text.count(START) != 1 or text.count(END) != 1:
        raise ValueError('JOINED_SITE_MISMATCH')
    a = text.index(START)
    b = text.index(END, a)
    return text[:a] + BLOCK + text[b:]

if __name__ == '__main__':
    from contextlib import redirect_stdout
    from io import StringIO
    from textwrap import dedent
    from types import SimpleNamespace
    raw = (Path(__file__).resolve().parents[3] / 'gramsetu/marketplace/e2e/current-enrolled-commerce-journey.py').read_bytes()
    candidate = compose(raw)
    compile(candidate,'joined','exec')
    assert candidate.split(END)[1] == raw.decode().split(END)[1]
    for code, expected in [(0,''),(1,'JOINED_OUTER_CHILD_NONZERO'),(91,'JOINED_OUTER_CHILD_NONZERO'),(-15,'JOINED_OUTER_CHILD_SIGNAL')]:
        buf = StringIO()
        with redirect_stdout(buf):
            exec(dedent(BLOCK),{'result':SimpleNamespace(returncode=code)})
        assert buf.getvalue().strip() == expected
    try: compose(raw+b' ')
    except ValueError: pass
    else: raise RuntimeError('drift accepted')
    print('PASS pinned source, unchanged phase/receipt gates, four exit controls and source drift rejection')
