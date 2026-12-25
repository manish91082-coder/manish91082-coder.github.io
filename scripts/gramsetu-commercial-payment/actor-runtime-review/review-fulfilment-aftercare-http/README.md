# Existing signed TEST fulfilment, receipt and return grant HTTP consumer
Review only, exact 7d4c54c source baseline. No new SQL, role, grant issuance,
external host, accounts, real data, payment or refund. Reuses 0223 signed
aftercare grant and typed wrappers, with actual 0231 fixture independent
reviewer-provisioned grants. Preserve previous 0256-hardened and 0257 review
packages and exact source history.

`createScopedAftercareGrantHttp` accepts only exact same-origin POST
`/api/gramsetu/aftercare/private/<typed route>`: customer receipt list and
receipt read/issue; customer, seller or counter exact return worklist
operation; owner return read; independent seller approval; independent
counter receipt, PACK/HANDOVER worklist, seller pack and independent counter typed handover. ACCEPT is deliberately denied by this consumer. Separate lane and key, exact actor/session/profile/source/
deployment, args digest, resource, scope and grant expiry. Grant resolver
must return already independently reviewed grant matching immutable request;
never browser-selected or issued by this consumer. Existing receipt read
may create one idempotent original-amount TEST document, so session and grant
are rechecked before commit. No support text, payment/refund, unbound raw handover or
return request issuer. Return creation stays in existing separate 0231 signed
native issuer route; its private token and approved packet must be independently
reviewed before HTTP activation. Existing receipt/return permissions are not
widened. Pinned TLS connector verifies exact independently reviewed full
native lane ACL and transports only this narrower SQL subset, no credentials
provided. Committed rate and backend/host approval separately required.

Run with locked PGlite from actor-runtime-review parent:
`node --test review-fulfilment-aftercare-http/driver.test.mjs`; then
`node review-fulfilment-aftercare-http/verify.mjs`. Exact 132+0205–0246 plus preceding
0257 claimless pickup candidate, 0256-hardened core and 0257 pickup read native
fixture transformed only in memory. Actual same-order original 100 stages
including native independent issuer request; now receipt list/read (foreign
owner null), return worklist, seller approval, independent counter receive
(wrong actor denied), owner return read and original receipt restore execute
through actual HTTP consumer and native signed grant proof. Session rotation
rolls back first receipt issue and staff mutations before confirmation; exact
replays preserve counts; returned item quarantine and finance/refund native
simulation unchanged. Whole fixture rollback remains. Driver unit fake TLS
only; actual network/host/login not claimed.

Exact full native rerun PASS: PACK worklist, pack/replay, HANDOVER worklist, typed one-time proof handover/replay and wrong actor denial, original receipt/return tests, all 100 stages. Raw synthetic proof remains only private process memory and exact signed typed route, never logs or generic endpoint. Original receipt/return-only candidate unchanged.
