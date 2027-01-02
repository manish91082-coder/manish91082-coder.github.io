# Portable direct TLS Node ingress (review-only)
Exact current review branch 2f10619. The existing rich dispatcher candidate
is responsible for signed host, user, actor and route authorization. This
small ingress function converts an actual Node HTTPS request to Fetch Request
without rewriting the body or trusting forwarded host/identity headers. It
does not create a production server or select a host. Default CLOSED, enables
only with external separately reviewed exact dispatcher and HTTPS origin.
Does not accept a TLS-terminated proxy connection; any hosting platform adapter
with trusted termination metadata is a separate review. Never set enabled=true
with a generic handler as an actual deployment.

Request bound includes raw header count/bytes, fixed actual TLS host and
origin, GET/POST methods, bounded target and per-route body; no ambiguous
length/transfer encoding. One aggregate deadline covers request body, dispatcher
and response reading, never automatic write retries. A timeout does not prove
noncooperative side effects were cancelled; exact payment/order readback remains
necessary. Bounded 5 MiB response, no-store, multiple cookie fields correctly
preserved, generic failure with no secret/log. Explicit ingress header allow-list strips forwarding and fake platform metadata;
connection-nominated authority headers and ambiguous normalized/encoded paths
are denied before any dispatcher call. HTTP server parser and header/connection limits,
current signed host policy, TLS trust, restricted actual roles/issuer and
webhook authorization remain deployment responsibilities.

Run `node --test test.mjs` using Node 22 and openssl. Five actual isolated
loopback HTTPS tests with ephemeral local trusted TLS, stub dispatch only:
closed, wrong Host, metadata stripping/raw bytes/cookies, request/response
bounds, aggregate timeout and slow partial body, ambiguous raw path and
connection-nominated authority header negatives. Initial wrong-Host test hit TLS
SNI mismatch before HTTP; corrected only test SNI/certificate fixture so trusted
local certificate verifies while deliberately wrong HTTP Host reaches ingress.
No TLS verification disabled, no stored certificate or private key, actual
host/provider call, real credentials, user or production change. Full same-running
signed dispatcher integration remains separate from these transport tests.
