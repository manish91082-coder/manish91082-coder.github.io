# Distributor overview -> canonical assigned custody actions (TEST only)
Base: fb52d76fb79eba6496941f4769e8f3e21df8e4dc. All original 47 sourceOptions and prior routes unchanged. The additional distributor card previously displayed a false "अभी बंद" for its enabled overview. Now the directory honestly offers eligibility checking if the reviewed dashboard gate is enabled. After successful existing native role and stock projection checks, distributor overview offers only existing enabled inventory and opaque packet receive/dispatch routes. Refresh clears navigation immediately; missing, stale, revoked, foreign or mismatched stock scope provides no new navigation. A link is an eligibility check, not permission or custody/title/stock evidence. Existing packet module verifies each actor-bound opaque handle, exact confirmation and server result. No new API, asset, build flag, auth grant, backend, actual inventory, sale, payment or public activation. The checked-in build remains default-null.

Apply current-runtime.patch to base or compatible combined candidate, not full overlay shell; verify patch context and previous changes. SHA256SUMS covers source and test.
Test uses real Chromium over local intercepted TEST-only transport, not actual DB/provider. Test exact current base asset files plus two detached overlay files; run from package with exact base repository checked out and unchanged. Test passed at 1440 and 390.
```
sha256sum -c SHA256SUMS
GS_BASE_REPO=/workspace/scratch/98cf6ecc9ead/gramsetu-city-mvp-work \
 GRAMSETU_TEST_CHROMIUM_EXECUTABLE=/workspace/scratch/98cf6ecc9ead/gs-playwright-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell \
 node tests/distributor-overview.cjs
```
Fixture checks default close/no calls, dashboard gate-only no navigation, truthful directory entry, correct scoped overview navigation, wrong actor stock projection and revoked capability removal, valid receive click-through exact confirmed opaque handle and one action + readback, foreign actor cannot see new navigation or submit on direct packet route, extra path denied. Dispatch route remains existing independent packet action; navigation gate is checked for both, fixture action verifies RECEIVE only.
