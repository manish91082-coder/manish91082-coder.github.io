# Hindi PIN input for exact current rich enrollment
Reviewed immutable local source efe6b51a88e873f22850d8c5ea19c09c611291ae.
Original enrollment module SHA256 9fab3b8cbaba21fe71ffe08b6a2eaa407c9f746a5f59477c58e1ed7ca11eb34d.
Corrected module SHA256 dd1c54d4b8f5567f251e679d84d3ed66a395f505bd874d6b04319f136690f104.
Guest and checkout forms already accept Devanagari PIN digits; the actual business enrollment forms used a strict ASCII pattern but did not normalize them. Existing rich shell mounts these forms for Producer, Seller, Franchise, Distributor and Delivery only on admitted role routes. The minimal patch maps only Devanagari decimal digits to ASCII on input/change, preserves caret, never strips other characters or zero, retains all native HTML pattern and payload checks. No change to actor/session, role policy, consent, approval, activation, transport, DB, or default-closed flags. No guessed location, PIN substitution, automatic submission or persistence.

## Actual Chromium result
Controlled exact current rich shell and static assets; original source reproduced Hindi PIN rejection on Seller at viewport 390 and 1440. Corrected module overlay passed all five actual mounted role routes at both widths. One exact controlled write per role with PIN ASCII 456001, exact actor on each private route, exact policy/terms/privacy/consent; verified own readback and no role activation. Each leading zero, whitespace, letter, short PIN and unconfirmed consent rejected; mixed Devanagari/ASCII digits accepted without changing PIN value. Signed-out and default-disabled forms absent. No page errors, no horizontal overflow. Earlier first test run passed all five mobile roles but a signed-out text locator timed out (shell uses existing closed heading, not a sign-in prompt); only test locator corrected before terminal complete rerun EXIT0. No real account, database, route or commercial activation; controlled transport replies, not native/host proof.

Run in owned local copy from exact immutable source; requires pinned Playwright/Chromium available:
```
GS_MARKETPLACE_ROOT=/path/to/efe6b51/gramsetu/marketplace \
GS_PLAYWRIGHT=/path/to/pinned/node_modules/playwright \
GRAMSETU_TEST_CHROMIUM_EXECUTABLE=/path/to/pinned/chromium-headless-shell \
node rich-enrollment-pin.cjs
```
The test deliberately serves exact original module first and only the corrected file as overlay next. It verifies original SHA, exact route manifest/controlled groups, and no real external requests. Do not relabel as a later exact trigger or deployed proof. Existing signed native evidence remains separate and immutable.
