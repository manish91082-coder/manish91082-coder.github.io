# GramSetu Frontend Owner-Acceptance Checklist v1.0

This walkthrough covers the owner-controlled portion of FE-G13 and FE-G14 after automated release checks are green.

## Minimum operator run for the current release

Use the SHA-matched protected Preview and isolated synthetic accounts supplied by QA. Record the commit, deployment, device/OS/browser, assistive technology and first blocked step. A disabled or missing route is a failed or blocked check for that step. Keep the detailed cases below for reproducing failures.

| Who | Do and record |
| --- | --- |
| Android operator with TalkBack, iPhone operator with VoiceOver | On each physical device, find a product, review quantity, total and pickup, and reach confirmation by following the spoken controls. Repeat with larger system text and one offline/reconnect cycle. Record clipped actions, focus loss and any need for a workaround. |
| First-time Hindi user and local facilitator | Observe a buyer trying the same task without reading, coaching or mandatory microphone use. Ask the buyer to explain the full price, pickup and any critical safety warning in their own words. Use a separate assisted attempt at the counter and check the local pronunciation of the status and warning. |
| City counter and Gaon Saathi lead | Rehearse one approved synthetic example per direction from order reference to handover, partial return and receipt. For Gaon Saathi, include one rent or repair quote and a changed-cost confirmation. Check the staff handoff, absent partner fallback and who owns the invoice, refund and exception. Record actual capacity and any unavailable step. |
| Tech and Operations approvers | Separately sign the exact candidate and eligible pilot scope after desk checks and field evidence are complete. Use independent written approval for public release. |

Record only synthetic order references and redacted evidence. The city and village run remain open wherever a production-like step has no approved staging endpoint.

### Short script for the two protected journeys

Use separate synthetic buyer and staff accounts supplied through approved QA access. Verify the exact protected candidate, SHA and backend bindings in the release packet before starting. The historical City candidate `b45067c` (`dpl_4tTw3Jy45dpgfRJ831xkaT2az4Nu`) and Gaon Saathi candidate `e80ab90` (`dpl_DHgVD9Huhwy3GXRwuK5XGvtcRghc`) are unavailable. On 22 December the provider lookup returned 404 for both and their direct routes returned HTTP 410. Preserve their earlier test evidence. Use an approved healthy protected candidate for the device and field rehearsal. The historic temporary tester link for `5852c2a` is retired.

1. **Physical Android and iPhone.** On each device, turn on TalkBack or VoiceOver and increase the system text size. From the City home, find a test product, choose the pack, check the price and pickup window, and open the confirmation screen. Disconnect and reconnect once. Record the announcement at confirmation and where focus lands after reconnect. Capture the first control the tester cannot reach, read or hear.
2. **First-time Hindi buyer.** Give the buyer a task and let them choose a route. Ask them to describe the item, total and pickup time in their own words. For Gaon Saathi, show the two written repair quotes and ask which amount they approved. Record where a hint or an explanation was needed. Count the independent and assisted attempts separately.
3. **City counter and Gaon Saathi lead.** Open only the assigned synthetic receipt for each journey. Confirm the centre, quantity and status, reload, and check the same details again. Name who handles a missing receipt or centre closure. Run partial return only when QA provides a new approved test order on a return-enabled candidate. On the reference build, record the hosted return step as pending.

Record one row per journey and run in the private acceptance log.

| Journey and run | SHA and deployment | Device, OS, browser and assistive technology | First failed or assisted step | Result and redacted evidence reference |
| --- | --- | --- | --- | --- |
| City on physical Android / iPhone or at counter |  |  |  | PASS / FAIL / BLOCKED |
| Gaon Saathi Hindi task or at centre |  |  |  | PASS / FAIL / BLOCKED |

### City synthetic receipt access

An authorized repository administrator binds the existing approved synthetic buyer accounts and isolated City Auth and Data endpoints to the protected GitHub environment `gramsetu-city-preview-qa`, scoped to `gramsetu-parallel-delivery-20261217`. Use the secret names defined in the [receipt replay job](../../.github/workflows/gramsetu-marketplace-browser-e2e.yml) and enter values only through the approved environment-secret controls.

On that branch, the QA operator runs Browser QA with `city_receipt_replay=true`. Record the exact Vercel deployment, source SHA, owner receipt reload, separate synthetic buyer denial and signed-out results. Keep Preview protection active. This run only reopens an existing synthetic receipt. Record a separate native hosted checkout and sandbox ledger run for ordering, payment, inventory and handover before requesting approval to open the exact pilot URL.

### Native City checkout readiness

Use separate issued synthetic buyer, seller, assigned counter and unrelated buyer identities in the isolated backend. Before creating a test order, match the exact protected deployment and backend, and read the current eligible SKU, stock, pickup capacity, terms and permissions. Keep existing order IDs excluded. The normal Hindi app must provide the quote, completion actions and fresh-login receipt.

Record the new order and capture in redacted evidence, then reconcile stock and pickup capacity, the sandbox journal and the assigned handover against the order. An uncertain write needs a scoped read-back before any further action. Keep a previous protected deployment, the read-only receipt replay and a new native checkout as separate evidence.

### First release packet

Keep the packet and trusted reviewer roster in the approved private release records. Independently verify the full commit SHA and protected Vercel deployment ID before checking the packet. Use stable person identifiers in the roster, mapped to the person's approved name and `TECH` or `OPERATIONS` role. Use one identifier per person across roles and environments.

| Packet section | Required fields |
| --- | --- |
| `candidate` | `version`, `commit`, `deployment`, and `scope`. For the City MVP rehearsal include `milestone: CITY_MVP` and only City rows. Each scope row contains `journey` (`CITY_FRANCHISE` or `GAON_SAATHI`), `pin`, `locality`, `service`, `payment_method` and integer `daily_limit`. |
| `evidence` | One `HOSTED_E2E` and one `FIELD_REHEARSAL` per required journey. The City MVP rehearsal requires two City rows. The integrated release requires four rows across both journeys. Each includes `result` (`PASS`), `completed_at` with timezone, the original report `reference`, and `candidate_fingerprint`. |
| `approvals` | Two written confirmations after the evidence dates. Each includes `role`, `reviewer_id`, `name`, `decision` (`APPROVED`), `approved_at` with timezone, the original `written_reference`, `candidate_fingerprint` and `evidence_fingerprint`. |

Run the local checker from the repository root with the privately stored JSON files. The roster has the form `{"person-id":{"role":"TECH","name":"Approved reviewer name"}}` and includes the operations reviewer under their own ID.

```bash
python scripts/check_gramsetu_release_packet.py "$release_packet_path" "$approved_reviewer_roster_path" \
  --expected-commit "$verified_commit_sha" --expected-deployment "$verified_preview_deployment"
```

The default invocation checks the integrated two-journey packet. For the first Village-to-City milestone, pass `--milestone CITY_MVP` explicitly to rehearse the City packet offline. Set the candidate milestone before collecting or approving evidence. A City packet cannot satisfy the integrated checker. City rehearsal still requires exact hosted and field reports and two independent written approvals. Business, merchant, commercial rights and separate owner approvals remain required before activation.

For City, also run `scripts/check_gramsetu_city_commercial_readiness.py` against the original evidence files and exact protected origin. Copy the same complete scope rows to both packets, including locality and category. Include the readiness checker's `candidate_fingerprint` and `evidence_fingerprint` as `readiness_candidate_fingerprint` and `readiness_evidence_fingerprint` in the City rehearsal candidate before collecting approvals. Pass `--readiness-packet "$city_readiness_packet_path"` with `--milestone CITY_MVP` to match the packets, their hosted and field report references and the actual provider sandbox evidence when online payment is in scope. Recheck that evidence files and their original provider and field records match. The packet cross-check has no deployment action.

The checker outputs the fingerprints used for matching. Capture the candidate fingerprint before collecting evidence, then give both reviewers the finished evidence fingerprint before they approve. Recheck original reports, written records and reviewer identity through the approved private process. The check confirms document consistency. First live release still requires the separate owner decision and other applicable approvals.

### Recovery of a previously approved service

Record the affected PIN and journey, the incident reference, and the approved capacity at the moment of pause. Confirm whether a legal hold applies. Reconcile the affected ledger, open orders and refunds, verify the cause has been fixed, and retest the exact recovery build. The responsible operator records the original evidence references and written approval before reopening. Reopen only the original approved scope and cap. Keep a safe unaffected service available. The disposable QA rehearsal uses `pause_pilot_pickup_scope` and `restore_pilot_pickup_scope` with synthetic incidents.

Use the protected Marketplace Preview tied to the current candidate in [Project Master Status](../PROJECT-MASTER-STATUS.json). The coordinator verifies the deployment mapping and provides the link. Record the exact Preview hostname, deployment ID and commit SHA before beginning.

Use only fictional, non-sensitive information in the frontend preview. Real approvals, orders, payments, stock and delivery remain outside this walkthrough.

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
| Exact Preview hostname and deployment ID | |
| Verified candidate commit SHA | |
| Overall outcome | NOT STARTED / PASS / PASS WITH ACCEPTED ISSUES / FAIL |

Use only fictional, non-sensitive sample content during the walkthrough.

## 2. Android physical-device acceptance

Run on an actual Android phone, not only desktop DevTools emulation.

- [ ] Open the protected Preview and refresh once while online. The header, search, navigation, first image stage and product examples load without overlapping or clipped text.
- [ ] Switch between all three discovery divisions. Product cards fit the screen; image labels, catalogue reference IDs and pending states remain readable.
- [ ] Search for a known catalogue reference, apply a division/district filter, open the product detail and return without losing the user's search context.
- [ ] Open the district directory and detail. District/block/sub-district selectors remain usable and do not claim delivery serviceability.
- [ ] Open all six workspaces and navigate representative tabs, including Customer cart/orders, Producer products/profile, Seller products/inventory, Partner tasks/deliveries, Franchise territories and Operations catalogue/audit.
- [ ] On the Customer cart, add multiple references, change quantities, select locality, review the cart and confirm the page still states NOT SUBMITTED. No price, stock reservation, checkout or order promise appears.
- [ ] Complete the demo Producer → Seller → Partner/Franchise → Operations journey. Confirm the same demo journey ID is visible across its defined screens and each step displays its preview-only boundary.
- [ ] Save local Producer and Seller profile drafts. Confirm each remains NOT PUBLISHED and does not appear in public directories or public detail routes.
- [ ] Use each role's reset and the separate Operations reset. Confirm only the corresponding synthetic fixture resets and the shared journey/cart survive.
- [ ] Review a fictional Gaon Saathi supplies draft for three school notebooks. Change it to a cycle-repair quote and check both Hindi summaries and the unsent notice.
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
- [ ] Repeat the Gaon Saathi supplies and quote review. Enable VoiceOver and verify accessible names, focus sequence, headings/landmarks and disabled-action explanations.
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
- [ ] Exact-SKU staging previews, the held AI concept and pending images have clear states. A pending product must not display a different SKU or a category image.
- [ ] No image is represented as rights-cleared or seller-photo-verified without evidence.
- [ ] For each image used on a sellable City listing, match the reviewed original and asset digest to the actual seller, SKU and pack revision. Attach the rights holder's commercial permission, including channel, territory, term, and any attribution or alteration conditions. Keep this evidence separate from the product description sources and the staging image review.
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
