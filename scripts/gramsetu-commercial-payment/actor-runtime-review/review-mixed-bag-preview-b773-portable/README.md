# GramSetu mixed bag (pickup + home) — controlled local review only
This is a narrow response to the approved same-cart/separate deliveries, fees,
time and consent requirement. It is **not** full mixed checkout. Existing 0173
pickup batch and 0172 HOME checkout are independent scoped operations; do not
invoke two signed callbacks and call them atomic. No root shell or allowlist
change, no live flag, no real record, no payment provider/merchant and no broad
ACL. Exact immutable source b7731b8591033ca3e15242943635e056bdaa7e41, tree
9e66998d8d2e0ba6206289bbeef66decf9eaade2.

## Executable review contract
* `mixed-bag-review.sql` creates only private disposable schema, SECURITY INVOKER
  read function, both schema and function denied PUBLIC/anonymous/authenticated,
  no service grant, no table or persistence. Requires current canonical buyer.
  It calls original exact current canonical pickup quote and HOME quote (existing
  reviewed and explicitly confirmed address) inside one read-only operation.
  Test-only scope; rejects duplicate physical seller/SKU/site across lanes,
  including exact same source offer; distinct legal owners may share SKU.
  No order/hold/payment/assignment, no private address ID or raw address in
  response. Server carries each independent fee, total, slot/date and terms
  revision/hash plus arithmetic sum and conservative expiry. No promise of
  reservation or guaranteed future capacity. Down migration only in disposable
  DB; no canonical policy/ACL changes.
* `rich-mixed-bag-review.mjs` only mounts the exact cart route with independent
  signed synthetic TEST approval and scoped one-buyer capability, fresh actor
  session, expiry and exact source/route manifest. Exact allowed calls are
  AUTHORIZE and QUOTE, no generic RPC or mutation route. Separate line review
  checkboxes and local acknowledgment, not purchase consent. Both line totals,
  dates and distinct pickup/home fee plus aggregate are visible. No auto RPC
  before user requests quote, no storage, no order, no payment, no retry, no
  claim of current stock. The user must review actual complete legal purchase
  terms in later independently admitted checkout; only approved terms revision
  shown here. Actor switch/offline removes private view, expired/tampered data
  denied. Current production mount remains absent/default-off; a separately
  admitted read-only host signer and least privilege typed port are required.
* `mixed-bag-contract.test.mjs` actual Node 22/22 pure contract. Native and
  browser scripts in this package intended to exercise actual controlled
  canonical quote data, not real/hosted identity.

## Eventual atomic mixed checkout (still not implemented)
1. New explicitly admitted TEST combined capability binds real current buyer,
   session, exact source/route/profile, distinct pickup and home scopes/slots,
   signed address review, quantities, reviewed canonical prices, all terms,
   mode and validity. Live HOME remains nonauthorizing (0191), never promote
   test checkout, 0171 or existing separate capabilities to live.
2. One private transaction wrapper (not two browser callbacks) with global
   lock order integrated across existing pickup standalone/batch, HOME,
   revocation, POS and catalogue/stock operations. Serialize exact customer and
   group request; acquire currently reviewed role/scope/merchant/address and
   route dependencies consistently; deterministically lock all relevant pickup
   slots + home capacity/slot rows, then canonical physical stock lots and
   reservations by owner/SKU/site/lot identity. Current 0173 and 0172 use
   distinct lock ordering; do not add an unreviewed outer wrapper that could
   deadlock or allow wrong actor. Prove actual PostgreSQL17 cross-lane last
   unit/capacity, reversal and cancellation contention.
3. Re-fetch all quotes under locks, compare every term/version/quantity/price,
   tax, fee, currency, expiry, fulfilment date and selected place. Dynamic HOME
   review_until must be conservative and currently valid. A changed amount,
   slot or fee resets that line and aggregate consent; no silent replacement or
   partial reservation. Consolidate or reject overlapping physical stock
   scopes until aggregate availability verified.
4. New immutable canonical-linked mixed group/line provenance (no duplicate
   stock/financial ledger); unique owner/group request + canonical per-entry
   independent request IDs and proof hash, no reused standalone/batch entry.
   All lines create exact existing canonical pickup/HOME orders and stock/
   slot holds in single DB transaction or ALL rollback (including any write on
   first line before second-line failure). No payment starts in transaction.
   Exact owner-only group readback survives fresh login / lost acknowledgement,
   no automatic resubmit. Proof secrets never stored in raw logs or another
   buyer account. Confirmed seller obligations remain separate.
5. Independent seller decisions. After one seller declines, release only its
   exact stock/slot once; ready approved lines may continue, fee/time/amount
   change requires buyer reconfirmation before any charge. No payment for
   declined or unaccepted lines. Current 0144 provider intents are
   order + exact merchant specific, 0173 explicitly separate canonical
   payment obligations. A combined order review is not combined payment.
   Existing lawful separate payment obligations may only be presented clearly.
   A true single aggregate capture requires independent permitted merchant/
   split allocation, durable one provider intent + exact per-order immutable
   canonical allocation, no double charge, partial-decline/late-capture/
   refund and reconciliation/refund-to-original-method protections. Do not
   implement assumed multi-merchant funds routing without genuine provider
   account, merchant contracts, legal/settlement review and existing exact
   consent. No netting reverse transport liability from buyer refund.
6. Test before scope release: wrong/expired/revoked actor/address/role, stale
   pickup/home quote and terms, duplicate group/entry/proof, lost commit ACK,
   canonical exact row parity if second lane fails, both native real
   concurrent last unit + shared pickup/HOME/POS stock, duplicate payment
   attempt, partial seller decline, explicit reacceptance of changed fees,
   separate home/pickup delivery and receipts, partial/full cancellation/
   return/refund/settlement accounting and case-preserving rollback. Same
   immutable host and real managed TEST issuer + actual provider sandbox later;
   separate field, device and commercial evidence. Never disguise synthetic
   review as executable purchase.

## Verified results and reproduce
Actual immutable source b7731b8, fresh local PGlite, canonical baseline132 plus
review stages 0205–0247, no broad ACL or original policy/definition change.
Native terminal RC0 log digest
5480b68f49624185e45e49d9edf23b5b461366c08277a36b05d32a3a29a90a59.
Actual same SKU independently owned producer/seller and title-retail custody,
canonical pickup ₹30 including ₹5 center fee and HOME ₹37 including ₹7 delivery
fee; combined review total ₹67 / fees ₹12. Full canonical row parity across
orders/lines/events, lots/holds/capacity, payments/returns/assignments. Wrong
owner/role/slot/quantity, same physical scope overlap and revoked scope/address
deny. Complete disposable transaction rollback. No downstream HOME/pickup
submit or provider operation executed in this new review; previous fixtures
remain independent.

Browser actual Chromium 10/10 RC0 desktop 1440 and mobile390, log digest
41472fc65ff9c1f2d20f80d1179b75c12425ad63e171fab293135eb0a924c175.
**Intercepted local signed route replay of exact current native canonical
synthetic quote**, not a genuine mounted native HTTP/managed-auth host.
Success, tampered fee, actor switch while response pending, expired capability
and default-off; separate line acknowledgment and one explicit quote read,
zero write. Pure contract actual Node22/22 PASS. No raw logs, local quote
payload, archive binaries, database, generated signer private keys or credentials
included. No genuine provider tests, no live commercial behavior.

Run from package with existing pinned official PGlite 0.6.4 and Playwright
1.56.1 + corresponding Chromium binary (no external services):
```bash
export GS_MIXED_REPO=/absolute/exact/clean/local/checkout
export GS_MIXED_WORKSPACE=/absolute/private/scratch
export GS_REVIEW_PGLITE_MODULES=/absolute/pinned/actor-runtime-review/node_modules
export GS_PLAYWRIGHT_MODULE=/absolute/pinned/marketplace/e2e/node_modules/playwright
export GRAMSETU_TEST_CHROMIUM_EXECUTABLE=/absolute/pinned/chromium/headless_shell
./run-exact.sh
```
This reconstitutes only detached disposable test workspace; no source
modification, remote writes or new credentials. Successor source changes
require a reviewed explicit rebind rather than removing source pins.
