# City day-one catalogue intake: draft import
Default off. Configure only in protected compiled commercial adapter:
`configureCityCommercialCatalogueImport({enabled:true,getSession,callRpc})` and mount `mountCityCommercialCatalogueImport(path,target)` after existing seller/commercial catalogue page. Keep existing manual form. No new RPCs/migrations: uses 0163 authorized source/family context and 0161 own draft queue + submit. Existing session change event clears local paste and preview.

Paste max 30 tab-separated rows (one exact header), using one selected authorized seller site, producer source, catalogue family and activity per batch:
```text
name	variant	quantity	unit	materials	price_inr
QA art only	Blue	2	piece	Wood	30.25
```
Only ART non-food current policy is supported. Local preview validates names, variant, pack, material, ₹ exact integer paise and rejects spreadsheet formulas, repeated name/variant rows or malformed input. No research references are trusted as origin evidence or converted to product sale. No imported producer IDs or arbitrary location; user selects server-scoped IDs. A bounded 50-record own queue check warns/refuses same name/variant. It is conservative, not global catalogue duplicate detection. Exact normalized payload and actor derive a deterministic v8 UUID with domain-separated SHA-256 so exact same import row retries are safely idempotent (including across page reload). Differently priced or otherwise edited rows have different IDs; they require new explicit review and may be blocked by same name/variant in current queue. No guarantee of dedupe across unrelated manual/legacy rows outside the returned queue.

No bulk submit: every valid row needs separate explicit confirmation. Current actor/scope and own queue re-read before each write; own queue receipt must exist before success. Unknown outcome use same row, no automatic replay; offline blocks. Existing canonical source/producer confirmation, independent evidence reviewer, separate operations publication, offer/custody/stock/payment gates unchanged. No external source contact, upload, OCR, approval, publication, inventory, orders or payment.

Tests: desktop/mobile mocks 6/6 (validation, duplicates, formula refusal, per-row approval, exact paise, unknown response reconciliation, account isolation). Actual disposable browser→0161 adapter test is environment-gated and must never use hosted or real data.
