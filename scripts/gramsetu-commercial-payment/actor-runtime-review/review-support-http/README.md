# Narrow 0223 signed TEST support grant consumer (review candidate)
Exact historical 7d4c54c runtime source. Separate from existing
paid/refund proof; no generic grant, new SQL, permission activation,
real customer data or external outreach.
Five exact typed support operations only, buyer open/list/read/owner actions,
Ops assignment/list/assignees, support worklist/read/start/resolve. Current actor
is selected by independent signed explicit map {buyer,staff:[staff1,staff2],
operations}, four distinct actors. Membership overlap in underlying signed
TEST profile never determines actor role; exact action/lane and current session
must match. No caller-supplied grant. Independent server resolver must return
exact already-reviewed immutable intent (profile/source/deployment/session/
actor/route/args/scope). Canonical native support transitions and revision,
independent recheck/assignment and historical privacy remain authoritative.
Full effective role ACL and TLS driver identity separately verified; this
consumer transports only narrow typed support subset. No payment/refund,
generic order mutation, outbound contact, or support text to outside systems.

Run node --test test.mjs from review-support-http with pinned parent
bounds.mjs, live-rpc-contract.mjs, live-native-driver.mjs (source pins below).
2/2 tests cover exact allowlist/default closed and actor membership overlap,
wrong role/action and unsigned map closed before any native DB access.
Actual support browser fixture, separate current historical profile and
independent grant staging must be verified independently before acceptance.
