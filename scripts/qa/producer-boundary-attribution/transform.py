"""Unadmitted source-only instrumentation for an existing disposable QA fixture.
No credentials, live requests, auth changes, or app mutations.
"""
from hashlib import sha256

START = '      // Exercise an actual independent synthetic OUTSIDER session, not just a mismatched header.\n'
END = "      console.error('PASS original producer supply consent foreign and signed-out boundary');\n"
STAGES = (
    ("      await login('OUTSIDER');\n", 'BOUNDARY_OUTSIDER_LOGIN'),
    ("      assert.equal((await raw('/api/gramsetu/auth/session')).value.userId,f.actors.OUTSIDER);\n", 'BOUNDARY_OUTSIDER_SESSION'),
    ("      await closed.or(notAdmitted).first().waitFor({state:'visible'});\n", 'BOUNDARY_OUTSIDER_CLOSED_VIEW'),
    ("      assert.equal(nativeCount,beforeForeign);\n", 'BOUNDARY_OUTSIDER_DENIAL'),
    ("      await raw('/api/gramsetu/auth/logout');\n      assert.equal((await raw('/api/gramsetu/auth/session')).status,401);\n", 'BOUNDARY_SIGNED_OUT_SESSION'),
    ("      await closed.waitFor({state:'visible'});\n", 'BOUNDARY_SIGNED_OUT_CLOSED_VIEW'),
    ("      assert.equal(nativeCount,beforeSignedOut);\n", 'BOUNDARY_SIGNED_OUT_DENIAL'),
    ("      assert.ok(requests.every(name=>producerOrdersReads.includes(name)));\n", 'BOUNDARY_READ_ALLOWLIST'),
)
LABELS = tuple(label for _,label in STAGES)

def need(condition, reason):
    if not condition:
        raise ValueError(reason)

def marker(label):
    return f"      console.error('JOINED_DIAG_STAGE {label}');\n"

def split(source):
    need(source.count(START)==source.count(END)==1, 'BOUNDARY_ANCHOR_DRIFT')
    a=source.index(START);b=source.index(END,a)+len(END)
    return a,b,source[a:b]

def instrument(source):
    a,b,part=split(source)
    for anchor,label in STAGES:
        need(part.count(anchor)==1 and marker(label) not in source, 'BOUNDARY_STAGE_DRIFT')
        part=part.replace(anchor,anchor+marker(label),1)
    return source[:a]+part+source[b:]

def inverse(source):
    a,b,part=split(source)
    for _,label in STAGES:
        m=marker(label)
        need(part.count(m)==1, 'BOUNDARY_MARKER_DRIFT')
        part=part.replace(m,'',1)
    return source[:a]+part+source[b:]

def summarize(lines):
    # Fixed vocabulary only; counts are diagnostics, not evidence of coverage or rollback.
    return {label:sum(line==f'JOINED_DIAG_STAGE {label}' for line in lines) for label in LABELS}
