# Local-only loopback tunnel fixture hardening v2

Original exact 1a current DOM/904 job passed; exact 25beb current DOM job
159982771482 then failed before the first browser RPC with an unhandled
local loopback socket ECONNRESET followed by ERR_PROXY_CONNECTION_FAILED,
the same failure seen in historical 7d4 signed-order. The original host
files in current DOM904, combined enrollment904 and historical support08f
have the same rejected CONNECT-before-error-listener pattern. V2 derives
three more exact-hash pinned local fixture host siblings with the same
narrow socket teardown/30s idle guard, preserving the two reviewed original
v1 output bytes. It never changes the real application/role/merchant,
canonical SQL, source manifest, exact allowed .invalid:443 authority,
RPC assertion or browser foreign-egress denial. A rejected/closed local
transport is not treated as an application success. Existing frozen host
source, all manifest pins, prior success and failure evidence stay intact.
Fresh exact CI and actual local fixture rerun required; no actual hosted
network or provider claim. Derive only in a disposable review checkout.
