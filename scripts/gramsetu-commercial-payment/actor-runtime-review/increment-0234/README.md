# 0234 exact signed TEST profile coverage fence
Exact SQL749e3720a216626b7836c3e27b3a3b1f511ab539c41eca75e77538abae081c68. Preserves frozen 0232 and changes only its canonical own-activation body, with existing VOLATILE and ACL/other metadata unchanged. Privately reads signed profile, exact offer ID + merchant/account + slot tied to approved pickup location, verifies current scope/activation and rechecks profile digest before return. Valid but unrelated same-org approved offer has no fallback. No new route/grant, stock/slot reservation, exclusivity, home activation or real record. If sales are disabled, route is hidden; if current sale/stock gate fails while route remains approved, show review-required rather than availability promise. Native fresh synthetic fixture covers independently valid second area, stale/foreign role, revoked pinned scope/profile, no fallback, exact stock and checkout rollback. Real hosted session and concurrency still separate.

Required UI copy (presentation requirement, no UI source change in this overlay):
- Heading: **इस टेस्ट प्रोफ़ाइल का मंज़ूर पिकअप क्षेत्र**
- Reviewed route: **समीक्षा किया हुआ पिकअप मार्ग (केवल इस टेस्ट प्रोफ़ाइल के लिए)**
- Current offer gate passed: **मौजूदा ऑफ़र की जाँच पास; स्टॉक या स्लॉट आरक्षित नहीं है।**
- Sale/stock review required: **बिक्री या स्टॉक की दोबारा जाँच ज़रूरी है।**
- Empty/revoked/stale: **इस टेस्ट प्रोफ़ाइल में कोई मंज़ूर पिकअप क्षेत्र उपलब्ध नहीं दिख रहा; कोई दूसरा क्षेत्र स्वतः नहीं चुना गया।**
- Persistent note: **यह पूरे संगठन का सेवा क्षेत्र या विशिष्ट अधिकार नहीं है। घर पहुँच सेवा चालू नहीं है।**
Do not claim whole-organization territory, exclusivity, guaranteed availability, or legal franchise rights. Existing V13 UI source remains frozen until its separately reviewed copy patch.

Run node combined-0234-increment.test.mjs from actor-runtime-review: exact 132+0205–0234 closed compile and all new0230–34 positive native fixtures. Prior 0230–33 split positive evidence remains exact; focused independent 0234 replay uses all closed predecessor checks and only its own new positive test.
