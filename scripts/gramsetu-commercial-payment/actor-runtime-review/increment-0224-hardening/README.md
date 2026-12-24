# 0224 route hardening separate review (supersedes adapter only)

This is a distinct adapter review delta, not a change to frozen prior 0224
migration or original native/JS evidence. Overlay these additive files beside
increment-0224 and use existing exact PGlite npm lock. Mount neither variant
automatically. Run:

    node --test increment-0224-hardening/*.test.mjs

Exact reviewed hardened route e2f6d56ab80eff394f6e9ac74ab48b80dece5cd31024632d1ed59640d89a7913,
corrected native runner 3f1fd2bf7c702b9c71bb72e5d461ee770c9f2a536d0955a3b8ac95f9d85164e5,
reviewed mock test b37b5d2128c91253e225af9242be2e84cd35b25c2be23e2c63110c02f6dbeb6a.
Prior exact pure contract is imported via one-line re-export, no duplicate
or mutation. Existing 0224 client remains identical.

Valid cheap local checks first, committed global limiter before review
lookup or catalogue query. Fixed native role/host/database/verify-full URI,
reviewed pool constructor, max 2, connect/overall deadline, exact SQL only.
Explicit READ COMMITTED READ WRITE and server statement/lock timeouts;
verify actual session/current role, database, isolation, read_only='off'
and actual timeout settings before locked read. READ WRITE permits row
locks required for exact review revocation semantics; does not authorize
business writes. The dedicated role exact sole EXECUTE/raw write ACL
restriction must still be independently verified before actual LOGIN.
No query error, abort, timeout or uncertain transaction can release
connection for reuse; abort destroys connection, never blind retry.
Three frozen mock tests exercise role/settings mismatch, rate before
review, abort/deadline/unknown outcomes. No real network or driver claimed.

Independent actual native-lock-compat test applies exact frozen 0224 SQL
to fresh temporary local embedded PG with explicitly synthetic minimal
parent role tables/functions and empty downstream collection stub. Exact
wrapper does lock review and independent-role rows; READ ONLY produces
actual SQLSTATE 25006, corrected READ WRITE succeeds under dedicated
session and current role, actual transaction settings, row locks and
commit, review/scope row counts unchanged on fresh admin connection.
Pool facade only sends SQL to this local PGlite instance; no actual pg
Pool, TLS, hosted network or commercial semantics from stub. Original
full 0224 actual canonical native route/cursor/business-scope evidence
remains independently in prior package.

**Activation boundary:** source retained original LIVE configuration
possibility if independently approved pin is valid; do not mount for
LIVE in this MVP testing path. Outer host admission must explicitly require
pin.mode==='test' and exact gramsetu_stock_test_<12 hex> DB, with actual
reviewed binding/project/branch/role and synthetic data. Future LIVE
requires separate explicit owner and Tech/Ops review pin, actual approved
release and matching project/branch and deployment, plus strict rejection
of QA/synthetic/test/sandbox/disposable DB names rather than inferring LIVE
from any non-test-pattern DB. No silently renamed DB or inferred authority.
Actual durable global limiter, role ACL/identity, endpoint, native TLS,
real commercial data and hosted tests still separate. No production
or public release from these results.
