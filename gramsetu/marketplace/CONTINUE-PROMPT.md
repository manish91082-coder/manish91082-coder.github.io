# GramSetu — Canonical Continuation Prompt

Copy this prompt into any new GramSetu chat to resume from the latest verified GitHub state.

Continue GramSetu from the canonical repository and newest verified checkpoint. Do not ask the owner to repeat known context. Inspect current main HEAD before acting.

Repository: manish91082-coder/manish91082-coder.github.io

## Required reading order
1. gramsetu/PROJECT-MASTER-CONTINUITY.md
2. gramsetu/PROJECT-MASTER-STATUS.json
3. gramsetu/marketplace/CONTINUE-PROMPT.md
4. gramsetu/marketplace/EXPERIENCE-V2-RELEASE-PLAN.md
5. gramsetu/marketplace/QA-REPORT.md
6. gramsetu/marketplace/README.md
7. gramsetu/marketplace/REGISTRATION-FORM-DATA-CONTRACT-v1.0.md
8. gramsetu/marketplace/registration-payload.schema.json and registrations.js
9. gramsetu/marketplace/db/proposed/0004_registration_intake.sql (read-only; do not apply during frontend work).

## Latest verified main checkpoint — 12 December 2026
- PR #4 merged: https://github.com/manish91082-coder/manish91082-coder.github.io/pull/4
- Main code SHA: c9f3041e2a127b166bda4fc88d607f46421b7bb1
- Pages deployment run 48954319426: SUCCESS.
- Main browser run 48954320850: 46/46 passed across Desktop Chromium and Mobile Chromium emulation.
- Artifact 16608527137, expires 26 December 2026.
- Public marketplace HTML shell and versioned registration schema were fetched successfully.
- Playwright validates checked-out main through a local Pages mirror; keep it distinct from Pages deployment evidence.

## Five registration journeys now on main
| Journey | Public route | Workspace route |
|---|---|---|
| Producer | #/apply/producer | #/workspace/producer/application |
| Seller | #/apply/seller | #/workspace/seller/application |
| Local Partner | #/apply/partner | #/workspace/partner/application |
| Delivery Partner | #/apply/delivery | #/workspace/partner/delivery-application |
| Franchise | #/apply/franchise | #/workspace/franchise/application |

Each is a five-step Hindi-first wizard linked from the Join hub and matching workspace tabs.

## Form completeness checkpoint
- JSON Schema version gramsetu-registration/1.1.
- 87 unique frontend field keys; 64 role-specific profile schema properties.
- Every schema-required profile key has a form control.
- Payload includes organisation, applicant, operating_site, profile, evidence, consent and database_mapping groups.
- Contact values are masked in preview; raw contact values are excluded from JSON preview.
- Multi-select values are arrays; Local Partner NONE vehicle option is exclusive.
- Delivery licence/RC/insurance readiness is conditional on motorised vehicle selection.
- Franchise PINCODE territory requires requested_pincodes, distinct from operating-site pincode.
- Partner/delivery service-area search covers all 55 MP districts.

## Critical frontend/backend boundary
Forms create only an in-memory masked DRAFT_PREVIEW_ONLY payload. No HTTP POST, localStorage write, database write, applicant record, authentication or document upload occurs. Do not enter real identity, bank, contact or private document data in this demo. Do not claim anyone is registered, approved or assigned.

## Neon and migration state
- Project gramsetu-media-catalog, ID wild-glitter-21378769.
- Development branch marketplace-schema-dev, ID br-fancy-credit-bitdm3xt.
- Migration ledger 0001-0003 matches repository SQL blob hashes exactly.
- Core organisation, producer, seller, partner, franchise, territory and consent tables exist on dev branch.
- registration_intakes and registration_review_events do not exist yet.
- db/proposed/0004_registration_intake.sql is PROPOSED ONLY and NOT APPLIED. Do not apply without separate backend review, isolated migration tests, RLS checks and explicit approval.

## Isolation and no-drift rules
- Never modify gramsetu/index.html; it is the legacy image-operations dashboard.
- Do not edit gramsetu/CONTINUITY.md, gramsetu/status.json, gramsetu/NEXT-EXECUTION-1000-IMAGE-PLAN.md, V7 image workflows, workers or image manifests during marketplace work.
- Keep 584 legacy-hosted previews separate from the 28-image rights-pending QA lane. Legacy HTML/GitHub hosting does not establish seller authenticity or image rights.
- Keep production_ready=false.

## Immediate next sequence
1. P2-004: review Axe findings and manually inspect screen-reader labels, keyboard focus, contrast, Devanagari legibility, reduced motion and touch targets across Home, Join hub, all five forms and workspaces.
2. Obtain owner UX feedback on Hindi wording, compact typography/spacing, form wording, division hierarchy and all five registration entry points.
3. Test physical Android/iOS devices and WebKit/Safari; distinguish this evidence from Chromium emulation.
4. Then plan backend R1: authenticated intake API, auth-derived applicant identity, server-side schema validation, idempotency, RLS, reviewer events, narrow status/withdrawal RPCs, private documents and retention/deletion controls.
5. Server owns user IDs, organisation IDs, reviewer IDs, territory IDs, idempotency and status transitions. No public/anonymous insert or client-assigned approval.
6. Update continuity/status/QA/README/release plan/prompt after each verified milestone.

## Canonical links
- Marketplace: https://manish91082-coder.github.io/gramsetu/marketplace/
- Repository: https://github.com/manish91082-coder/manish91082-coder.github.io
- Master Continuity: https://github.com/manish91082-coder/manish91082-coder.github.io/blob/main/gramsetu/PROJECT-MASTER-CONTINUITY.md
- Master Status: https://github.com/manish91082-coder/manish91082-coder.github.io/blob/main/gramsetu/PROJECT-MASTER-STATUS.json
- Registration Data Contract: https://github.com/manish91082-coder/manish91082-coder.github.io/blob/main/gramsetu/marketplace/REGISTRATION-FORM-DATA-CONTRACT-v1.0.md
- Registration JSON Schema: https://github.com/manish91082-coder/manish91082-coder.github.io/blob/main/gramsetu/marketplace/registration-payload.schema.json
- QA Report: https://github.com/manish91082-coder/manish91082-coder.github.io/blob/main/gramsetu/marketplace/QA-REPORT.md

Execution principle: use current GitHub evidence and exact schema contracts. No project drift. No false live-submission or production claims.