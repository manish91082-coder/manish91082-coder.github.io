# Reviewed terminal private denial UX source transition
Historical source/evidence stays at exact cb23e980a573659502d0cf682c0fcf4a2587d3f2.
E04 actual signed synthetic browser test identified native 403 clearing private
records correctly but leaving an indefinite "खाते की स्थिति फिर जाँची जा रही है।"
status. The isolated reviewed patch changes only V8 private 401/403 reason
propagation, safe terminal Hindi text and a manual current-session recheck.
No automatic retry, new permission, host, payment, release or change to the
identity generation invalidation/canonical SQL. Existing protected manifests
remain unapproved for this changed source.

Historical source digest → corrected source digest:
- rich-city-shell.js eeb8757be655af18368bb9d2c5bbfe589219aea862e271c67a8d5d0ec866fb27 → 8734ec94f64807be1443ec2afbca44947b5a63f7dcf91811122a6d574c228412
- rich-shell-binding-v8.mjs 2d97e36d6c105d3670375d327cd28e4c51f32301acd7667a677ca197f05c17ec → 64de7bbdb4add59797fe3c58098b6f5ad7ba5ff9cd79e05673128f5035ae22f3
- village-city-browser-bridge-v8.mjs 4b9d54f6d05a5d0a1a428d75f9528cb971be7e97df8c58b5972d406310586339 → 2265e2eddbbb09f4351634a60c9111f9aea740ab9480fdc58d488288567d80e8

Original baseline pins remain recoverable at cb23 (for integrated checkout the
original isolated package is additionally independently reviewed). Current
replay pins in review-e03-membership, review-home-commissioning,
review-rich-native-catalogue, review-integrated-checkout and review-integrated-delivery are explicitly
updated to the corrected source only. Their manifests are recalculated
because test sources/pins changed, not because historical results changed.
Historical 0231 and 0233 fixture origin manifests remain untouched. Exact E04
source pins preserve both old and corrected sets separately.

Re-run the five affected review packages, E04 native/browser and its original
V8, two-tab, keyboard and focus regressions. Rebuild the deterministic closed
rich archive from the next exact commit. Do not claim same-build hosted,
commercial or provider TEST acceptance from an isolated fixture.

## Exact 9a8b837 typed staff queue correction
Actual signed DELIVERY enrollment browser reached a native limit denial because
the legacy module requested 50 but current typed operational lane permits only
1–30. The correction explicitly marks the existing rich typed mount and asks
for 30 there, validates returned count, and displays an honest maximum-window
notice. Legacy standalone behavior remains 50. No native cap, role, grant,
route, offer, order or payment authorization changes.

9a8b837 current hash → staff-limit corrected hash:
- rich-city-shell.js 8734ec94f64807be1443ec2afbca44947b5a63f7dcf91811122a6d574c228412 → 9b11ac35ba60c5a15b78a312163cc33d057eedae5add6e6cc531b1b432bb153d
- city-commercial-enrollment-review.js 9849a9e25b19d35c1eb4c8117fa1515cedb27c6d5487af0c96132d6266de6560 → 40dad911a3af13c851c518b3d1e62700a6de161c7be28d0686dcd4c40019c972

Current-source guard changes: review-integrated-checkout and delivery SOURCE-PINS,
review-e03-membership SOURCE-PINS, review-rich-native-catalogue hook, and E04
explicit additional SOURCE-PINS-CURRENT (both old sets unmodified). All existing
historical source/evidence digests remain visible in their exact commits and
above. Re-run the affected current-source reviews and delivery E03 native/browser
and original legacy and rich staff regression. This does not approve a host or
waive independent source-bound hosted release requirements.
