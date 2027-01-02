# GramSetu Registration Privacy Notice — staging draft

**Notice version:** GRAMSETU-REGISTRATION-PRIVACY-1.0  
**Environment:** Neon development branch only  
**Status:** STAGING TEST NOTICE, NOT APPROVED FOR PUBLIC REGISTRATION

## Purpose

This isolated test flow validates authentication, access control, form validation, idempotent application intake and audit logging for Producer, Seller, Local Partner, Delivery Partner and Franchise application types.

## Test-data requirement

Use fictitious test details only. Do not enter real phone numbers, email addresses, home addresses, Aadhaar, PAN, bank details, passwords belonging to another service, identity documents, certificates, or private business records. Email/password credentials belong only to the dedicated Neon Auth test account.

## What the staging flow stores

After a signed-in test user submits the form, the development database stores an allow-listed application payload, a consent snapshot, application type, form schema version, submission time and an idempotency key. The authenticated applicant can read their own intake. Designated reviewer roles may read submissions. The browser cannot directly update or delete an intake.

## What is disabled

Private evidence upload, KYC verification, public profile publication, organisation activation, seller/listing approval, prices, inventory, checkout, payment, delivery dispatch, settlements and production notifications are not enabled. No document bytes are accepted in the registration payload.

## Retention and contact

The production data controller, legal entity name, registered address, privacy contact, retention period, deletion/withdrawal process and grievance contact have not yet been approved and are intentionally not invented in this staging draft.

## Release gate

This notice must be replaced by a reviewed production notice that identifies the actual data controller, lawful purposes, legal basis, retention schedule, processor/sub-processor details, user rights, withdrawal route and grievance contact before public registration can be enabled. A successful staging write is not public or production approval.
