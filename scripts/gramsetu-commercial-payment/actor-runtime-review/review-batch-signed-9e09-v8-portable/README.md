# E05 V8: Q98/Q101 no-drift audit and conservative full wrong-item refund scenario

Separate local proposed scenario, not a retroactive change to V1–V7, not
an owner-approved new original-fee rule, and not a currently mounted host.
Exact historical source 9e09d43b3932da65853ca69e2947e06b1b4fbe9f,
tree 4623c36bde6b8505551fa41a7495367a9735edfb, base ZIP
aec49d5a82cf121977018ef67bcb91f29ee28e0b8da317354bb2093a3771f828,
raw archive manifest cef157f80f0fb90c17d291142ac78167b257fef655ec06b81267032c93241a13.
Apply to separate owned source export after immutable V1–V7 manifests:
defb9195ef8400524c93245611a331e7c9cbf56bdba24426ec3bdec9133bf9df,
17f66242de32055766845f253104c2f2586dd4f2ca321247d5b031fe668ef07b,
e2772c65ded1a3888ef83832427af73e7682820aaa90fb46844e4f9d83a0cd24,
b5b45dd84262be7736cc82e6b9b6c7377ace76a83fdd12ad82ccca9e4e325c63,
6f2552cc25c5691e5d9f8833e76591263d6803a4b67dcaa1ac3176cc037d8623,
c5bea43c7ae1810db254fc250c5c968ebffad139107c600f402072b5255bbd62,
67ead8f2898963bdb37689aa3e26b345330590a160b37f6e933bdefab3faf46c.
Four source/test files only. No current UI reissue, canonical migration
change, closed flag activation or production provider. Proposed four asset
concatenation SHA256 796015dd75f13d6f8eaae479c34f4d8ed1b332f5894be833a3d76d986d5bdd8d,
controlled route manifest
4b300eb25f7a71f17d41e371224a65e23a2d1af99e8e0abf4a55de92394f26ba.
Run existing review-0251/verify-signed.mjs in actor-runtime-review with
pinned native/browser deps, Python3, GS_CLOSED_ROOT base ZIP extracted
marketplace, reviewed GRAMSETU_TEST_CHROMIUM_EXECUTABLE and owned TMPDIR.

## Approved decision and precise gaps
Exact source:
- REQUIREMENTS-EVIDENCE.md SHA256 62b4b81ba9a04f81f1fa3466ff2ccdf26074fdd668f261279926fd8341b53166,
  lines 156 Q98 and 159 Q101: eligible center and available home pickup
  free for buyer, eligible change-of-mind cost GramSetu, confirmed
  wrong/damaged supplier responsibility cost accounted separately, false
  claims/transit damage/uncertain responsibility not assumed supplier
  fault; buyer refund independent of partner financial disputes.
- DECISION-117.csv SHA256 3e2d78ddae832ec9e4f3f32e0ff2ab8c655b809cadac1ad26f0d13095d40918a:
  rows 98,101,102 show party-level cost settlement unverified.
- 0152_city_commercial_pickup_returns.sql SHA256
  d96b1124236eefa8d4dcaf3a19da239f847f9eb834131df1a8014c4a805a479d,
  lines 12–13: reverse collection fee fixed zero, original pickup fee
  refund rule NONE / ON_FULL_ORDER_RETURN / REVIEW_REQUIRED.
- 0153_city_commercial_refund_authorization.sql SHA256
  dabb90b30ded4b72560688d2db9ea1935db2727517985fa131daf9ccdd241021,
  lines 98–114: historical original fee policy controls refund once on
  full return; no reverse cost deduction.
- 0020_return_inspection_disposition.sql SHA256
  cc62df83817a798fd78a7f01eab84764e318328de7c69b72958c09620a6bc4f9:
  independent FAIL/HOLD is condition/disposition, not supplier-fault
  attribution or a supplier reverse-expense payment.
- 0180_city_commercial_home_return_refund.sql SHA256
  c6137b7d5f24d965a2ac44873ccf059f23b3563d07ea9eacb4ebdfa01247f8d9:
  line 8 return collection fee fixed zero, original delivery fee refund
  rule NONE/FULL/REVIEW_REQUIRED; header explicitly test-only return to
  approved center after home delivery, NOT actual doorstep collection.

V5–V7 ₹25 refund and ₹5 retained tested a synthetic historical
original checkout fee policy NONE, not an extra buyer reverse fee.
Approved source does not explicitly authorize retaining original ₹5 for
WRONG_ITEM; thus partial test MUST NOT be final no-drift commercial
acceptance. Preserve only historical compatibility evidence. Conservative
alternative pre-purchase historical ON_FULL_ORDER_RETURN policy is
supported by existing native canonical source; no claim owner newly
approved a universal refund policy for all categories/reasons.

Q101 exact source gap: 0152/0180 contain zero customer return fee and
original fee refund rule, but no separate actual reverse transport/
center handling expense and independently confirmed responsible-party
allocation. No canonical durable supplier cost/credit or GramSetu
change-of-mind expense entry for this return. Do not infer supplier fault
from WRONG_ITEM/FAIL/HOLD alone or fabricate a reverse cost amount,
supplier charge, transfer or supplier-paid status. Required separately
reviewed append-only reverse-cost evidence/adjudication: exact return and
order, actual eligible return channel and incurred cost/currency/source,
independent evidence review and responsible legal organization, unresolved
fault/dispute hold, GramSetu payer for eligible change-of-mind, supplier
only when independently confirmed responsible, buyer cost zero, no
deduction/delay of buyer refund, independent Finance/Ops cost settlement
and no double charge. Buyer refund separate; actual cost allocation open.
Home doorstep availability/consent/current verified partner capacity,
two-sided collection/handoff and zero buyer fee remain independently
unproven; center receipt after home delivery is not home pickup.

## Verified V8
Entire local actual 25 rich browser/native stages + accounting EXIT0.
Original batch policy independently scoped and inserted before purchase:
proposed explicit ON_FULL_ORDER_RETURN, exact historical terms and zero
return collection fee. Original A capture INR3000 minor and outbound
pickup fee INR500. Wrong-item owner request extra reverse fee, extra
quantity, foreign scope and unchecked denied. Actual independent seller
review, counter count=1 WRONG_ITEM quarantine, FAIL/HOLD and canonical
restock eligibility denied. Native fee facts verified actual row:
0 return fee, ON_FULL_ORDER_RETURN, recorded before checkout, 3000 total,
500 original outbound pickup, WRONG_ITEM requested and received.
Finance actual quote 3000 including 500 original pickup refund, incorrect
2500 retention and 3500 over-refund denied. Actual original-method local
TEST worker claim/bind/evidence/finalize full 3000; independent Finance,
exact replay and conflicting request/duplicate observation/worker replay
guards retained. Payment REFUNDED, one capture and one same-capture
refund journal both 3000, refund intent pickup fee 500, no additional
buyer payment/order, zero gross clearing remainder. Original immutable
non-fiscal 0195 ₹30 receipt unchanged. Fresh return status shows full
₹30 including original ₹5 and new return fee ₹0; independent support
remedy and owner case closure matches actual full refund and HOLD.
Existing actual signed 0229 beneficiary hold, no contract/provider
fee/bank packet or settlement/payout. B rejected has no payment/refund/
return/complaint and exact availability restored. Full rollback.
No actual PSP, real supplier cost or responsibility approval, physical
goods, doorstep collection, genuine host, production or launch claim.
Q98 center zero buyer fee and conservative full original wrong-item
refund pass in this proposed local alternative only; Q101 remains open.
