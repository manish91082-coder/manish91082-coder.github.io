#!/usr/bin/env python3
"""Retain every historical job; update only current source inventory plus one bounded closed-review successor."""
import pathlib,sys,difflib,re,yaml
repo=pathlib.Path(sys.argv[1]);out=pathlib.Path(sys.argv[2]);out.mkdir()
H='228657b4e85f687e938498c32c74105810166740';TREE='03afd740decf7abf8d90e31597528a718cf8afbb'
EXPR='${{ github.event.pull_request.head.sha || github.sha }}'
def one(s,a,b):
 assert s.count(a)==1,(a,s.count(a));return s.replace(a,b,1)
def paths(s):
 pat=re.search(r"(?m)^      - (['\"])scripts/reviewed-gramsetu-v6-0-source\.inventory\1$",s)
 assert pat
 q=pat.group(1);a=pat.group(0)
 entries=('scripts/reviewed-gramsetu-v6-1-source.inventory','scripts/verify_gramsetu_reviewed_v6_1_source.py','scripts/*gramsetu*closed_v6_1.py','scripts/rich-city-*-allowlist-v6-1.json')
 return one(s,a,a+'\n'+'\n'.join('      - '+q+n+q for n in entries))
def rich(s):
 s=paths(s)
 a=s.index('  current-v6-0-closed-review:\n');b=s.index('  v5-4-current-source-and-role-review:\n',a)
 old=s[a:b]
 new=old.replace('current-v6-0-closed-review','current-v6-1-closed-review').replace('V6.0','V6.1').replace('v6_0','v6_1').replace('v6-0','v6-1').replace('V6_0','V6_1').replace('==152','==154').replace('closed POS and mixed native role-route review','closed original offer, support recovery and reverse-cost review')
 old=one(old,'          ref: '+EXPR,'          ref: '+H)
 old=one(old,'          EXPECTED_SHA: '+EXPR,'          EXPECTED_SHA: '+H)
 old=one(old,'          test "$(git rev-parse HEAD)" = "$EXPECTED_SHA"','          test "$(git rev-parse HEAD)" = "$EXPECTED_SHA"\n          test "$(git rev-parse HEAD^{tree})" = '+TREE)
 old=one(old,'Verify exact current V6.0 source, packaging negatives and dormant route regressions','Historical exact immutable 228657 V6.0 source, packaging and dormant route regressions')
 s=s[:a]+old+new+s[b:]
 s=one(s,'needs: [v5-3-current-source-and-role-review, current-v5-4-closed-review, current-v6-0-closed-review]','needs: [v5-3-current-source-and-role-review, current-v5-4-closed-review, current-v6-0-closed-review, current-v6-1-closed-review]')
 s=one(s,'{"v5-3-current-source-and-role-review","current-v5-4-closed-review","current-v6-0-closed-review"}','{"v5-3-current-source-and-role-review","current-v5-4-closed-review","current-v6-0-closed-review","current-v6-1-closed-review"}')
 return one(s,'Require current V6.0 closed review plus all retained historical V5.9 and earlier closed regressions','Require current V6.1 closed review plus immutable V6.0 and all retained historical regressions')
def generic(s):
 s=paths(s)
 # Only bare current workspace verifier calls; explicit old worktree retains prior.
 s,n=re.subn(r'python3 scripts/verify_gramsetu_reviewed_v6_0_source\.py --repo \. --sha',r'python3 scripts/verify_gramsetu_reviewed_v6_1_source.py --repo . --sha',s);assert n
 return s
def actor(s):
 s=generic(s);a=s.index('  current-v60-durable-mixed-native-browser-review:\n');x=s[a:]
 # Exact native mixed V6.0 regression remains on reviewed 228657, not relabeled V6.1.
 old='''          Q=$(mktemp -d)
          stage="$A/.gs-v60-durable-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
          test ! -e "$stage"
          trap 'rm -rf -- "$Q" "$stage"' EXIT
          mkdir "$Q/tmp"
          python3 scripts/package_gramsetu_rich_city_closed_v6_0.py --repo . --sha "$EXPECTED_SHA" --out "$Q/review.zip"'''
 new='''          Q=$(mktemp -d)
          stage="$A/.gs-v60-durable-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
          old="$Q/immutable-228657"
          historical='''+H+'''
          test ! -e "$stage"
          cleanup_v60(){ git -C "$GITHUB_WORKSPACE" worktree remove --force "$old" >/dev/null 2>&1 || true; rm -rf -- "$Q" "$stage"; }
          trap cleanup_v60 EXIT
          git cat-file -e "$historical^{commit}" || git fetch --no-tags --depth=1 origin "$historical"
          test "$(git rev-parse "$historical^{tree}")" = '''+TREE+'''
          git worktree add --detach "$old" "$historical"
          python3 "$old/scripts/verify_gramsetu_reviewed_v6_0_source.py" --repo "$old" --sha "$historical"
          mkdir "$Q/tmp"
          python3 "$old/scripts/package_gramsetu_rich_city_closed_v6_0.py" --repo "$old" --sha "$historical" --out "$Q/review.zip"'''
 x=one(x,old,new)
 x=one(x,'--package "$F" --repo . --source "$EXPECTED_SHA" --tree "$(git rev-parse "$EXPECTED_SHA^{tree}")"','--package "$F" --repo "$old" --source "$historical" --tree "$(git rev-parse "$historical^{tree}")"')
 x=one(x,'Actual exact current source-bound rich browser/SQLite/native restart protection','Historical exact 228657 V6.0 rich browser/SQLite/native restart protection')
 return s[:a]+x
names={'gramsetu-rich-shell-integration-qa.yml':rich,'gramsetu-actor-runtime-closed-review.yml':actor,'gramsetu-batch-signed-v5-review.yml':generic,'gramsetu-neon-fetch-request-recovery-review.yml':generic,'gramsetu-home-cod-postgres17-contention.yml':generic}
patch=[]
for n,fn in names.items():
 path='.github/workflows/'+n;old=(repo/path).read_text();new=fn(old)
 before=yaml.safe_load(old);after=yaml.safe_load(new)
 assert set(before['jobs'])<=set(after['jobs']),n
 for k,v in before['jobs'].items():
  assert len(v.get('steps',[]))<=len(after['jobs'][k].get('steps',[])),(n,k)
  assert v.get('name')==after['jobs'][k].get('name'),(n,k)
 (out/n).write_text(new)
 patch.append(''.join(difflib.unified_diff(old.splitlines(keepends=True),new.splitlines(keepends=True),fromfile='a/'+path,tofile='b/'+path)))
(out/'workflows-v61.patch').write_text(''.join(patch))
print('PASS all 5 YAML parse; all original job IDs/names/step counts retained; exact old V6.0 suite pinned; current V6.1 added.')
