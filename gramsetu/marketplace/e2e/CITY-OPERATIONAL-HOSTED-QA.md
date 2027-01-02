# Exact protected City operational QA (3dd6c3e)

This harness **is not a release or deployment script**. It accepts only the
managed operational package built from
`3dd6c3e74beb1d75baafa6bc36fa8c0524abae5d` and only the isolated Neon child
`ep-odd-darkness-bihiu2ot`, database `gramsetu_stock_test_72fa50c13be8`.
The old City tester, old pilot, shared database and public/main endpoints are
rejected. It does not modify Vercel protection or GitHub settings.

## Required owner-controlled QA setup

1. A protected, **generated** Marketplace Preview hostname from that exact
   source and the operational package, where `city-tester-build.json` declares
   `operationalMvp:true`, `enrolment:"managed"` and that full SHA. The packaged
   backend must match the child Auth/Data API endpoints exactly. A currently
   authorized GitHub OIDC Trusted Source runner for this **protected preview**
   is required; do not open it publicly or create share links.
2. The isolated child must already contain authorized managed synthetic
   accounts for six different identities: buyer, unrelated buyer, seller-owner,
   site verifier, independent operations, assigned city counter. Accounts must
   use **example.test** addresses and independent credentials. No user OTP,
   real email, production identity, anonymous write grant or real payment.
3. On that child, create the synthetic seller's admission, approved draft
   site, reviewed draft, materialized ART variant, seller evidence/price and
   independent reviews/publication, and inspected inbound stock **through
   the actual current RPCs**, not by directly inserting a PUBLISHED listing or
   AVAILABLE stock. The trusted synthetic custody/route setup must preposition
   eligible stock at the assigned counter, authorize a pickup route and bind
   the exact reviewed variant handoff. The current hosted client does not
   expose trusted custody writes or DB ledger reads. Do not substitute a
   direct fake stock/listing fixture for those preconditions.
4. The buyer should already have accepted the synthetic buyer terms. For
   default **receipt replay**, use one existing DELIVERED order for exactly
   these identities/variant; the catalogue must retain current stock for
   the authenticated guest-browsing proof. For a **fresh checkout**, require
   explicit authorization of the one synthetic fixture and open pickup slot.
   No previous buyer order for this fixture SKU may exist. The script will
   not recreate or blindly retry a prior order after any ambiguous failure.

Provision synthetic QA identities and secrets through the existing protected
GitHub QA environment or an equivalently scoped, authorized runner. Never send
credentials/OTP in chat, commit them, use shell echo, or collect traces/HTTP
metadata from this run. A stale old-pilot secret fails the endpoint binding.

## Required protected environment bindings

- Existing **`CITY_QA_AUTH_URL`** and **`CITY_QA_DATA_URL`**, updated specifically
  to the exact operational child endpoints:
  `https://ep-odd-darkness-bihiu2ot.neonauth.c-5.ap-southeast-1.aws.neon.tech/gramsetu_stock_test_72fa50c13be8/auth`
  and
  `https://ep-odd-darkness-bihiu2ot.apirest.c-5.ap-southeast-1.aws.neon.tech/gramsetu_stock_test_72fa50c13be8/rest/v1`.
- Existing `CITY_QA_BUYER_EMAIL`, `CITY_QA_BUYER_PASSWORD`,
  `CITY_QA_OTHER_BUYER_EMAIL`, `CITY_QA_OTHER_BUYER_PASSWORD`.
- Additional protected `CITY_QA_SELLER_EMAIL` / `_PASSWORD`,
  `CITY_QA_VERIFIER_EMAIL` / `_PASSWORD`,
  `CITY_QA_OPS_EMAIL` / `_PASSWORD`, `CITY_QA_COUNTER_EMAIL` / `_PASSWORD`.
- `CITY_QA_OPERATIONAL_ORIGIN`: exact generated Preview HTTPS origin, no
  path/query/alias/credentials.
- `CITY_QA_OPERATIONAL_MODE=receipt-replay` and a protected
  `CITY_QA_OPERATIONAL_FIXTURE_JSON` using this **schema** (symbolic strings
  below are placeholders to replace securely with actual fixture IDs):
  ```json
  {
    "version": "gramsetu-city-operational-qa/1",
    "sourceSha": "3dd6c3e74beb1d75baafa6bc36fa8c0524abae5d",
    "origin": "<EXACT_GENERATED_PREVIEW_ORIGIN>",
    "actorIds": {
      "BUYER": "<BUYER_UUID>", "OTHER_BUYER": "<OTHER_UUID>",
      "SELLER": "<SELLER_UUID>", "VERIFIER": "<VERIFIER_UUID>",
      "OPS": "<OPERATIONS_UUID>", "COUNTER": "<COUNTER_UUID>"
    },
    "intakeId": "<INTAKE_UUID>", "draftId": "<DRAFT_UUID>", "revision": 1,
    "locationId": "<SOURCE_DRAFT_SITE_UUID>",
    "listingId": "<LISTING_UUID>", "skuId": "<SKU_UUID>",
    "skuCode": "TEST-CITY-<ACTUAL_SKU_REFERENCE>",
    "handoffId": "<HANDOFF_UUID>", "pickupApprovalId": "<CITY_APPROVAL_UUID>",
    "pickupSlotId": "<CITY_SLOT_UUID>", "inboundReceiptId": "<INSPECTED_INBOUND_UUID>",
    "orderId": "<EXISTING_DELIVERED_ORDER_UUID>",
    "requestId": "<FIXTURE_REQUEST_UUID>", "handoverId": "<FIXTURE_HANDOVER_UUID>",
    "unitPrice": 25, "grandTotal": 30, "quantity": 1,
    "packQuantity": 1, "packUnit": "piece",
    "guestDivisions": ["arts-crafts"],
    "allowNewCheckout": false
  }
  ```
  Amounts and quantities must be actual fixture assertions, not assumed
  values. List every expected guest division; one synthetic ART result does
  **not** prove all three launch collections. Receipt replay creates no order,
  stock, payment or approval writes.
- Optional `CITY_QA_OPERATIONAL_MODE=fresh-checkout`, fixture
  `orderId:null`, `allowNewCheckout:true` and separate
  `CITY_QA_OPERATIONAL_ALLOW_FRESH_CHECKOUT=true` only after specific
  authorization. The fixture request and handover UUIDs are fixed for the
  one permitted order. The existing hosted synthetic tender RPCs from
  0113 must be installed in that same isolated child.

## Run and interpret

From a trusted, authorized OIDC runner with Node/Chromium installed:

```sh
cd gramsetu/marketplace/e2e
node --test city-operational-hosted-preflight.test.cjs
node city-operational-hosted-acceptance.cjs
```

The script validates all bindings before any network call. It obtains the
short-lived existing GitHub job identity, sends that token **only** to the
exact Preview origin, validates metadata/backend configuration, installs an
origin- and RPC-scoped Playwright firewall, and uses the packaged app's
native login and SDK. It tests:

- guest browsing and the exact designated SKU/price/pack/visible divisions;
- six distinct role sessions on the managed child;
- actual admitted seller, independent-review draft and variant mappings,
  published evidence and accepted physical inbound, and visible role panels;
- existing buyer receipt and reload, completed seller/counter work,
  unrelated-buyer denied receipt/seller/counter records, and sign-out;
- only in explicitly authorized fresh mode: one fixed buyer request using
  current canonical quote/pack, seller acceptance, sandbox tender, packing
  and assigned counter handover, exact retry resulting in one order, then
  receipt checks. These write operations use the **deployed browser SDK**
  with a per-operation exact payload allowlist; they are not claims that
  every action was clicked in a human walkthrough.

A successful result is protected **browser + API** evidence for that exact
candidate only. It does not prove physical custody independently, the
provider-side ledger cardinality, real mobile accessibility, real payments,
or naked public URL release. A failed or missing prerequisite stays blocked;
do not label it PASS and do not blindly retry checkout. Inspect child state
with the authorized read-only path and use receipt-replay once delivered.
