# Frozen historical support browser V3 fixture review

This is test-only. Preserve historical source 08f654279c6596e310c7023c5c4270fb4725dad9, closed archive SHA256 3a88d39d1895ba0291ca1fd83b08797cd2bec1b032ddc90c4d0a8d6f27e4b768 and reviewed manifest 71e1f0438c486b79428aa6bca71f0437d0c8113beedf5ae99bce3e63f0ad7106. The triggering local mirror 3736f79a91b55003827184ad16f34f9452db1f1a (remote equivalent tree 8caa294f6303fe8bc34b76c46fe139dbfd99c800) supplied frozen review inputs. It does not claim current runtime/host evidence.

Actual CI historical 0071db3 run 51847122784 job 160291167400 failed when second support list returned HTTP401 authentication_required/GS_ACCOUNT_CHANGED. In the 08f dispatcher an anonymous session response clears the cookie. The old raw fixture sign-in can overlap initial page binding; an old late anonymous response deletes the newly issued session. This is fail-closed availability, no identity bypass. The independently derived probe reproduces this exact ordering using actual Chromium and the frozen signed historical dispatcher unit fixture, intercepting local test transport deliberately; no native DB/provider/network in that focused probe. Old ordering denied after successful sign-in/read; draining first retained exact actor. Actual probe RC0 SHA256 bb4f84330a7f8b3e779d6d1d9a887c230bb0779fc597485e8af111c5db3afc3d.

Normal historical native/browser driver remains real localhost HTTPS without request interception. At new context startup, track all session requests before navigation, wait mounted collection (after historical binding), drain exact pending requests, no time sleeps or mutation retries. Explicit Ops cookie/wrong owner expected actor yields 401; all prior independent role/assign/recheck/owner close/return/refund/receipt tests remain. Full actual native+Chromium390/1440 terminal RC0 SHA256 99e7eb7f5ebe1c667616b3dc5bc317abb6ca99af341a3a66a701273e7fa8feca, all 8 startup barriers, 14 role ACL checks, rollback stock/order/ledger, original independent 100-stage continuation and complete rollback. Initial owned packaging mistakenly omitted historical static source and failed before browser (SHA af7031d83b601b4ef1fb1ad90ed5687f333d53da076597c3a23002b231b9960b), corrected by materializing exact pinned archive/source and never changing production checks. No hosted auth, real accounts, provider, or payment.

## Registered CI integration
After the existing review-local-tunnel-ci-v2 derivation and OUTPUT-PINS verification, run:

```sh
(cd review-historical-support-auth-drain-v3 && sha256sum -c SHA256SUMS)
python3 review-historical-support-auth-drain-v3/derive.py --actor-root "$base" --write
export GS_CURRENT_BROWSER_DRIVER="$base/review-rich-dispatcher-current-08f/browser-support-driver-ci-v3.py"
GS_PLAYWRIGHT_ESM="$GS_HIST_ROOT/gramsetu/marketplace/e2e/node_modules/playwright/index.mjs" node "$base/review-rich-dispatcher-current-08f/cookie-race-probe.mjs"
```

Keep all existing source manifests/unit tests and final verify.mjs. The generator requires exact b8cb04ae... V2 driver and 638b86a0... original unit fixture SHA and validates both generated outputs (3b13e495... and 7a315883...). It writes only distinct new names into the historical ephemeral mirror, never edits the frozen sources. No runtime/auth policy change.
