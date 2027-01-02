# V5.3 exact 9e09 native Fetch + canonical owner-order read review, LOCAL TEST only
Source: 9e09d43b3932da65853ca69e2947e06b1b4fbe9f; closed archive SHA256 aec49d5a82cf121977018ef67bcb91f29ee28e0b8da317354bb2093a3771f828; raw review manifest SHA256 cef157f80f0fb90c17d291142ac78167b257fef655ec06b81267032c93241a13. Exact 141 source/archive asset members, 31 default-null flags, production_ready=false and deployable=false. Prior frozen V5.1 package untouched. The inherited adapter header's "modeled" describes that prior V5.1 implementation; this derivative replaces its rows entirely with actual canonical SQL, not a new mock. All real/default activation remains unconditionally 503. Only the local fixture origin, exact synthetic dpl_LOCALV9 and isolated local profile allowed.

The V5.1 binder is independently re-pinned to exact current source/packager/manifest. Only temporary RICH_CITY_BUILD is compiled for the one reviewed owner order-list route and signin/session/logout; 30 other flags remain null. Outer reviewer lease uses two ephemeral Ed25519 reviewers separately from the two host-approval keys, each bound to source/archive/artifact/issuer/origin/expiry. Canonical Neon auth and proxy verify signature, exact issuer/JWKS, provider session and emailVerified; the upstream provider is a synthetic local cryptographic issuer **not a real Neon hosted session**. No secrets, identity/proof keys or raw account records shipped. The native 0256 core uses exact 0225 SQL signed challenge, binding, owner list, final session/actor confirm, and restricted customer NOLOGIN role. The fixture bridge has a fixed four SQL statement allowlist plus transaction controls and directly checks exact effective callable-function inventory and no raw table privilege. No generic RPC input, request-selected SQL, body-supplied actor, or mutation route. Actual owner order ₹30 from same canonical 0231 disposable fixture, same valid separate buyer empty SQL result. Wrong expected actor, unaffiliated actor, extra args, overlimit, write path, wrong origin, unsigned/revoked/expired/unverified session and rotation before confirmation blocked; two exact successful read commits (savepoint simulation), one rollback. Full outer original 0231 fixture is retained with only the owner-list stage substituted; all other actual native actions retain original implementation. No new canonical SQL/DDL/role grant, no provider, host or real funds. Not real PG TCP/hosted role login, distributed rate limit, or independent external signer. Native PGlite outer transaction only.

## Reproduce
Use an owned scratch archive checkout of exact source with no uncommitted files. From repo root:
```
SHA=9e09d43b3932da65853ca69e2947e06b1b4fbe9f
git archive "$SHA" gramsetu/marketplace scripts/gramsetu-commercial-payment scripts/package_gramsetu_rich_city_closed_v5_3.py scripts/rich-city-closed-source-allowlist-v5-3.json | tar -x -C "$SCRATCH_SOURCE"
python3 scripts/package_gramsetu_rich_city_closed_v5_3.py --repo . --sha "$SHA" --out "$SCRATCH_ARCHIVE/review.zip"
sha256sum "$SCRATCH_ARCHIVE/review.zip"
python3 -m zipfile -e "$SCRATCH_ARCHIVE/review.zip" "$SCRATCH_ARCHIVE/extract"
(cd "$SCRATCH_SOURCE"; sha256sum -c "$PACKAGE/EXACT-SOURCE-PINS.txt")
cd "$SCRATCH_SOURCE/scripts/gramsetu-commercial-payment/actor-runtime-review"
npm ci --ignore-scripts --no-audit --no-fund
mkdir -p review-neon-fetch-v53-native
cp "$PACKAGE"/fixture-overlay/* review-neon-fetch-v53-native/
GS_SOURCE_ROOT="$SCRATCH_SOURCE" GS_CLOSED_ROOT="$SCRATCH_ARCHIVE/extract/gramsetu/marketplace" GS_FETCH_NATIVE_DRIVER="$PACKAGE/native-fetch-driver.mjs" node review-neon-fetch-v53-native/verify.mjs
```
Node24 local and exact pinned PGlite dependency, Python3.12. The actual test is native standard Fetch Request/Response, not a browser or deployed URL. Exact native fixture checks 132 baseline migrations + 0205–0246 and completes original 100 stage proof/rollback. No root/remote writes. Package contains only source, metadata and documentation; fixtures/DB/archive/raw logs/private credentials excluded.
