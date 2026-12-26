# Independent E12 corrected current native/browser replay package
Copy new source-overlay directory only into current exact repository. Never copy into or overwrite historical worktree runner. No other runtime or SQL change. Root can add separate CI step after historical offers test using the triggering actual source checkout, not historical:
```
cd "$GITHUB_WORKSPACE/scripts/gramsetu-commercial-payment/actor-runtime-review"
export GS_REVIEW_REPO="$GITHUB_WORKSPACE"
export GS_TEST_CHROMIUM="$(cd "$GS_REVIEW_REPO/gramsetu/marketplace/e2e" && node -e 'console.log(require("playwright").chromium.executablePath())')"
test -x "$GS_TEST_CHROMIUM"
export PATH="$RUNNER_TEMP/gs-browser-python/bin:$PATH"
(cd review-0233-browser-native-current-anchor && sha256sum -c SHA256SUMS && node run-0233-browser-native.mjs)
```
Existing workflow already installs locked dependency on trigger checkout. Keep historical test and hash independent and explicit old handler in owned historical worktree. No new permission/provider or production.
