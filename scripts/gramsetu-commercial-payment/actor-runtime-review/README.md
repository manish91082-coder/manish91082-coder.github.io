# Closed actor-runtime review regression

**Review only. Not ready for production. Do not import this adapter into the
deployment dispatcher, add this SQL to the production schema, enable login,
create binding registry rows, or provision keys.** 0205 is preserved byte-for-byte
from the independently reviewed closed scaffold. The reviewed source is under
this subdirectory, not the canonical migration directory; no flattened workflow
glob or deployment package includes it automatically.

From a fresh exact baseline checkout (7b8e179e8fdbce47b08e1633dc6b1db4e3424154,
or a descendant with the same first 132 replay-file contents and order), overlay this
directory. Node 22 matches existing CI. Use an isolated CI job/worktree with no
hosted credentials or environment and run:

    npm ci --prefix scripts/gramsetu-commercial-payment/actor-runtime-review --ignore-scripts --no-audit --no-fund
    npm test --prefix scripts/gramsetu-commercial-payment/actor-runtime-review
    npm run test:baseline --prefix scripts/gramsetu-commercial-payment/actor-runtime-review

Dependency is pinned PGlite 0.6.4 and locked to npm integrity. Neither test
suite contacts a live host or uses production credentials. The full baseline
test reads only local source paths after checking exact 132 SHA-256 hashes and
order. Appended later migrations do not skip or alter this frozen 132-file proof. Changes to the foundational bytes/order require an explicit independent re-review; never loosen comparisons or silently skip drift. New migration gates get separate tests.

- Core mock: six exact typed RPC methods, closed on stale or malformed
  configuration, release/auth/rate/ACL/role mismatches, non-allowlisted
  methods, session switch, result leak, uncertain commit; fake connector only.
- Native ACL unit: actual disposable PGlite catalogs, catches schema names
  such as pgx_shadow, table/column/sequence/function grant drift.
- Canonical digest and ACL parity: exact SQL function extracts versus JS
  canonicalization and effective per-role signature hashes.
- Quota fixture: exact SQL proof/wrapper extracts in synthetic fake future
  gate; last allowed order can commit; next admission denied; stale review
  digests and changed effective ACL rejected.
- Full baseline: exact 132 replay files and untouched 0205, all 482 canonical
  function metadata/definitions and 47 policies preserved, only seven new exact
  NOLOGIN wrapper owner EXECUTE grants, empty registry, false wiring gate,
  precise customer/seller callable ACL digests, direct table/canonical RPC and
  forgery denied, legacy authenticated/anonymous behavior unchanged.

PGlite is a disposable PostgreSQL-compatible local runtime, not native hosted
Neon evidence. Existing Database QA already uses pinned PostgreSQL 17.12
container and Node 22; after 0206 is reviewed, integrate a separate equivalent
disposable native PG regression and add this explicit review suite to CI. Keep
the existing auth/commerce/restore regressions, and do not replace them with
these local mocks. No hosted mutation, credential, deploy, provider payment,
commercial release, historical aftercare, or LIVE direct-cutover is verified here.

## 0206 review-only addendum

Run additionally:

    npm run test:wiring-closed --prefix scripts/gramsetu-commercial-payment/actor-runtime-review

Exact revised closed 0206 SHA 632ca4bde5d4c4d97b277d19e292f31e42abeb262f38bb055e41932d67438173.
This applies exact closed 0205+0206 only in fresh local PGlite, after pinned 132
baseline checks. Intentional closure source drift rejects atomically; ten
approved canonical function bodies and three RLS expressions update exactly;
all 482 function metadata/ACL and 47 policies preserved otherwise, 120 direct
auth.uid fallbacks remain untouched, new roles NOLOGIN with unchanged effective
ACL, forged GUC cannot change legacy identity, empty registry and both gates
immutable false. Separate business-path TEST fixture with local gate
substitutions is not included in this CI source package: it is a different
test layer and must not authorize actual LIVE role activation. Actual
cross-transaction/concurrent same-request replay, hosted native PG/managed
provider identity, full legacy commercial bypass closure, aftercare and all
rich-shell workflows remain separate gates. No release is enabled by this job.

## Combined exact 0205–0212 review job

The current explicit CI job uses one frozen 132-migration disposable PGlite
replay for the combined stack, not separate duplicate foundation replays.
The 0205/0206 standalone regressions remain available for diagnosis.
The stack-sha256.json and embedded pinned manifest validate exact reviewed
source bytes and sequence 0205, 0206, 0207, 0208, 0209, 0210, 0211, 0212. Appended later
migration paths do not skip the 132 foundations.

    npm ci --prefix scripts/gramsetu-commercial-payment/actor-runtime-review --ignore-scripts --no-audit --no-fund
    npm test --prefix scripts/gramsetu-commercial-payment/actor-runtime-review
    npm run test:combined --prefix scripts/gramsetu-commercial-payment/actor-runtime-review

Node 22, Python 3 stdlib only; exact PGlite 0.6.4 npm lock. Local subprocess
bridge only accesses the freshly generated temp database; no DSN, network,
secrets, live DB, arbitrary service or provider credentials. The combined
runner verifies exact 0209, 0210, 0211 and hardened 0212 source changes/ACL, negative source
drift, canonical metadata, 47 policy parity and new role NOLOGIN/empty
registries/false gates. It then closes the Node database handle and
reopens that same isolated disposable DB for SQL-only synthetic cases.

- 0210 assigned-only buyer and seller enrollment, fresh grant proof,
  wrong actor/lane, argument/resource/expiry, denied direct three staff
  methods, forged/revoked assignment and grant, separate reviewer/Ops,
  document ownership, replay and outer rollback. Only three exact local
  fixture substitutions temporarily enable proof in the dummy DB: literal
  false wiring, named disposable DB allow predicate and synthetic DB pin.
  These are in an outer rollback transaction; NOT deploy instructions.
- 0207 delivery agreement, admitted delivery card/certificate and aliases,
  outsider/invalid/revoked evidence and coverage, no home service activation.
- 0208 receipt/inspection packet, exact replay, original RECEIVE revocation
  before inspection, quarantine invariants, independent partial inspection,
  transfer/source lineage, same-mode checkout trigger negative, no payments.
- 0211 default-closed home-online admission, private append-only tables and
  FORCE RLS, hypothetical LIVE admission denied, existing TEST unchanged.
- 0212 exact final hardened migration SHA
  14cc1f8c1fbfbdf2286dbcaf3e8106e4ae4d2fd22cbbf82207c1f84f183fcfcd;
  exact 12 canonical bodies and 15 wrapper-owner grants, 8 new NOLOGIN lanes,
  previously reviewed core and operational ACLs unchanged, 496 canonical
  functions and 47 policies parity. All 15 typed operations exercised in
  synthetic proof, including catalogue context/permissions/evidence, terms,
  publication, inbound, source-lineage dispatch/receipt and dashboard.
  Exact signed grants cannot dispatch manual untraced or revoked source lots;
  replay, wrong actor/direction and outer rollback proven locally. The source
  proof fixture origin SHA is 3b336368bbb6dd0eaaca6ba82f42c0a6e14f57261f5c72974db89b1dff956047,
  with local portable bridge imports and no provider connections.
- All current tests are SQL-compatible PGlite and synthetic fixtures. No
  browser role flow, genuine provider identity, actual LIVE hold or title
  transfer, provider payout, field/device tests, cross-transaction role
  revocation/advisory lock, aftercare or production readiness established.
  Live guards and legacy path cutover remain separate gates.

The standalone workflow has contents:read, no persisted checkout credentials,
no environment secrets, no deployment, and a 15-minute job cap. CI download
of the lockfile dependency is not proven by local testing, which uses the
already available exact local PGlite version. Do not turn this job into a
production migration pipeline.
