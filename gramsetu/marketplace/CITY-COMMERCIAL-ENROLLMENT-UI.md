# Protected commercial enrollment UI (default off)

The isolated `city-commercial-enrollment.js` module has no default activation
and does not change the existing public synthetic or staging routes. It accepts
only a compiled, trusted deployment adapter via
`configureCityCommercialEnrollment({enabled, getSession, callRpc, loadApprovedArtifacts})`.
No query string, local storage or synthetic fixture switch enables it. The
parent shell should mount its relevant routes **instead of** their legacy
synthetic/demo forms when the protected commercial mode is enabled.

* `getSession()` returns the current authenticated managed session's user ID;
  `callRpc` authenticates each call. The module only permits actual policy,
  owner enrollment and activation reads, enrollment submission, and own buyer
  activation from 0143/0146. No arbitrary role grant or policy switches.
* `loadApprovedArtifacts({role,policyId,termsVersion,privacyVersion})` must
  return `{termsText,privacyText}` for the exact current server-approved policy.
  The trusted service should obtain these from the approved repository or
  same-origin private endpoint; no secret, external AI or private evidence in
  browser. Text is rendered as text, never HTML. SHA256 of exact UTF-8 bytes is
  checked against both authoritative policy hashes. Missing, invalid, or
  mismatched documents disable submission. Actual approved documents or
  delivery service are not yet available.
* Separate required terms, processing, accuracy and approval-boundary
  confirmations; business payload aligns with registration 1.2 and current
  approved MP site, actual producer type distinct from organisation type,
  distributor's PARTNER/DISTRIBUTOR mapping. No raw identity or bank documents,
  public profile consent, contact marketing or evidence upload in this form.
* Status only after current owner's server read. Current role activation is not
  an automatic sale, stock, payment, route or legally authorized commercial
  operation. Buyer activation is explicit and verified identity proof enforced
  by server; business review and distinct Operations approval stay on trusted
  staff workflows. No dummy agreement, card or certificate as real evidence.
* Session switch clears displayed records and private form; async responses
  must match the current panel and session epoch. No private payload on shared
  browser persistent storage. Unknown write result does not auto-retry: first
  explicit owner read, then same request and exact body in the same panel if
  absent; modified body is denied. No cross-reload write recovery is claimed.

Browser regression tests use explicitly synthetic hashed document content and
injected RPC mock; actual 0143 and 0146 SQL lifecycle is independently tested
with rollback-only native-style PGlite and integrated native runner. The UI
does not itself establish real document approval, secure evidence upload,
real auth provider verification, staff identity/capability, real device/field
validation or commercial launch. All remain separate deployment/operation gates.
