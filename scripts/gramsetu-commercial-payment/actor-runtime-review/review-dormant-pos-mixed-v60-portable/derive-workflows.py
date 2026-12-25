#!/usr/bin/env python3
"""Minimal V6 current gates + immutable V5.9 historical regression transition."""
import pathlib,sys,difflib,re
repo=pathlib.Path(sys.argv[1]);out=pathlib.Path(sys.argv[2]);out.mkdir()
H='6ce6b92e058f0257572618066d7ff56d5d6e4c6d';TREE='7e4fd33f2637c95aea3fa8699710188ece6217f0'
EXPR='${{ github.event.pull_request.head.sha || github.sha }}'
def one(s,a,b):assert s.count(a)==1,(a,s.count(a));return s.replace(a,b,1)
def paths(s):
    # Keep historical trigger patterns; add current V6 source tooling patterns.
    pat=re.search(r"(?m)^      - (['\"])scripts/reviewed-gramsetu-v5-9-source\.inventory\1$",s)
    if pat:
        q=pat.group(1);a=pat.group(0)
        added='\n'.join('      - '+q+x+q for x in ('scripts/reviewed-gramsetu-v6-0-source.inventory','scripts/verify_gramsetu_reviewed_v6_0_source.py','scripts/*gramsetu*closed_v6_0.py','scripts/rich-city-*-allowlist-v6-0.json'))
        return one(s,a,a+'\n'+added)
    return s
def freeze_worktree(s,key,verify_prefix):
    # Current source verified, distinct historical application worktree only.
    old='          test "$(git rev-parse HEAD)" = "$'+key+'"\n          python3 scripts/verify_gramsetu_reviewed_v5_9_source.py '+verify_prefix+'--sha "$'+key+'"'
    new='''          test "$(git rev-parse HEAD)" = "$CURRENT_TRIGGER"
          python3 scripts/verify_gramsetu_reviewed_v6_0_source.py --repo . --sha "$CURRENT_TRIGGER"
          # Retain exact immutable V5.9 39-flag application evidence; V6 native
          # rebind remains a separate review, not implied by this historical run.
          git cat-file -e "$HISTORICAL_V59^{commit}" || git fetch --no-tags --depth=1 origin "$HISTORICAL_V59"
          test "$(git rev-parse "$HISTORICAL_V59^{tree}")" = "'''+TREE+'''"
          Q=$(mktemp -d)
          V59_ROOT="$Q/historical-v59"
          cleanup_v59() { git -C "$GITHUB_WORKSPACE" worktree remove --force "$V59_ROOT" >/dev/null 2>&1 || true; rm -rf "$Q"; }
          trap cleanup_v59 EXIT
          git worktree add --detach "$V59_ROOT" "$HISTORICAL_V59"
          (cd "$V59_ROOT"; python3 scripts/verify_gramsetu_reviewed_v5_9_source.py --repo . --sha "$HISTORICAL_V59")
          '''+key+'="$HISTORICAL_V59"'
    s=one(s,old,new)
    s=one(s,"          Q=$(mktemp -d)\n          trap 'rm -rf \"$Q\"' EXIT\n",'')
    # Explicit old immutable source; current review harness remains pinned in GITHUB_WORKSPACE.
    old='python3 scripts/package_gramsetu_rich_city_closed_v5_9.py --repo . --sha "$'+key+'"'
    s=one(s,old,'python3 "$V59_ROOT/scripts/package_gramsetu_rich_city_closed_v5_9.py" --repo "$V59_ROOT" --sha "$'+key+'"')
    s=s.replace('git archive "$'+key+'" gramsetu/marketplace','git -C "$V59_ROOT" archive "$'+key+'" gramsetu/marketplace')
    return s
def env(s,old):
    return one(s,'          '+old+': '+EXPR,'          CURRENT_TRIGGER: '+EXPR+'\n          HISTORICAL_V59: '+H)
def rich(s):
    s=paths(s)
    a=s.index('  current-v5-4-closed-review:\n');b=s.index('  v5-4-current-source-and-role-review:\n',a)
    old=s[a:b]
    # This whole job is the previous exact 39-flag suite; retain same job ID
    # and required display name while a separate V6 current job runs below.
    old=one(old,'          ref: '+EXPR,'          ref: '+H)
    old=one(old,'          EXPECTED_SHA: '+EXPR,'          EXPECTED_SHA: '+H)
    old=one(old,'      - name: Verify exact current V5.9 reviewed source, packaging negatives and closed role routes','      - name: Historical exact 6ce6 V5.9 source, packaging negatives and all retained closed role routes')
    old=one(old,'          test "$(git rev-parse HEAD)" = "$EXPECTED_SHA"','          test "$(git rev-parse HEAD)" = "$EXPECTED_SHA"\n          test "$(git rev-parse HEAD^{tree})" = '+TREE)
    new='''  current-v6-0-closed-review:
    name: Current V6.0 exact committed closed POS and mixed native role-route review
    runs-on: ubuntu-24.04
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v4
        with:
          ref: '''+EXPR+'''
          persist-credentials: false
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
      - name: Install existing pinned Playwright and Chromium
        working-directory: gramsetu/marketplace/e2e
        run: |
          PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install --no-package-lock --no-audit --no-fund
          npx playwright install --with-deps chromium
      - name: Verify exact current V6.0 source, packaging negatives and dormant route regressions
        env:
          EXPECTED_SHA: '''+EXPR+'''
        shell: bash
        run: |
          set -euo pipefail
          test "$(git rev-parse HEAD)" = "$EXPECTED_SHA"
          python3 scripts/verify_gramsetu_reviewed_v6_0_source.py --repo . --sha "$EXPECTED_SHA"
          GS_REVIEW_REPO="$PWD" GS_REVIEW_SOURCE_SHA="$EXPECTED_SHA" PYTHONDONTWRITEBYTECODE=1 python3 scripts/test_gramsetu_rich_city_closed_v6_0.py
          scratch=$(mktemp -d)
          trap 'rm -rf "$scratch"' EXIT
          python3 scripts/package_gramsetu_rich_city_closed_v6_0.py --repo . --sha "$EXPECTED_SHA" --out "$scratch/review.zip"
          python3 -m zipfile -e "$scratch/review.zip" "$scratch/extract"
          export GS_CLOSED_ARCHIVE_ROOT="$scratch/extract/gramsetu/marketplace"
          export GS_EXPECTED_SOURCE_SHA="$EXPECTED_SHA"
          node gramsetu/marketplace/e2e/rich-city-closed-archive.cjs
          node gramsetu/marketplace/e2e/rich-city-closed-v6-0-routes.cjs
          node gramsetu/marketplace/e2e/rich-city-saved-address-v6-0-packaged-dormant.cjs
          python3 -c 'import json,sys; m=json.load(open(sys.argv[1])); assert m["source_sha"]==sys.argv[2] and m["version"]=="GS_RICH_CLOSED_REVIEW_V6_0" and len(m["files"])==152 and m["production_ready"] is False and m["deployable"] is False and m["server_runtime_included"] is False' "$GS_CLOSED_ARCHIVE_ROOT/review-manifest.json" "$EXPECTED_SHA"


'''
    s=s[:a]+old+new+s[b:]
    s=one(s,'needs: [v5-3-current-source-and-role-review, current-v5-4-closed-review]','needs: [v5-3-current-source-and-role-review, current-v5-4-closed-review, current-v6-0-closed-review]')
    s=one(s,'{"v5-3-current-source-and-role-review","current-v5-4-closed-review"}','{"v5-3-current-source-and-role-review","current-v5-4-closed-review","current-v6-0-closed-review"}')
    s=one(s,'Require current V5.9 closed review and retained current-source rich regression plus historical closed archives','Require current V6.0 closed review plus all retained historical V5.9 and earlier closed regressions')
    return s
def actor(s):
    s=paths(s)
    a=s.index('      - name: Exact current E04 seller unknown ACK and own draft recovery');b=s.index('      - name: Remove owned historical review worktree',a)
    x=s[a:b]
    x=one(x,'Exact current E04 seller unknown ACK and own draft recovery','Historical exact 6ce6 V5.9 E04 seller recovery plus current V6.0 source identity')
    x=env(x,'EXPECTED_SHA');x=freeze_worktree(x,'EXPECTED_SHA','')
    s=s[:a]+x+s[b:]
    s=one(s,'python3 scripts/verify_gramsetu_reviewed_v5_9_source.py --repo . --sha "$EXPECTED_SHA"','python3 scripts/verify_gramsetu_reviewed_v6_0_source.py --repo . --sha "$EXPECTED_SHA"')
    s=one(s,'Require independently reviewed committed V5.9 inventory','Require independently reviewed committed V6.0 inventory and retained evidence')
    return s
def batch(s):
    s=paths(s);a=s.index('  current-signed-partial-delivery-full-refund-support:\n')
    x=s[a:];x=env(x,'EXPECTED_TRIGGER');x=freeze_worktree(x,'EXPECTED_TRIGGER','');x=one(x,'Verify current source, derive isolated signed review and run joined native browser scenario','Verify V6.0 identity and retain exact 6ce6 V5.9 signed native/browser regression')
    return s[:a]+x
def recovery(s):
    s=paths(s);a=s.index('  current-native-request-and-payment-recovery:\n')
    x=s[a:];x=env(x,'EXPECTED_TRIGGER');x=freeze_worktree(x,'EXPECTED_TRIGGER','');x=one(x,'Verify exact current source and replay isolated loopback TLS native proof','Verify V6.0 identity and retain exact 6ce6 V5.9 loopback TLS native proof')
    x=one(x,'--package "$P" --repo . --sha "$EXPECTED_TRIGGER"','--package "$P" --repo "$V59_ROOT" --sha "$EXPECTED_TRIGGER"')
    return s[:a]+x
def home(s):
    a="      - 'gramsetu/marketplace/db/**'"
    s=one(s,a,a+"\n      - 'scripts/reviewed-gramsetu-v6-0-source.inventory'\n      - 'scripts/verify_gramsetu_reviewed_v6_0_source.py'")
    assert s.count('scripts/verify_gramsetu_reviewed_v5_9_source.py')==3
    s=s.replace('scripts/verify_gramsetu_reviewed_v5_9_source.py','scripts/verify_gramsetu_reviewed_v6_0_source.py').replace('Verify exact trigger V5.9 inventory and Q12 review package','Verify exact trigger V6.0 inventory and Q12 review package')
    return s
funcs={'gramsetu-rich-shell-integration-qa.yml':rich,'gramsetu-actor-runtime-closed-review.yml':actor,'gramsetu-batch-signed-v5-review.yml':batch,'gramsetu-neon-fetch-request-recovery-review.yml':recovery,'gramsetu-home-cod-postgres17-contention.yml':home}
patch=[]
import yaml
for n,fn in funcs.items():
 path='.github/workflows/'+n;old=(repo/path).read_text();new=fn(old)
 before=yaml.safe_load(old);after=yaml.safe_load(new)
 assert set(before['jobs'])<=set(after['jobs']),n
 for k,v in before['jobs'].items():
    assert len(v.get('steps',[]))<=len(after['jobs'][k].get('steps',[])),(n,k)
    assert v.get('name')==after['jobs'][k].get('name'),(n,k)
 (out/n).write_text(new)
 patch.append(''.join(difflib.unified_diff(old.splitlines(keepends=True),new.splitlines(keepends=True),fromfile='a/'+path,tofile='b/'+path)))
(out/'workflows-v60.patch').write_text(''.join(patch))
print('PASS all five workflow YAML parse, original job IDs/display names/step counts preserved')
