"""Assemble a private, INERT live pickup-online review artifact. Never deploy or sign."""
from hashlib import sha256
from check_gramsetu_city_commercial_readiness import DEPLOYMENT
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from shutil import copytree
from bind_gramsetu_protected_commercial import bind
from bind_gramsetu_reviewed_payment_candidate import bind_reviewed_payment_test, PREFIX


def fingerprint(value):
    return sha256(json.dumps(value, sort_keys=True, ensure_ascii=False,
                             separators=(',', ':'), allow_nan=False).encode()).hexdigest()


def assemble_inert_live_pickup(closed: Path, out: Path, public: dict, artifacts: dict, *,
                               expected_closed_sha256: str, expected_public_sha256: str,
                               deployment_provider: str, deployment_id: str,
                               staff_enrollment_review: bool = False):
    """No deployability grant. The reviewed host/entry still require real evidence.

    Reuse exact artifact/path/hash validation from the existing closed binders in
    an ephemeral validation scope. No actual test or live provider action.
    """
    if type(staff_enrollment_review) is not bool:
        raise ValueError('staff capability must be explicit boolean')
    if out.exists() or out.is_symlink() or out.resolve().is_relative_to(closed.resolve()):
        raise ValueError('fresh isolated candidate required')
    if deployment_provider not in DEPLOYMENT or not isinstance(deployment_id,str) or not DEPLOYMENT[deployment_provider].fullmatch(deployment_id):
        raise ValueError('exact supported deployment identity required')
    if fingerprint(public) != expected_public_sha256:
        raise ValueError('exact reviewed public binding mismatch')
    # Origin and endpoints MUST be separately nominated public LIVE configuration.
    # Never promote a prior test artifact or inherit test flags/credentials.
    with TemporaryDirectory(prefix='gs-inert-validation-', dir=str(out.parent)) as tmp:
        protected=Path(tmp)/'validation'
        review=Path(tmp)/'intermediate'
        bind(closed, protected, public, artifacts, expected_manifest_sha=expected_closed_sha256, approved_test=True)
        parent=sha256((protected/'commercial-packet.json').read_bytes()).hexdigest()
        manifest=bind_reviewed_payment_test(protected, review, expected_parent_sha256=parent)
        relative='gramsetu/marketplace/city-commercial-build.js'
        file=review/relative
        cfg=json.loads(file.read_text().removeprefix(PREFIX).strip().removesuffix(';'))
        # Exact least functionality: all optional/test controls stay disabled.
        if any(v is not False for k,v in cfg.items() if k.endswith('Enabled') and k!='paymentEnabled'):
            raise ValueError('unexpected optional capability')
        cfg.update(mode='live',pickupReauthEnabled=True,publicMediaEnabled=True,supportEnabled=True,customerReceiptsEnabled=True,externalFiscalEnabled=True,
                   enrollmentReviewEnabled=staff_enrollment_review)
        # This packet carries no runtime authority. Existing LIVE host check and
        # eventual per-RPC DB gate MUST independently authorize.
        file.write_text(PREFIX+json.dumps(cfg,sort_keys=True,separators=(',',':'))+';\n',encoding='utf8')
        manifest['payment_mode']='live'
        manifest['parent_manifest_sha256']=expected_closed_sha256
        manifest['files']['city-commercial-build.js']=sha256(file.read_bytes()).hexdigest()
        manifest['production_ready']=False
        (review/'commercial-packet.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf8')
        copytree(review,out)
        return manifest
