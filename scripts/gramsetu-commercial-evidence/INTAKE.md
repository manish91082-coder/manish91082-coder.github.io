# Private evidence intake boundary (0184)

Default-empty/disabled: no applicant upload until an approved exact mode, target,
file kind, MIME and maximum byte policy is provisioned. No host settings, storage
bucket, login, provider, external OCR/AI, real applicant files or deployment were
created by this migration. A received file remains quarantined pending independent
review. **It is not an approved identity proof, producer origin, rights clearance,
catalogue evidence manifest, seller authorization or commercial publication.**

## Authenticated applicant
- Browser locally chooses image PNG/JPEG/WebP or PDF (if approved policy),
  computes exact SHA256 and byte length; no filename, raw identity number,
  external URL, provider secret, storage path or metadata beyond those fields.
- Submit explicit intent via
  `create_my_city_commercial_evidence_upload_intent(p_request_id,p_target_kind,p_target_id,p_file_kind,p_mime,p_byte_count,p_sha256,p_confirmed)`.
  Target enrollment is exact own current accepted enrollment, including pending
  identity; target catalogue is exact current seller author or exact consenting
  producer, before independent review. Policies bound 5 MiB enrollment/8 MiB
  catalogue, max 10 minutes, issuance caps, exact request replay.
- Receives opaque intent ID, expiration and status only. Owner history
  `list_my_city_commercial_evidence_uploads(p_limit)` excludes storage paths,
  hashes and uploaded content.
- UI should clearly distinguish AWAITING_PRIVATE_UPLOAD, EXPIRED and
  PENDING_REVIEW. No success until actual server receipt. On ambiguous outcome
  reconcile own receipt first and retry same immutable intent/bytes, never create
  another intent automatically. Do not persist raw file in browser storage.

## Host upload endpoint (not wired or publicly enabled)
Same-origin authenticated POST, CSRF/origin check and account/rate/body gates,
strict opaque `intentId` in route or separate validated field, raw binary body
with streamed absolute size cap 8 MiB and no multipart filename logging.
Call `createPrivateEvidenceIntake({auth,db,storage})(requestContext,{intentId},bytes)`.
- Auth port `verifyApplicant(context)`: actual independently verified managed
  provider session to canonical user UUID. Never trust client actor id.
- Dedicated least-privilege role `gramsetu_commercial_evidence_intake_runtime`
  is NOLOGIN/NOINHERIT and no table grants. Owner-authorized isolated service
  login may later SET ROLE; do not assign to browser/database shared accounts.
  Parameterized calls only:
  `SELECT gramsetu_evidence_intake_runtime.authorize_upload($1::uuid,$2::uuid)`
  and `SELECT gramsetu_evidence_intake_runtime.commit_upload($1::uuid,$2::uuid,$3::text,$4::text,$5::integer)`.
- Storage port `putIfAbsent(logicalKey,bytes,{mimeType,sha256,byteCount,private:true})`
  must be provider-side immutable conditional create in an access-controlled
  quarantine namespace; never overwrite or expose signed/public URL. Return
  `{status:"STORED"|"EXISTS"}`. Key is server-authorized exact
  `private-evidence-intake/<intent-uuid>`, never supplied by browser.
- `getBytes(logicalKey,maxBytes)` bounded streaming read, stop at maxBytes+1.
  Server validates exact length/hash + MIME magic, re-verifies stored bytes,
  authenticates and authorizes again before immutable receipt. Magic format
  check is not antivirus, actual image decode, safe PDF render or legal approval.
  PDF stays quarantined unreadable to ordinary app users. Do not render untrusted
  raw documents or route them to OCR/AI. Existing 0169 reviewer retrieval handles
  separately prepared, explicitly reviewed artifact sets only.
- Return only `{intentId,receiptId,status:"PENDING_REVIEW",receivedAt}` after
  database receipt. Generic error `commercial_private_upload_unavailable`,
  Cache-Control no-store; disable all body/credential/path/error logging.
  If storage succeeds but subsequent policy/account/expiry check fails, preserve
  private quarantined orphan, do not claim success. Trusted retention/deletion
  service must reconcile unmatched objects under approved policy; never auto
  publish or silently overwrite. No actual storage implementation or scanner
  credentials are supplied here.

Tests: rollback-only actual database buyer, seller and consenting producer
intent/receipt authorization and replay plus mock private storage tests. Real
provider storage, managed auth, scanner/retention and separately reviewed evidence
conversion remain explicit launch gates.
