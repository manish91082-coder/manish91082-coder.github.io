# City catalogue locality review

Review candidate for E04. Apply the SQL only to a disposable test database after the normal 0203 collection migration, the reviewed 0221 paginated collections and the reviewed 0224 public collection capability. The migration seeds no review rows and grants no new access. The existing guest runner and role settings remain in effect.

A Village placement requires a current rural determination tied to the verified producer site, origin claim, SKU and specific activity. The latest decision is authoritative. Expiry, revocation, a changed site snapshot or loss of reviewer authority closes Village placement. Existing Art placement remains independently eligible. A qualifying Art offer keeps the same ID, category, price, SKU and stock in both collections. A packed claim does not match a made/processed filter. Rural checks stay within the bounded browse scan and no review evidence is returned.

The guest route must be assembled with the current app's `gramsetu/marketplace/collection-page-contract.mjs` beside the existing hardened server module. The candidate test exercises that assembly using synthetic transport data. Earlier pinned runtimes and their manifests remain historical. An updated server runtime and a reviewed workflow to issue or revoke locality determinations are required before hosted acceptance. The current SQL table has no application writer. Neither a category, place name, private evidence hash alone nor a seller-supplied locality value can authorize a public rural placement.

## Isolated operator rehearsal

Apply `city_test_locality_review_workflow.sql` after the locality migration on the disposable TEST database. Its functions use the authenticated actor, the independent verifier and Operations approver assigned on the current origin supply link, and the linked canonical claim, site and SKU. The verifier records an authority reference and evidence digest with explicit confirmation. The assigned approver can read that exact proposal and confirm it. Pending and stale proposals confer no placement. The assigned current Operations approver can revoke the issued decision even when the supply link later closes. Direct table access for app actors stays denied. The workflow does not fetch evidence, create role grants, write listings or reserve stock.

The proposal identifier gives exact retry and readback. Approval and revocation preserve their first recorded timestamps on retry. The default-closed hosted runtime does not yet expose these RPCs. An approved operator form and scoped runtime review are required before relying on this workflow for hosted acceptance.

## Local operator form

The existing rich catalogue workspace mounts the operator form only for an independently reviewed exact TEST build and assignment. The manifest pins the actor, verifier or Operations role, origin, source, route manifest, supply-link reference and single request ID. The current assignment and session are checked before and after calls. The UI loads the evidence readback before approval, requires separate confirmations for writes, and clears private data on account change. When a write response or readback fails, the UI keeps the exact retry payload in memory and asks for server status. No browser storage is used.

The default-closed bundle has no locality UI approval export. A future reviewed protected binder must supply that optional export. The browser test uses an injected synthetic RPC transport. Hosted work still requires an independently reviewed route binding for the four exact SQL RPCs, a protected build and same-build authenticated acceptance. The UI manifest alone cannot grant a role or activate a service.

## Protected route candidate and loopback proof

`locality-test-operations.mjs` handles the four exact locality operations on the existing private Operations RPC path. It stays closed until an explicit TEST host supplies protected request admission, current server-side session resolution, the reviewed actor assignment and a scoped SQL executor. It denies unrelated methods, wrong session, actor, role, request, supply and origin before database dispatch. It limits the JSON body and rejects unexpected response fields. The expected-actor header is checked against the server session rather than used as identity.

`locality-operator-native.cjs` and `test_locality_operator_browser.py` use a loopback-only ephemeral TLS host, synthetic session cookies and the real disposable PostgreSQL functions. The browser uses the existing Hindi form and the same HTTP route candidate intended for protected TEST integration. Database admission runs with the authenticated synthetic actor and fixed SQL function names. The fixture uses separate verifier and Operations browser contexts and checks the actual collection state after proposal, approval and revocation. The local certificate and session fixtures have no hosted use.

Hosted assembly still requires an independently reviewed protected route and session binding, approved exact TEST database and same-build acceptance. The frozen historical dispatcher and its manifests remain unchanged.

## Exact protected host binding candidate

`locality-protected-host.mjs` composes the existing managed Neon Auth verifier, the scoped operations handler and the server-only Data API transport. Its separately reviewed manifest pins the observed origin, source, archive, deployment, V8 route manifest, Auth/Data API pair, TEST database and two distinct assigned actors. The exact protected host must provide current deployment admission, independently verified binding status and committed rate admission. Reserve these four exact paths for this adapter and return its response directly. Other operations remain with the existing dispatcher.

Auth and Data API must resolve to the same Neon branch endpoint and TEST database. The server sends only the freshly validated session JWT to the pinned Data API endpoint. It revalidates the initiating actor and managed session before the RPC and again before returning private data. The V8 client knows the four argument shapes but enables them only when the reviewed full-synthetic route manifest admits them.

The local browser uses the actual V8 transport and adapter with simulated Neon network endpoints and synthetic signed sessions. The Data API fixture invokes the real disposable PostgreSQL functions. This covers exact deployment and branch binding, rollback, rate and identity denial, and lost-response recovery. It does not establish hosted provider access. The protected production package and historical dispatcher are unchanged.
