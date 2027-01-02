/** Exact known canonical City UI route names inventoried from 7b8e179e.
 * Inventory is NOT an authority or executable server registry. An independently
 * reviewed host must admit each typed wrapper/role/release and scope. */
export const GUEST=Object.freeze(['list_city_commercial_pickup_offers','list_city_commercial_pickup_collection_offers','list_city_commercial_offer_media','read_city_commercial_public_entity','read_city_commercial_public_offer_disclosure']);
export const GROUPS=Object.freeze({
 enrollment:Object.freeze(['read_city_commercial_enrollment_policy','read_my_city_commercial_enrollments','read_my_city_commercial_actor_activations','submit_city_commercial_enrollment','activate_my_city_commercial_buyer','submit_city_commercial_delivery_enrollment','read_my_city_commercial_delivery_status']),
 enrollmentReview:Object.freeze(['list_my_city_commercial_enrollment_review_work','act_my_city_commercial_enrollment_review']),
 membership:Object.freeze(['list_my_city_commercial_membership_documents','issue_my_city_commercial_membership_document','read_my_city_commercial_membership_document']),
 catalogue:Object.freeze(['read_city_commercial_catalogue_policy','submit_city_commercial_catalogue_draft','confirm_city_commercial_catalogue_producer','review_city_commercial_catalogue','publish_city_commercial_catalogue','list_my_city_commercial_catalogue_work','read_my_city_commercial_catalogue_context','read_my_city_commercial_catalogue_permissions','read_city_commercial_catalogue_review_evidence']),
 stock:Object.freeze(['list_my_city_commercial_stock_dashboard','dispatch_city_inventory_custody','receive_city_inventory_custody']),
 buyer:Object.freeze(['list_my_city_commercial_pickup_slots','read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup','list_my_city_commercial_orders','read_my_city_commercial_cancel','request_my_city_commercial_cancel','reissue_my_city_commercial_pickup_proof']),
 batch:Object.freeze(['submit_my_city_commercial_pickup_batch','read_my_city_commercial_pickup_batch']),
 fulfilment:Object.freeze(['list_my_city_commercial_operations_work','accept_city_commercial_pickup_order','pack_city_commercial_pickup','handover_city_commercial_pickup']),
 return:Object.freeze(['list_my_city_commercial_return_work','read_my_city_commercial_return','request_my_city_commercial_return','approve_city_commercial_return','receive_city_commercial_return','read_my_city_commercial_cancel_refund']),
 support:Object.freeze(['open_my_city_commercial_support','list_my_city_commercial_support','read_my_city_commercial_support_case','list_city_commercial_support_assignees','act_my_city_commercial_support','read_my_city_commercial_complaint_copy','acknowledge_city_commercial_grievance']),
 receipt:Object.freeze(['list_my_city_commercial_customer_receipt_orders','read_my_city_commercial_customer_receipt']),
 finance:Object.freeze(['list_my_city_commercial_settlement_packets','prepare_my_city_commercial_settlement_packet','confirm_my_city_commercial_settlement_packet']),
 opsHealth:Object.freeze(['read_city_commercial_ops_health']),
 evidence:Object.freeze(['create_my_city_commercial_evidence_upload_intent','list_my_city_commercial_evidence_uploads']),
 homeTest:Object.freeze(['list_my_city_commercial_home_work','list_my_city_commercial_home_checkout_options','list_my_city_commercial_home_address_reviews','confirm_my_city_commercial_home_address','read_my_city_commercial_home_quote','submit_my_city_commercial_home_checkout','accept_city_commercial_home_order','cancel_my_city_commercial_home_unpaid','pack_city_commercial_home','offer_city_commercial_home_dispatch','accept_city_commercial_home_custody','read_my_city_commercial_home_destination','handover_city_commercial_home']),
 homeReturnTest:Object.freeze(['apply_my_city_commercial_home_return_packet','list_my_city_commercial_home_return_work','request_my_city_commercial_home_return']),
 cashTest:Object.freeze(['list_my_city_commercial_center_cash_work','choose_my_city_commercial_center_cash','apply_my_city_commercial_center_cash_packet','read_my_city_commercial_center_cash_liability_receipt']),
 posTest:Object.freeze(['confirm_city_commercial_pos_test_reconciliation','list_my_city_commercial_pos_test_work']),
 fiscalQa:Object.freeze(['read_my_city_commercial_fiscal_qa_draft'])
});
// Genuine external fiscal PDF is a dedicated bounded owner-authorized download,
// not part of generic JSON RPC; private evidence bytes also separate upload.
export const PRIVATE=Object.freeze([...new Set(Object.values(GROUPS).flat())]);
export const TEST_ONLY=Object.freeze([...GROUPS.homeTest,...GROUPS.homeReturnTest,...GROUPS.cashTest,...GROUPS.posTest,...GROUPS.fiscalQa]);
export const AUTH=Object.freeze(['signin','session','logout','signup','verify-email/send','verify-email','reset/send','reset/confirm','pickup-reauth']);
export const PAYMENT=Object.freeze(['session','checkout','status']);
export const APPROVED_SYNTHETIC_CHECKOUT_ROUTES=Object.freeze({guest:Object.freeze(GUEST.slice(0,2)),private:Object.freeze(['read_my_city_commercial_enrollments','list_my_city_commercial_orders','list_my_city_commercial_pickup_slots','read_my_city_commercial_pickup_quote','submit_my_city_commercial_pickup','read_my_city_commercial_cancel','request_my_city_commercial_cancel','list_my_city_commercial_operations_work','accept_city_commercial_pickup_order']),auth:Object.freeze(['signin','session','logout']),payment:Object.freeze([])});
