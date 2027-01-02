"""Review-only transformation of the C7 joined fixture. No runner entry point."""
from hashlib import sha256
from pathlib import Path

PARENT = Path(__file__).resolve().parent.parent / 'producer-native-failure/caller.py'
PARENT_HASH = '6a6000f1f5aa5b61ed3d7a31a434a8c6d2879e5c539a45ae68be5e4d357cf7ab'
JSON = 'NATIVE_FAILED_PERMISSION_JSON_READ'
VALUE = 'NATIVE_FAILED_PERMISSION_ENVELOPE_VALUE'
OLD = "      nativeFailure='NATIVE_FAILED_PERMISSION_JSON_VALUE';\n      const p=(await permission.json()).value;\n"
NEW = (f"      nativeFailure='{JSON}';\n"
       "      const permissionEnvelope=await permission.json();\n"
       f"      nativeFailure='{VALUE}';\n"
       "      const p=permissionEnvelope.value;\n")


def unique(text, old, new):
    if text.count(old) != 1:
        raise ValueError('C8_SOURCE_DRIFT')
    return text.replace(old, new)


def compose():
    raw = PARENT.read_bytes()
    if sha256(raw).hexdigest() != PARENT_HASH:
        raise ValueError('C8_PARENT_DRIFT')
    ns = {'__name__': 'parent_composer', '__file__': str(PARENT)}
    exec(compile(raw, '<pinned-c7>', 'exec'), ns)
    _, _, base, _ = ns['program']()
    anchor = '    return source[:a]+part+source[b:]\ndef transform_stage6'
    injection = (f'    old, new = {OLD!r}, {NEW!r}\n'
                 '    if part.count(old) != 1: raise ValueError("C8_BROWSER_DRIFT")\n'
                 '    part = part.replace(old, new)\n')
    marker = "        ('NATIVE_FAILED_PERMISSION_JSON_VALUE', 'JOINED_DIAG_STAGE NATIVE_FAILED_PERMISSION_JSON_VALUE'),"
    labels = ''.join(f"        ('{s}', 'JOINED_DIAG_STAGE {s}'),\n" for s in (JSON, VALUE))
    changes = [(anchor, injection + anchor), (marker, labels + marker)]
    result = base
    for old, new in changes:
        result = unique(result, old, new)
    return base, result, changes
