"""Copy the exact reviewed packet allowlist into a fresh Cloudflare ASSETS tree.

Build-only. Never binds services, deploys, starts Wrangler, or sends network requests.
The private root manifest and its parent files are never part of the staged tree.
"""
import argparse
import json
from hashlib import sha256
from pathlib import Path

from bind_gramsetu_reviewed_payment_candidate import ARTIFACT, REQUIRED, _unique

LIMIT = 5 * 1024 * 1024
TOTAL = 32 * 1024 * 1024


def stage(candidate: Path, out: Path, expected_manifest_sha: str) -> int:
    candidate = candidate.absolute()
    out = out.absolute()
    if candidate.resolve() != candidate or out.resolve() != out or out.exists() or out.is_symlink():
        raise ValueError('require direct candidate and fresh stage paths')
    if out.is_relative_to(candidate) or not out.parent.is_dir():
        raise ValueError('stage assets separately from all private candidate inputs')
    manifest_path = candidate / 'commercial-packet.json'
    if manifest_path.is_symlink() or not manifest_path.is_file() or manifest_path.stat().st_size > 256000:
        raise ValueError('candidate manifest invalid')
    raw = manifest_path.read_bytes()
    if sha256(raw).hexdigest() != expected_manifest_sha:
        raise ValueError('candidate manifest bytes do not match review')
    manifest = json.loads(raw, object_pairs_hook=_unique)
    if manifest.get('mode') != 'REVIEWED_PAYMENT_CANDIDATE' or manifest.get('payment_mode') != 'live' \
            or manifest.get('production_ready') is not False or manifest.get('server_runtime_included') is not False:
        raise ValueError('require exact inert reviewed live candidate')
    names = manifest.get('files')
    if not isinstance(names, dict) or not REQUIRED.issubset(names) or len(names) > len(REQUIRED) + 500:
        raise ValueError('candidate asset allowlist invalid')
    root = candidate / 'gramsetu' / 'marketplace'
    content = {}
    size = 0
    for name, digest in names.items():
        art = ARTIFACT.fullmatch(name)
        if name not in REQUIRED and (not art or art.group(1) != digest):
            raise ValueError('candidate asset name invalid')
        source = root / name
        if source.resolve() != source or not source.is_file() or source.stat().st_size > LIMIT:
            raise ValueError('candidate asset path or size invalid')
        data = source.read_bytes()
        size += len(data)
        if len(data) > LIMIT or size > TOTAL or sha256(data).hexdigest() != digest:
            raise ValueError('candidate asset bytes invalid')
        content[name] = data

    # Fresh only; no reuse of broad directories. Public runtime may serve only
    # these bytes after independent host review; never stage root manifests.
    out.mkdir(mode=0o700)
    target = out / 'gramsetu' / 'marketplace'
    target.mkdir(parents=True, mode=0o700)
    for name, data in content.items():
        destination = target / name
        destination.parent.mkdir(exist_ok=True)
        with destination.open('xb') as stream:
            stream.write(data)
    return len(content)


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--candidate', type=Path, required=True)
    cli.add_argument('--out', type=Path, required=True)
    cli.add_argument('--manifest-sha256', required=True)
    args = cli.parse_args()
    print(f'{stage(args.candidate, args.out, args.manifest_sha256)} exact allowlisted assets staged locally; no deployment.')
