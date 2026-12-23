#!/usr/bin/env python3
"""Check a narrow City commercial readiness evidence packet; never authorize release."""
import argparse
import hashlib
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse

SOFTWARE = {
    'NATIVE_DATABASE': 'DISPOSABLE_DATABASE', 'BROWSER_DESKTOP_MOBILE': 'BROWSER_AUTOMATED',
    'SECURITY_ACCESS': 'SECURITY_TEST', 'STOCK_LEDGER_RECOVERY': 'DISPOSABLE_DATABASE',
    'PROVIDER_CONTRACT': 'MOCK_PROVIDER', 'RELEASE_ROLLBACK': 'PROTECTED_STAGING',
    'HOSTED_CITY_E2E': 'HOSTED_SYNTHETIC', 'CATALOGUE_MEDIA_CONTROLS': 'AUTOMATED_QA',
}
EXTERNAL = {
    'LEGAL_BUSINESS_AND_TAX': 'VERIFIED_BUSINESS', 'REAL_PARTNER_SITE_AND_CAPACITY': 'VERIFIED_BUSINESS',
    'REAL_PRODUCT_PRICE_STOCK_AND_RIGHTS': 'VERIFIED_BUSINESS', 'CATEGORY_COMPLIANCE': 'VERIFIED_BUSINESS',
    'POLICIES_PRIVACY_AND_SUPPORT': 'VERIFIED_BUSINESS', 'ACTUAL_DEVICE_ACCESSIBILITY': 'PHYSICAL_DEVICE',
    'REAL_FIELD_REHEARSAL': 'PHYSICAL_FIELD', 'OPS_RECOVERY_HANDOVER': 'VERIFIED_OPERATIONS',
}
METHOD_GATES = {'ONLINE': {'MERCHANT_AND_SETTLEMENT':'VERIFIED_MERCHANT','ACTUAL_PROVIDER_SANDBOX':'PROVIDER_SANDBOX'},
                'CASH_CENTER': {'CASH_CENTER_RECONCILIATION':'PHYSICAL_FIELD'},
                'COD': {'COD_RECONCILIATION':'PHYSICAL_FIELD'}}
SERVICES = {'PICKUP', 'HOME_DELIVERY'}
DEPLOYMENT = {'VERCEL': re.compile(r'dpl_[A-Za-z0-9]+'), 'CLOUDFLARE_WORKERS':re.compile(r'cfw_[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}')}

CATEGORY = {'VILLAGE_NONFOOD','VILLAGE_FOOD','MP_FOOD_SPECIALTY','MP_ART_HANDLOOM','VILLAGE_COW_BASED'}
SHA = re.compile(r'^[a-f0-9]{64}$')
REF = re.compile(r'^[A-Za-z0-9][A-Za-z0-9_.\-/]{0,180}$')


def fingerprint(obj):
    return hashlib.sha256(json.dumps(obj,sort_keys=True,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()).hexdigest()


def timestamp(value):
    try:
        result=datetime.fromisoformat(value)
        return result if result.utcoffset() is not None else None
    except (ValueError,TypeError):
        return None


def valid_reference(root, reference, digest):
    if not isinstance(reference,str) or not REF.fullmatch(reference) or not isinstance(digest,str) or not SHA.fullmatch(digest):
        return False
    relative=Path(reference)
    if relative.is_absolute() or '..' in relative.parts or '.' in relative.parts or len(relative.parts)<1:
        return False
    try:
        base=root.resolve(strict=True)
        current=base
        for part in relative.parts:
            current=current/part
            if current.is_symlink(): return False
        if not current.is_file() or not current.resolve(strict=True).is_relative_to(base) or current.stat().st_size>10*1024*1024:
            return False
        return hashlib.sha256(current.read_bytes()).hexdigest()==digest
    except OSError:
        return False


def assess(packet, roster, expected_commit, expected_deployment, evidence_root, now, expected_origin=None):
    """Validate integrity and classification of private report files, not the truth of their contents."""
    blocked={'status':'SOFTWARE_INCOMPLETE','production_ready':False,'release_authorized':False}
    if not isinstance(packet,dict) or not isinstance(roster,dict):
        return {**blocked,'software_issues':['INVALID_PACKET'],'external_issues':[]}
    candidate=packet.get('candidate'); issues=[]
    if not isinstance(candidate,dict):
        return {**blocked,'software_issues':['CANDIDATE_MISSING'],'external_issues':[]}
    if not re.fullmatch(r'[0-9a-f]{40}',expected_commit) or candidate.get('commit')!=expected_commit:
        issues.append('EXACT_COMMIT_REQUIRED')
    provider=candidate.get('deployment_provider')
    if provider not in DEPLOYMENT or not isinstance(expected_deployment,str) or not DEPLOYMENT[provider].fullmatch(expected_deployment) or candidate.get('deployment')!=expected_deployment:
        issues.append('EXACT_DEPLOYMENT_REQUIRED')
    origin=candidate.get('origin')
    try:
        u=urlparse(origin)
        valid_origin=isinstance(origin,str) and u.scheme=='https' and bool(u.hostname) and not u.username and not u.password and not u.path and not u.params and not u.query and not u.fragment and u.port in (None,443)
    except (TypeError,ValueError): valid_origin=False
    if not valid_origin or not expected_origin or origin!=expected_origin:issues.append('EXACT_HOST_ORIGIN_REQUIRED')
    if packet.get('packet_version')!=2:issues.append('CURRENT_SCOPE_EVIDENCE_PACKET_REQUIRED')
    if candidate.get('mode')!='CITY_COMMERCIAL_CANDIDATE': issues.append('WRONG_CANDIDATE_MODE')
    scope=candidate.get('scope'); methods=set(); keys=set(); scope_keys=set()
    if not isinstance(scope,list) or not scope or len(scope)>100:
        issues.append('CITY_SCOPE_REQUIRED'); scope=[]
    for row in scope:
        if (not isinstance(row,dict) or not isinstance(row.get('pin'),str) or not re.fullmatch(r'[1-9][0-9]{5}',row['pin'])
            or row.get('journey')!='CITY_FRANCHISE' or row.get('service') not in SERVICES or row.get('category') not in CATEGORY
            or row.get('payment_method') not in METHOD_GATES or type(row.get('daily_limit')) is not int or not 1<=row['daily_limit']<=100000):
            issues.append('INVALID_CITY_SCOPE_ROW'); continue
        key=tuple(row[k] for k in ('pin','service','category','payment_method'))
        if key in keys: issues.append('DUPLICATE_CITY_SCOPE_ROW')
        keys.add(key); methods.add(row['payment_method']); scope_keys.add(fingerprint(row))
        if row['payment_method']=='COD' and row['service']!='HOME_DELIVERY': issues.append('INVALID_COD_SCOPE')
    required=dict(SOFTWARE); external=dict(EXTERNAL)
    for method in methods: external.update(METHOD_GATES[method])
    key=fingerprint(candidate); required.update(external)
    reports=packet.get('evidence'); reports=reports if isinstance(reports,list) else []
    seen=set(); refs=set(); digests=set(); times=[]; extra=[]
    for item in reports:
        if not isinstance(item,dict): extra.append('INVALID_EVIDENCE'); continue
        kind=item.get('kind'); ref=item.get('reference'); digest=item.get('sha256'); when=timestamp(item.get('completed_at'))
        if not isinstance(kind,str) or kind not in required or kind in seen:
            extra.append('DUPLICATE_OR_UNKNOWN_EVIDENCE'); continue
        if item.get('candidate_fingerprint')!=key or item.get('layer')!=required[kind] or item.get('result')!='PASS' or not when or when>now:
            extra.append('WRONG_EVIDENCE_LAYER_OR_CANDIDATE:'+kind); continue
        if not valid_reference(evidence_root,ref,digest) or ref in refs or digest in digests:
            extra.append('MISSING_OR_DUPLICATE_REPORT_FILE:'+kind); continue
        seen.add(kind); refs.add(ref); digests.add(digest); times.append(when)
    # Generic reports never substitute for exact service/category/PIN/payment path.
    coverage=packet.get('scope_evidence');coverage=coverage if isinstance(coverage,list) else []
    scoped=set()
    for item in coverage:
        if not isinstance(item,dict):extra.append('INVALID_SCOPE_EVIDENCE');continue
        rowkey=item.get('scope_fingerprint');ref=item.get('reference');digest=item.get('sha256');when=timestamp(item.get('completed_at'))
        if not isinstance(rowkey,str) or rowkey not in scope_keys or rowkey in scoped:
            extra.append('DUPLICATE_OR_UNKNOWN_SCOPE_EVIDENCE');continue
        if item.get('candidate_fingerprint')!=key or item.get('layer')!='HOSTED_SYNTHETIC' or item.get('result')!='PASS' or not when or when>now:
            extra.append('WRONG_SCOPE_EVIDENCE_LAYER_OR_CANDIDATE:'+rowkey);continue
        if not valid_reference(evidence_root,ref,digest) or ref in refs or digest in digests:
            extra.append('MISSING_OR_DUPLICATE_SCOPE_REPORT:'+rowkey);continue
        scoped.add(rowkey);refs.add(ref);digests.add(digest);times.append(when)
    software_issues=issues+extra+['MISSING:'+kind for kind in SOFTWARE if kind not in seen]+['MISSING_SCOPE_EVIDENCE:'+k for k in sorted(scope_keys-scoped)]
    external_issues=['MISSING:'+kind for kind in external if kind not in seen]
    evidence_key=fingerprint({"evidence":reports,"scope_evidence":coverage})
    approvals=packet.get('approvals'); approvals=approvals if isinstance(approvals,list) else []
    roles=set(); people=set(); approval_refs=set(); approval_digests=set(); approval_times=[]
    for row in approvals:
        if not isinstance(row,dict): external_issues.append('INVALID_APPROVAL'); continue
        role=row.get('role'); person=row.get('reviewer_id'); trusted=roster.get(person) if isinstance(person,str) else None
        when=timestamp(row.get('approved_at')); ref=row.get('reference'); digest=row.get('sha256')
        if (role not in {'TECH','OPERATIONS','OWNER'} or role in roles or not isinstance(trusted,dict) or trusted.get('role')!=role
            or person.casefold() in people or not when or when>now or any(when<t for t in times)
            or row.get('decision')!='APPROVED' or row.get('candidate_fingerprint')!=key or row.get('evidence_fingerprint')!=evidence_key
            or not valid_reference(evidence_root,ref,digest) or ref in refs or ref in approval_refs or digest in digests or digest in approval_digests):
            external_issues.append('INVALID_INDEPENDENT_APPROVAL'); continue
        if role=='OWNER' and (not {'TECH','OPERATIONS'}.issubset(roles) or any(when<t for t in approval_times)):
            external_issues.append('OWNER_GO_AFTER_REVIEW_REQUIRED'); continue
        roles.add(role); people.add(person.casefold()); approval_refs.add(ref); approval_digests.add(digest); approval_times.append(when)
    external_issues.extend('MISSING_APPROVAL:'+r for r in sorted({'TECH','OPERATIONS','OWNER'}-roles))
    status='SOFTWARE_INCOMPLETE' if software_issues else ('SOFTWARE_PACKET_COMPLETE_EXTERNAL_GATES_PENDING' if external_issues else 'PACKET_COMPLETE_FOR_MANUAL_RELEASE_REVIEW')
    return {**blocked,'status':status,'software_issues':software_issues,'external_issues':external_issues,'candidate_fingerprint':key,'evidence_fingerprint':evidence_key}


def read_json(path):
    def unique(pairs):
        value=dict(pairs)
        if len(value)!=len(pairs): raise ValueError('duplicate JSON keys')
        return value
    return json.loads(path.read_text(encoding='utf-8'),object_pairs_hook=unique)


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('packet',type=Path);cli.add_argument('trusted_roster',type=Path);cli.add_argument('evidence_root',type=Path)
    cli.add_argument('--expected-commit',required=True);cli.add_argument('--expected-deployment',required=True);cli.add_argument('--expected-origin',required=True);args=cli.parse_args()
    try: result=assess(read_json(args.packet),read_json(args.trusted_roster),args.expected_commit,args.expected_deployment,args.evidence_root,datetime.now(timezone.utc),args.expected_origin)
    except (OSError,ValueError,TypeError,KeyError): result={'status':'SOFTWARE_INCOMPLETE','production_ready':False,'release_authorized':False,'software_issues':['INVALID_OR_UNREADABLE_PACKET'],'external_issues':[]}
    print(json.dumps(result,ensure_ascii=False,indent=2));return int(result['status']!='PACKET_COMPLETE_FOR_MANUAL_RELEASE_REVIEW')

if __name__=='__main__': raise SystemExit(main())
