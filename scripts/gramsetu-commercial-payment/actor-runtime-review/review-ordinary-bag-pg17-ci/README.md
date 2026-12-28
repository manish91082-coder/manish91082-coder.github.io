# Proposed CI job for detached same-ID two-backend acceptance

Current exact draft `9e9154f456a36f338940633a6b57fbb6ff5c2c4c`, tree `a7bf275e0468ed065ab5cb772a75c4ef7674a60b`. This is a source-only, unpublished test package. Do not run it through GitHub Actions until exact independent review approves staging and one bounded run on the established included CI lane. No workflow changes or dispatch have occurred.

## Runner evidence and scope

- Existing GitHub-hosted Ubuntu 24.04 job 161602389786 at exact head verified native PostgreSQL 17.12, stock-role scope, independent backend revocation lock observation and cleanup. Job 161602390303 exercised same-request and mixed stock/capacity contention and exact rollback under the current trigger source. Neither job covers this detached ordinary bag model.
- Existing E14 cold restore job 161602390369 used the exact embedded PostgreSQL package and verified its bytes, a private socket and full cleanup. This proposal reuses the same version and binary/package digests on the same runner. The local cloud executor denied Unix sockets before any client connected, so execution remains pending here.
- Historical broker job 161602391110 failed its fixed standalone SQLite worker assertion at test.mjs:41:186. Expected accepted/accepted/denied, observed accepted/denied/denied. Its logged trigger/pins passed. No original driver SQLite error code appears. Controlled contention was previously diagnostic only. The PG job is distinct and does not establish the broker failure's cause or authorize rerun.

## Proposed invocation after approval

Use the existing GitHub-hosted image with contents read and checkout without persisted credentials. Set GS_REPO_ROOT to a clean exact baseline checkout, NODE_PATH to the existing browser QA node_modules, and GRAMSETU_TEST_CHROMIUM_EXECUTABLE to the installed Playwright Chromium if needed. Use Python 3.12 with already pinned psycopg[binary]==3.2.13 and cryptography==50.0.0, and Playwright 1.56.1. Verify the bundle checksum and run bash run-reviewed.sh --validate-source-only first. Then bash run-reviewed.sh --reviewed-ci-run is allowed only in the reviewed GitHub runner.

The proposed job generates two fresh synthetic browser UUIDs from the ordinary cart and asserts that the explicit retry matches the frozen envelope exactly. PostgreSQL confirms the separate transport and canonical normalized entry digests. The program requires two distinct competing backends and a third observer, verifies actual blocking and exactly one committed result, then proves same-ID projection, current actor/session and cancellation denials, typed paid receipt, balanced fixture ledger, sibling independence, second-offer stock and slot rollback, a fenced explicit retry, zero table rows and removal of the socket/database scratch directory. Temporary test role and schema exist only in the new cluster.

The aggregate summary is emitted only after verified process and directory teardown. No raw synthetics, browser hashes, logs, account identifiers, database data, receipts or exercise keys are uploaded. This is real backend execution of a detached fixture when run. It does not exercise an existing governed site route, seller or Finance approval, or any hosted merchant. The approved canonical same-order integration remains a separate gate.
