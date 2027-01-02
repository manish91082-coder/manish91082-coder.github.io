# Seller catalogue to source stock (controlled TEST)
Base exact fb52d76fb79eba6496941f4769e8f3e21df8e4dc. All 47 original sourceOptions preserved. Seller catalogue previously stopped at publication status without a way to reach independently assigned source receipt/stock. At least one exact producer-confirmed, independently reviewed listing with canonical UUID sku/listing and current author permission is required before showing next work navigation. Recheck the exact draft permission and current session at the end of list rendering; refresh and role switch remove links. Misformed published listing cannot claim verification. Navigation is to the existing independently authorized general queues, NOT a product-specific stock allocation, and does not imply physical receipt, inspection, stock, title or sale approval. Source receipt and stock links individually require existing reviewed gates. No new RPC, auth, role, public activation, source inventory, or build enable.
Apply current-runtime.patch; do not replace whole shell on combined candidate. Nearby lines may conflict with distributor patch; if so apply only unique replacement of `loadReviewedEvidence:actions?.loadReviewedEvidence,enabled:true});` with the exact new expression; do not overwrite unrelated shell changes.
Actual Chromium 1440/390 TEST intercepted route fixture. Full checked-in build remains default-null. This is UI behavior, not native/provider evidence. Reproduction:
```
sha256sum -c SHA256SUMS
GS_BASE_REPO=/workspace/scratch/98cf6ecc9ead/gramsetu-city-mvp-work \
 GRAMSETU_TEST_CHROMIUM_EXECUTABLE=/workspace/scratch/98cf6ecc9ead/gs-playwright-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell \
 node tests/seller-source-next.cjs
```
Fixture tests default close, no nav after draft or malformed listing, valid listing + author, fresh author revocation, exact source receipt opaque confirmation once + server readback, foreign projection denial and direct foreign/extra path deny. Stock link gate only; test does not activate stock read, or claim inspection complete.
