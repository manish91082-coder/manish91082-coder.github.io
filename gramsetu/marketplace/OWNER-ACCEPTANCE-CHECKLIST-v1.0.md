# GramSetu Frontend Owner-Acceptance Checklist v1.0

**Purpose:** Close the owner-controlled portion of FE-G13 and FE-G14 after automated release checks are green.  
**Application:** https://manish91082-coder.github.io/gramsetu/marketplace/  
**Current release under test:** main SHA `2d5dbd50797a4137d782c0c2cc7df3db0086e83f`  
**Boundary:** This is a frontend preview. Do not enter personal, bank, Aadhaar, KYC or real customer data. Do not interpret demo states as real approvals, orders, payments, stock or delivery.

## 1. Test record

Record the device and outcome before starting:

| Field | Record |
|---|---|
| Tester / reviewer | |
| Date and local time | |
| Device make / model | |
| Operating system and version | |
| Browser and version | |
| Display size / zoom | |
| Screen reader (if used) | |
| Network condition | |
| Release SHA shown in this checklist | `2d5dbd50797a4137d782c0c2cc7df3db0086e83f` |
| Overall outcome | NOT STARTED / PASS / PASS WITH ACCEPTED ISSUES / FAIL |

Use only fictional, non-sensitive sample content during the walkthrough.

## 2. Android physical-device acceptance

Run on an actual Android phone, not only desktop DevTools emulation.

- [ ] Open the published URL and hard-refresh once. The header, search, navigation, first image stage and product examples load without overlapping or clipped text.
- [ ] Switch between all three discovery divisions. Product cards fit the screen; image labels, catalogue reference IDs and pending states remain readable.
- [ ] Search for a known catalogue reference, apply a division/district filter, open the product detail and return without losing the user's search context.
- [ ] Open the district directory and detail. District/block/sub-district selectors remain usable and do not claim delivery serviceability.
- [ ] Open all six workspaces and navigate representative tabs, including Customer cart/orders, Producer products/profile, Seller products/inventory, Partner tasks/deliveries, Franchise territories and Operations catalogue/audit.
- [ ] On the Customer cart, add multiple references, change quantities, select locality, review the cart and confirm the page still states NOT SUBMITTED. No price, stock reservation, checkout or order promise appears.
- [ ] Complete the demo Producer → Seller → Partner/Franchise → Operations journey. Confirm the same demo journey ID is visible across its defined screens and each step displays its preview-only boundary.
- [ ] Save local Producer and Seller profile drafts. Confirm each remains NOT PUBLISHED and does not appear in public directories or public detail routes.
- [ ] Use each role's reset and the separate Operations reset. Confirm only the corresponding synthetic fixture resets and the shared journey/cart survive.
- [ ] Rotate the phone and test portrait/landscape where supported. No essential action becomes unreachable.

## 3. Android accessibility

- [ ] Turn on TalkBack. Navigate the header, search, division links, product cards, cart controls, registration controls and workspace tabs.
- [ ] Every meaningful link, button, field and status has an understandable spoken name and context.
- [ ] Focus order follows the visual/task order. No focus trap; no focus disappears behind sticky or bottom navigation.
- [ ] Disabled actions are announced as disabled and expose a useful dependency reason.
- [ ] Text magnification / larger system font does not hide critical values or actions.
- [ ] Colour is not the only way a status is communicated; pending, unverified, demo and not-published states remain understandable.

## 4. iPhone / Safari acceptance

Run on an actual iPhone with current Safari and iOS; a Chromium mobile emulator is not a substitute.

- [ ] Repeat homepage, discovery, search, product detail and all three division routes.
- [ ] Repeat the multi-item cart and non-submitted order review.
- [ ] Repeat the Producer/Seller draft privacy and public profile not-published checks.
- [ ] Repeat workspace navigation, reset/replay, and the shared cross-role journey.
- [ ] Verify no horizontal overflow, clipped bottom actions, keyboard overlap, broken image decode or sticky-navigation collision.
- [ ] Enable VoiceOver and verify accessible names, focus sequence, headings/landmarks and disabled-action explanations.
- [ ] Check system text-size increase, reduced motion and contrast/visibility in bright conditions.

## 5. Real network and recovery acceptance

- [ ] On a slow connection, confirm the shell and Help/navigation remain available while reference data loads.
- [ ] Go offline after a successful load. Confirm cached static assets and previously loaded safe reference data remain usable with a visible offline/stale-data explanation.
- [ ] Reconnect and recover. Confirm the catalogue retry path works and current reference data can load without clearing the user's active non-sensitive draft.
- [ ] Simulate a failed first catalogue load. Retry must be visible, understandable and successful after recovery.
- [ ] Confirm optional image-manifest failures do not break core workspace navigation.
- [ ] Confirm an unavailable public profile remains an honest not-published state, not an empty success or fabricated profile.

## 6. Hindi, visual hierarchy and touch

- [ ] Hindi / Devanagari copy renders without clipping, missing glyphs or accidental truncation.
- [ ] English technical terms remain understandable in the Hindi-first layout.
- [ ] Primary and secondary text are legible at normal viewing distance; dense tables can be scrolled or reflowed without hiding identifiers.
- [ ] Buttons, select fields and inputs are comfortable to touch; no adjacent actions are too close or accidentally triggered.
- [ ] Keyboard focus is visible where a physical/attached keyboard is used.
- [ ] Reduced-motion preference is respected.

## 7. Trust and transaction-boundary acceptance

- [ ] Catalogue references are not misread as verified producers, active sellers or orderable stock.
- [ ] Exact-SKU previews, category-reference images, generated illustrations and pending images are distinguishable.
- [ ] No image is represented as rights-cleared or seller-photo-verified without evidence.
- [ ] Local profile drafts are not public. Public Producer/Seller detail pages remain NOT_FOUND_OR_NOT_PUBLISHED until future consent, verification and publication gates pass.
- [ ] No demo step suggests that an identity, origin, seller, product, territory or finance review is a real approval.
- [ ] No real price, inventory, payment, order, dispatch, settlement, email, SMS or WhatsApp transaction is enabled.

## 8. Findings and sign-off

| ID | Route / screen | Device | Expected result | Actual result | Severity | Evidence / note | Resolution / accepted by |
|---|---|---|---|---|---|---|---|
| F-01 | | | | | | | |
| F-02 | | | | | | | |
| F-03 | | | | | | | |

| Acceptance item | Outcome |
|---|---|
| Android physical device | NOT STARTED / PASS / FAIL |
| TalkBack | NOT STARTED / PASS / FAIL |
| iPhone / Safari physical device | NOT STARTED / PASS / FAIL |
| VoiceOver | NOT STARTED / PASS / FAIL |
| Slow / offline / recovery | NOT STARTED / PASS / FAIL |
| Hindi / Devanagari readability | NOT STARTED / PASS / FAIL |
| Trust / preview-only boundaries | NOT STARTED / PASS / FAIL |
| Owner acceptance decision | NOT ACCEPTED / ACCEPTED WITH LISTED ISSUES / ACCEPTED |

**Important:** Automated Chromium, WebKit and Axe test success is evidence of implemented browser behaviour, not proof of physical-device or assistive-technology acceptance. FE-G13 must not be marked accepted until this checklist is completed and its findings are resolved or explicitly accepted by the owner. Keep `production_ready=false` until all separate backend, privacy, security, legal, image-rights and commercial gates are later met.
