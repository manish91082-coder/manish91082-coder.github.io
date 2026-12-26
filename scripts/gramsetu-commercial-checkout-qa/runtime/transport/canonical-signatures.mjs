// Auto-generated offline exact parent inventory. No route exposure by itself.
export const SIGNATURES={
 "accept_city_commercial_pickup_order": {
  "keys": [
   "p_order_id",
   "p_request_id",
   "p_confirmed"
  ],
  "types": [
   "uuid",
   "uuid",
   "boolean"
  ],
  "sql": "SELECT marketplace.accept_city_commercial_pickup_order($1::uuid,$2::uuid,$3::boolean) AS value",
  "result": "uuid",
  "secdef": true,
  "volatility": "v",
  "authenticated": true,
  "anonymous": false
 },
 "activate_city_commercial_business_role": {
  "keys": [
   "p_enrollment_id",
   "p_request_id",
   "p_confirmed"
  ],
  "types": [
   "uuid",
   "uuid",
   "boolean"
  ],
  "sql": "SELECT marketplace.activate_city_commercial_business_role($1::uuid,$2::uuid,$3::boolean) AS value",
  "result": "jsonb",
  "secdef": true,
  "volatility": "v",
  "authenticated": true,
  "anonymous": false
 },
 "activate_my_city_commercial_buyer": {
  "keys": [
   "p_enrollment_id",
   "p_request_id",
   "p_confirmed"
  ],
  "types": [
   "uuid",
   "uuid",
   "boolean"
  ],
  "sql": "SELECT marketplace.activate_my_city_commercial_buyer($1::uuid,$2::uuid,$3::boolean) AS value",
  "result": "uuid",
  "secdef": true,
  "volatility": "v",
  "authenticated": true,
  "anonymous": false
 },
 "attest_city_commercial_business_role": {
  "keys": [
   "p_enrollment_id",
   "p_manifest_sha256",
   "p_request_id",
   "p_confirmed"
  ],
  "types": [
   "uuid",
   "text",
   "uuid",
   "boolean"
  ],
  "sql": "SELECT marketplace.attest_city_commercial_business_role($1::uuid,$2::text,$3::uuid,$4::boolean) AS value",
  "result": "uuid",
  "secdef": true,
  "volatility": "v",
  "authenticated": true,
  "anonymous": false
 },
 "bind_city_commercial_pending_role": {
  "keys": [
   "p_enrollment_id",
   "p_request_id",
   "p_confirmed"
  ],
  "types": [
   "uuid",
   "uuid",
   "boolean"
  ],
  "sql": "SELECT marketplace.bind_city_commercial_pending_role($1::uuid,$2::uuid,$3::boolean) AS value",
  "result": "uuid",
  "secdef": true,
  "volatility": "v",
  "authenticated": true,
  "anonymous": false
 },
 "current_auth_user_id": {
  "keys": [],
  "types": [],
  "sql": "SELECT marketplace.current_auth_user_id() AS value",
  "result": "uuid",
  "secdef": true,
  "volatility": "s",
  "authenticated": true,
  "anonymous": false
 },
 "dispatch_city_inventory_custody": {
  "keys": [
   "p_transfer_id",
   "p_route_id",
   "p_source_lot_id",
   "p_quantity",
   "p_evidence_sha256",
   "p_confirmed"
  ],
  "types": [
   "uuid",
   "uuid",
   "uuid",
   "numeric",
   "text",
   "boolean"
  ],
  "sql": "SELECT marketplace.dispatch_city_inventory_custody($1::uuid,$2::uuid,$3::uuid,$4::numeric,$5::text,$6::boolean) AS value",
  "result": "jsonb",
  "secdef": true,
  "volatility": "v",
  "authenticated": true,
  "anonymous": false
 },
 "list_city_commercial_offer_media": {
  "keys": [
   "p_scope_ids",
   "p_mode"
  ],
  "types": [
   "uuid[]",
   "text"
  ],
  "sql": "SELECT marketplace.list_city_commercial_offer_media($1::uuid[],$2::text) AS value",
  "result": "jsonb",
  "secdef": true,
  "volatility": "v",
  "authenticated": true,
  "anonymous": true
 },
 "list_city_commercial_pickup_collection_offers": {
  "keys": [
   "p_pin",
   "p_collection",
   "p_mode",
   "p_limit"
  ],
  "types": [
   "text",
   "text",
   "text",
   "integer"
  ],
  "sql": "SELECT marketplace.list_city_commercial_pickup_collection_offers($1::text,$2::text,$3::text,$4::integer) AS value",
  "result": "jsonb",
  "secdef": true,
  "volatility": "v",
  "authenticated": true,
  "anonymous": true
 },
 "list_city_commercial_pickup_offers": {
  "keys": [
   "p_pin",
   "p_limit"
  ],
  "types": [
   "text",
   "integer"
  ],
  "sql": "SELECT marketplace.list_city_commercial_pickup_offers($1::text,$2::integer) AS value",
  "result": "jsonb",
  "secdef": true,
  "volatility": "v",
  "authenticated": true,
  "anonymous": true
 },
 "list_my_city_commercial_operations_work": {
  "keys": [
   "p_operation",
   "p_limit"
  ],
  "types": [
   "text",
   "integer"
  ],
  "sql": "SELECT marketplace.list_my_city_commercial_operations_work($1::text,$2::integer) AS value",
  "result": "jsonb",
  "secdef": true,
  "volatility": "v",
  "authenticated": true,
  "anonymous": false
 },
 "list_my_city_commercial_orders": {
  "keys": [
   "p_limit"
  ],
  "types": [
   "integer"
  ],
  "sql": "SELECT marketplace.list_my_city_commercial_orders($1::integer) AS value",
  "result": "jsonb",
  "secdef": true,
  "volatility": "s",
  "authenticated": true,
  "anonymous": false
 },
 "list_my_city_commercial_pickup_slots": {
  "keys": [
   "p_scope"
  ],
  "types": [
   "uuid"
  ],
  "sql": "SELECT marketplace.list_my_city_commercial_pickup_slots($1::uuid) AS value",
  "result": "jsonb",
  "secdef": true,
  "volatility": "v",
  "authenticated": true,
  "anonymous": false
 },
 "read_city_commercial_public_entity": {
  "keys": [],
  "types": [],
  "sql": "SELECT marketplace.read_city_commercial_public_entity() AS value",
  "result": "jsonb",
  "secdef": true,
  "volatility": "v",
  "authenticated": true,
  "anonymous": true
 },
 "read_city_commercial_public_offer_disclosure": {
  "keys": [
   "p_scope"
  ],
  "types": [
   "uuid"
  ],
  "sql": "SELECT marketplace.read_city_commercial_public_offer_disclosure($1::uuid) AS value",
  "result": "jsonb",
  "secdef": true,
  "volatility": "v",
  "authenticated": true,
  "anonymous": true
 },
 "read_my_city_commercial_cancel": {
  "keys": [
   "p_order"
  ],
  "types": [
   "uuid"
  ],
  "sql": "SELECT marketplace.read_my_city_commercial_cancel($1::uuid) AS value",
  "result": "jsonb",
  "secdef": true,
  "volatility": "s",
  "authenticated": true,
  "anonymous": false
 },
 "read_my_city_commercial_enrollments": {
  "keys": [],
  "types": [],
  "sql": "SELECT marketplace.read_my_city_commercial_enrollments() AS value",
  "result": "jsonb",
  "secdef": true,
  "volatility": "s",
  "authenticated": true,
  "anonymous": false
 },
 "read_my_city_commercial_pickup_quote": {
  "keys": [
   "p_scope",
   "p_slot",
   "p_quantity"
  ],
  "types": [
   "uuid",
   "uuid",
   "integer"
  ],
  "sql": "SELECT marketplace.read_my_city_commercial_pickup_quote($1::uuid,$2::uuid,$3::integer) AS value",
  "result": "jsonb",
  "secdef": true,
  "volatility": "v",
  "authenticated": true,
  "anonymous": false
 },
 "receive_city_inventory_custody": {
  "keys": [
   "p_transfer_id",
   "p_received_quantity",
   "p_received_intact",
   "p_evidence_sha256",
   "p_confirmed"
  ],
  "types": [
   "uuid",
   "numeric",
   "boolean",
   "text",
   "boolean"
  ],
  "sql": "SELECT marketplace.receive_city_inventory_custody($1::uuid,$2::numeric,$3::boolean,$4::text,$5::boolean) AS value",
  "result": "jsonb",
  "secdef": true,
  "volatility": "v",
  "authenticated": true,
  "anonymous": false
 },
 "reissue_my_city_commercial_pickup_proof": {
  "keys": [
   "p_order_id",
   "p_request_id",
   "p_new_sha256",
   "p_confirmed"
  ],
  "types": [
   "uuid",
   "uuid",
   "text",
   "boolean"
  ],
  "sql": "SELECT marketplace.reissue_my_city_commercial_pickup_proof($1::uuid,$2::uuid,$3::text,$4::boolean) AS value",
  "result": "uuid",
  "secdef": true,
  "volatility": "v",
  "authenticated": true,
  "anonymous": false
 },
 "request_my_city_commercial_cancel": {
  "keys": [
   "p_order",
   "p_request",
   "p_reason",
   "p_confirmed"
  ],
  "types": [
   "uuid",
   "uuid",
   "text",
   "boolean"
  ],
  "sql": "SELECT marketplace.request_my_city_commercial_cancel($1::uuid,$2::uuid,$3::text,$4::boolean) AS value",
  "result": "text",
  "secdef": true,
  "volatility": "v",
  "authenticated": true,
  "anonymous": false
 },
 "review_registration": {
  "keys": [
   "p_registration_intake_id",
   "p_event_type",
   "p_decision_code",
   "p_idempotency_key",
   "p_event_payload"
  ],
  "types": [
   "uuid",
   "text",
   "text",
   "uuid",
   "jsonb"
  ],
  "sql": "SELECT marketplace.review_registration($1::uuid,$2::text,$3::text,$4::uuid,$5::jsonb) AS value",
  "result": "jsonb",
  "secdef": true,
  "volatility": "v",
  "authenticated": true,
  "anonymous": false
 },
 "submit_city_commercial_enrollment": {
  "keys": [
   "p_role",
   "p_policy_id",
   "p_terms_sha256",
   "p_privacy_sha256",
   "p_payload",
   "p_consent",
   "p_request_id",
   "p_confirmed"
  ],
  "types": [
   "text",
   "uuid",
   "text",
   "text",
   "jsonb",
   "jsonb",
   "uuid",
   "boolean"
  ],
  "sql": "SELECT marketplace.submit_city_commercial_enrollment($1::text,$2::uuid,$3::text,$4::text,$5::jsonb,$6::jsonb,$7::uuid,$8::boolean) AS value",
  "result": "uuid",
  "secdef": true,
  "volatility": "v",
  "authenticated": true,
  "anonymous": false
 },
 "submit_my_city_commercial_pickup": {
  "keys": [
   "p_request_id",
   "p_scope",
   "p_slot",
   "p_quantity",
   "p_reviewed_quote",
   "p_proof_sha256",
   "p_confirmed"
  ],
  "types": [
   "uuid",
   "uuid",
   "uuid",
   "integer",
   "jsonb",
   "text",
   "boolean"
  ],
  "sql": "SELECT marketplace.submit_my_city_commercial_pickup($1::uuid,$2::uuid,$3::uuid,$4::integer,$5::jsonb,$6::text,$7::boolean) AS value",
  "result": "uuid",
  "secdef": true,
  "volatility": "v",
  "authenticated": true,
  "anonymous": false
 }
};
for(const x of Object.values(SIGNATURES)){Object.freeze(x.keys);Object.freeze(x.types);Object.freeze(x);}Object.freeze(SIGNATURES);
