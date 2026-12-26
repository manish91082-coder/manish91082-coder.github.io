# Current fb52 E05 narrow aftercare UI compatibility candidate

Exact source fb52d76fb79eba6496941f4769e8f3e21df8e4dc,
tree 9e9f7fd7e92e5d5eb184d8c48046ab41b1c55c8a; immutable closed
base archive SHA256 43995a3d6c1c7760ec579cf771bd8c03fc3cbf6603a05d820652ee629d6c0523,
raw archive manifest 6d56db85a698076a98c8e1b254f95930d4aa592c009aaee3df3e3230bedc8a5f.
Existing exact shell SHA256 06abdce0be50d28382e2f18255df09f32318d9006a06751d88d2265883512c1c;
patched shell e19eaab4cb8c9938570cb3579db7b4844f8140d9473d63f5378c9287df9c0408.
New narrow module SHA256 dee9ab3a72135467b959253944326d73fd59e32c1737f3695b4f67b8e9699159.
Existing hardened V4 batch module remains byte-identical
4e55c0e68b64fa33467e7692eff06eb7d08d18757bffde47a681c905fa96c697,
existing default-null build file byte-identical
e136882c4c4f09ab093349b0c11c41701d55dc82b82cd98cb752fa69b4900cdb.
Apply source-overlay to a separate exact source export and only the small
rich-city-shell.patch; do *not* replace current shell or old V4 module. New
static import needs one explicit new module entry in independently reviewed
next closed packaging allowlist; no new build flag, no existing flag
activation. Actual candidate concatenation shell/new aftercare/unchanged
V4/unchanged build SHA256
1430fc64a66a0ad560426c939d07be4c3bc0a753d84a2de1399b20c09175ef67,
controlled route manifest SHA256
6c3b398736b775ab686ac568e6068c76d2ee98004a1f131e302af81dff13269f.

Run node browser.mjs from
scripts/gramsetu-commercial-payment/actor-runtime-review/review-batch-aftercare-current-fb52
in that owned source export with existing pinned E2E dependencies,
GS_CLOSED_ROOT pointing to exact immutable fb52 archive extracted marketplace
root, GRAMSETU_TEST_CHROMIUM_EXECUTABLE reviewed headless shell, TMPDIR owned
scratch. Test verifies pinned original archive manifest and every listed
asset; old V4 and build byte-identical; only two proposed assets overlay.
Final actual Chromium rich shell controlled test EXIT0, 34 cases (12 valid
actions/read scenarios; 390/1440 default-null; coactive competing flags
denied; signed wrong actor/role/stale expiry; foreign order/sibling scope;
wrong ₹60 original / ₹30 refund amount; wrong receipt/refund identity or
method, duplicate journal count; missing quality HOLD, refund pending;
wrong ticket/stale revision; lost/conflicting ACK no retry; wrong fixed
synthetic text denied). No raw evidence, credentials, photos or test logs
shipped. Current test is local controlled intercepted browser contract,
not actual native current joined flow or a real server.

Independent V2 aftercare capability version (not reusing old V4 capability
shape), same existing default-null RICH_CITY_BATCH_TEST_UI_BUILD approval
key, exact source/manifest hash (self-verified), HTTPS .invalid origin,
actor/current-session checks, exact signed path/role/order A and declined
B, distinct sibling scope/slot and return UUID, receipt identity, refund
identity if applicable, exact ticket/request/assignee and short expiry.
Separate dedicated /api/gramsetu/local-test/batch-aftercare/ path family;
only AUTHORIZE, READ and current exact whitelisted operation, exact bounded
JSON and response binding. No generic worker or quality release route.
Current fixed synthetic ₹30 original and rejected sibling, ₹5 pickup fee,
zero sibling payment; eligible exact ₹25 refund and ₹5 retained only;
finance quote explicitly verifies ₹25 and zero refunded pickup fee before
approval; owner support resolve/close/read requires one verified original-
method TEST journal and same receipt/refund identity plus HOLD/quarantine.
Exact current buyer, seller, counter, Finance, Ops assignment and assigned
support path only. Explicit per-mount confirmation required; unknown or
conflicting action acknowledgement removes action rather than retry.
A new session still requires independent server admission and durable
idempotence; current browser cannot by itself prove those server guarantees.

This UI is deliberately restricted to the previously reviewed fixed TEST
case (including fixed synthetic wrong-item complaint text) and does not
offer general commercial return or refund. Actual current admission must
independently derive canonical record and binding projection rather than
echo request/browser fields. The new exact V2 host and current source/native
profile transport are **not commissioned**; no enabled current deployment,
real credentials, actual payment provider, real inspection or actual
commercial activity. The current baseline does not include the separately
proposed 0020 quality migration. Quality actions remain unmounted; no
actual quality data or approval is fabricated. Valid browser responses are
explicit controlled synthetic fixtures. The immutable historical V6
9e09 source native/browser proof is separate (portfolio manifest
c5bea43c7ae1810db254fc250c5c968ebffad139107c600f402072b5255bbd62);
independently replayed historical 25 stages and complete rollback by root,
separate retained evidence SHA256 ec3e059a3918d5fa2f31a9f4f82e5bcc2f00a6c5c613b6d5d17995b8ddf76aec.
Historical quality 0020 was independently pinned proposed source applied
only to disposable fixture; no current real-host migration or proof relabel.
Current review leaves production deployment, actual hosted canonical
same-source reissue, genuine provider TEST and genuine identity/commercial
records gated.
