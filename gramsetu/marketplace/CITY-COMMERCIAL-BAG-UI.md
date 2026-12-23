# Default-off commercial multi-item bag (0173)

Only trusted deployment composition calls
`configureCityCommercialBag({enabled,mode,getSession,callRpc,loadApprovedOfferTerms})`.
Existing public synthetic storefront is unchanged unless the parent explicitly
mounts this separately reviewed module. The adapter must permit the 0173
authenticated batch submit and own receipt reads, current slot/quote and own
order-list reads; no merchant credential, payment initialization or provider
callback is exposed by this component.

- Serve existing verified offer object from server's 0148/0155 catalogue to
  `await addCityCommercialOfferToBag(offer,quantity=1)`; returns current quantity
  count on success, false on unavailable account/invalid quantity/unknown prior
  purchase. Do not call single-item checkout from add-to-bag handler.
- `mountCityCommercialBag('/workspace/customer/cart',target)` takes over only
  cart view, returns a separate disposer. `cityCommercialBagCount()` and
  `gramsetu:commercial-bag-changed` event allow existing header count.
- In-memory current-account bag survives route component unmount; signout or
  changed account discards bag, pending request, receipt and proof. Full reload
  clears memory; recover prior orders via owner order-list, never assume a
  lost request failed. No localStorage/sessionStorage/serialized raw code.
- Each item selects verified slot and pack count, exact quote rechecked,
  approved UTF-8 terms content hash matched. All quote details and explicit
  legal seller model shown, all fees included, separate per-order amounts.
  Distinct stock scope, merchant obligations and proof hash per item; no silent
  quantity changes or one combined payment. Exact 0173 confirmation must
  succeed as one transaction, or nothing is created.
- On ambiguous submission retain exact in-memory batch/entry request IDs,
  quotes and proof hashes; owner-only batch read first, then if absent
  explicitly retry same request. Never automatically retry or invent a receipt.
- Successful receipt is exact server response with each canonical order ID,
  reviewed seller/slot, totals and per-order separate obligation. Link existing
  owner order list/payment flow. `readCityCommercialBagPickupProof(orderId)`
  returns raw in-memory proof only after fresh same-account current server
  order-list verifies exact order PACKED+CAPTURED. Existing buyer order UI
  should display that proof only on explicit owner request. Secure managed
  reauthentication/rotation handles lost-memory proof separately.

Tests: eight desktop/mobile browser mock regressions of default-off, auth
switch, route persistence, exact quote/terms, consent, unknown replay, invalid
receipt and packed-owner proof. Actual isolated desktop browser-linked 0173
disposable SQL run confirmed two distinct seller/merchant orders and no
payment. Actual bridge uses a test-only local managed actor adapter, not real
hosted identity or real-money proof. Full native/browser CI and physical device
validation remain separate from this local evidence.
