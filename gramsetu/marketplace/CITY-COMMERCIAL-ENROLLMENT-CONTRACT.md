# City commercial enrollment prerequisites — proposed 0143, default closed

This is software preparation, not live enrollment or legal/KYC verification.
Existing City synthetic pilot and P0 tables are untouched. This migration is
not installed in a hosted database. It contains no enabling row, evidence,
merchant credential, personal test value, or real role grant. No client can
enable a policy or register private evidence metadata.

## Sequence and acceptance
1. Trusted authorized release operator provisions a distinct role policy for
   BUYER/PRODUCER/SELLER/FRANCHISE/DISTRIBUTOR after reviewed actual terms,
   privacy notice, and documented business approval artifact are available.
   Store immutable SHA256 artifact references, version, effective time; defaults
   are disabled and only one role policy may be enabled. Revocation is final
   for that policy. Terms content must be made accessible to the applicant,
   matched to the stored hashes by the app before explicit confirmation.
2. Authenticated applicant receives exact role policy metadata and accepts
   both current terms and notice. submit_city_commercial_enrollment binds
   exact request, actor, role, policy, confirmed consent and payload hash.
   Business intake is created atomically through the existing protected
   registration RPC. Old/P0 intake request IDs cannot be rebound. Role,
   district/state/pincode, legal organisation category, payload form limits
   and structured-data restrictions checked server-side. Optional promotion
   and publication consent are separate; evidence notes/documents must use
   the private evidence service. Buyers do not submit business data here;
   consent acceptance is retained without automatically granting a customer
   profile or order capability.
3. Existing preliminary review must apply to the exact new business intake.
   Independent current VERIFIER attests only that exact review, with an
   already registered trusted private-evidence manifest for the same
   enrollment. Metadata is an opaque storage UUID + SHA256 + expiry/revocation,
   never raw KYC or document bytes. A hash submitted by a reviewer alone is
   insufficient; trusted private service must first register the current
   manifest. Applicant cannot register evidence metadata or attest own role.
4. Distinct current Operations Admin rechecks active policy, review, verifier,
   current manifest and idempotency before binding an immutable pending
   canonical organisation + invited membership. No active capability.
   DISTRIBUTOR is explicitly recorded as requested role linked to a generic
   LOCAL_PARTNER; no false FULFILMENT or LOCAL_STORE classification. No
   seller/partner profile, site, route, service area, inventory, buyer profile,
   order or payment is created. Rejected/withdrawn/information-required
   intake suspends only linked pending organisation/member.
5. Owner may view only their own enrollment status; staff actions are role
   restricted. Policy/manifest changes are trusted service only. Closed or
   revoked policy cannot accept fresh/replayed enrollments or bind roles.
   Historical review attestation and current evidence are shown separately.

## Actual business inputs still required before opening
- Per-role approved actual terms/agreement/privacy content with provenance,
  reviewed legal/regulatory requirements, precise version and SHA256; legal
  sign-off recorded by authorized owner/service. Existing intake RPC accepts
  GRAMSETU-REGISTRATION-PRIVACY-1.0 only: if the approved notice is a new
  version, update the exact data contract and consent validation together.
- Production identity provider verification and account recovery controls,
  actual authorized staff accounts with independent reviewer and Operations
  duties. Basic buyer profile/eligibility, commerce access and order policy
  require a separate approved path; accepting terms does not enable sales.
- Secure private evidence storage, upload/download and deletion/retention
  workflow, evidence service identity and opaque manifest registration.
  This migration deliberately does not claim the stored hash proves KYC
  authenticity. Free-text data minimization and privacy/retention review
  remain required for actual registration.
- Verified locations, capacity, agreements, permitted role capability and
  serviceability; canonical distributor stock/custody/ownership capability
  still needs explicit approved model. Product origin, compliance, media
  rights, authorized stock and price are independent gates. Actual payment
  provider/merchant/tax and fulfilment gates handled elsewhere.

## Verification
Actual PGlite replay with all exact 93ffc8 P0 migrations plus 0143, native
Python regression: closed-default refusal, client policy/evidence DML denied,
exact terms/consent role and altered replay denials, buyer acceptance only,
all four business-role applications and private evidence-manifest scope,
independent reviewer/current Operations, revoked evidence and verifier denial,
pending generic distributor identity, audit, rejection and owner/account
isolation, unchanged commercial counts. All synthetic fixtures roll back.
Independent core-only migration replay also passes without P0 sandbox payment
or synthetic-role dependencies. This is local PostgreSQL-compatible evidence,
not actual field/KYC/provider/hosted/native CI sign-off.
