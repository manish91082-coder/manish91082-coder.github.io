"""Private build-only TEST binder; not an issuer of approval and never deploys.
Uses a pinned PROTECTED_TEST parent. No LIVE builder, CLI or credentials."""
import json
import re
from hashlib import sha256
from pathlib import Path
from urllib.parse import urlsplit
from package_gramsetu_city_commercial import FILES, SDK, NOTICE

HEX = re.compile(r'[a-f0-9]{64}')
SHA = re.compile(r'[a-f0-9]{40}')
ARTIFACT = re.compile(r'commercial-artifacts/([a-f0-9]{64})\.txt')
PREFIX = 'export const CITY_COMMERCIAL_BUILD = '
REQUIRED = frozenset((*FILES, 'index.html', SDK, NOTICE))


def _unique(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError('duplicate candidate JSON keys')
    return obj


def _read_asset(base, name):
    path = base / name
    if path.is_symlink() or not path.is_file() or path.resolve().parent not in (base, base / 'commercial-artifacts'):
        raise ValueError('candidate asset not a regular exact packet file')
    if path.stat().st_size > 5 * 1024 * 1024:
        raise ValueError('candidate asset too large')
    return path.read_bytes()


def bind_reviewed_payment_test(protected: Path, out: Path, *, expected_parent_sha256: str):
    """Build inert TEST candidate, enabled only if the private host approves it."""
    if not isinstance(expected_parent_sha256, str) or not HEX.fullmatch(expected_parent_sha256) or out.exists() or out.is_symlink():
        raise ValueError('exact protected parent and isolated candidate required')
    if out.resolve().is_relative_to(protected.resolve()):
        raise ValueError('output may not be inside the protected parent')
    parent = protected / 'commercial-packet.json'
    if parent.is_symlink() or not parent.is_file() or parent.stat().st_size > 128000:
        raise ValueError('protected parent manifest invalid')
    parent_bytes = parent.read_bytes()
    if sha256(parent_bytes).hexdigest() != expected_parent_sha256:
        raise ValueError('protected parent manifest mismatch')
    manifest = json.loads(parent_bytes, object_pairs_hook=_unique)
    if (set(manifest) != {'mode','source_sha','production_ready','server_runtime_included','origin','files'}
        or manifest['mode'] != 'PROTECTED_TEST' or manifest['production_ready'] is not False
        or manifest['server_runtime_included'] is not False
        or not isinstance(manifest['source_sha'], str) or not SHA.fullmatch(manifest['source_sha'])
        or not isinstance(manifest['files'], dict) or not REQUIRED <= manifest['files'].keys()
        or len(manifest['files']) > len(REQUIRED) + 500):
        raise ValueError('candidate parent is not the exact protected test type')
    base = (protected / 'gramsetu' / 'marketplace').absolute()
    if base.resolve() != base or (base / 'commercial-artifacts').is_symlink():
        raise ValueError('protected candidate path must be direct')
    blobs = {}
    for name,digest in manifest['files'].items():
        artifact = ARTIFACT.fullmatch(name)
        if (not isinstance(digest, str) or not HEX.fullmatch(digest)
            or (name not in REQUIRED and (not artifact or artifact.group(1) != digest))):
            raise ValueError('candidate asset name or digest invalid')
        data = _read_asset(base, name)
        if sha256(data).hexdigest() != digest:
            raise ValueError('candidate asset bytes changed')
        blobs[name] = data
    build = blobs['city-commercial-build.js'].decode('utf-8')
    if not build.startswith(PREFIX) or not build.endswith(';\n'):
        raise ValueError('candidate build shape invalid')
    config = json.loads(build[len(PREFIX):-2], object_pairs_hook=_unique)
    origin = manifest['origin']
    url = urlsplit(origin)
    if (url.scheme != 'https' or not url.hostname or url.username or url.password
        or origin != 'https://' + url.netloc or config.get('origin') != origin
        or config.get('mode') != 'test' or config.get('sourceSha') != manifest['source_sha']
        or config.get('authMode') != 'same_origin' or config.get('authUrl') != origin + '/api/gramsetu/auth'
        or config.get('enabled') is not True or config.get('paymentEnabled') is not False):
        raise ValueError('candidate parent configuration mismatch')
    # Only this capability changes. Every other protected binder flag stays as-is.
    config['paymentEnabled'] = True
    blobs['city-commercial-build.js'] = (PREFIX + json.dumps(config,sort_keys=True,separators=(',',':'))+';\n').encode()
    result = dict(manifest, mode='REVIEWED_PAYMENT_CANDIDATE', payment_mode='test',
                  parent_manifest_sha256=expected_parent_sha256,
                  files={n:sha256(b).hexdigest() for n,b in sorted(blobs.items())})
    out.mkdir()
    target=out/'gramsetu'/'marketplace'
    for n,b in blobs.items():
        p=target/n
        p.parent.mkdir(parents=True,exist_ok=True)
        p.write_bytes(b)
    (out/'commercial-packet.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8')
    return result
