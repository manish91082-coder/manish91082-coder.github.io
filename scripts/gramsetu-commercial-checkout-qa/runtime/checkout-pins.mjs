// Template fails closed. Only packaging script may bind reviewed exact values.
export const CHECKOUT_PINS=Object.freeze({sourceSha:'UNBOUND_SOURCE_SHA',packetSha:'UNBOUND_PACKET_SHA',reviewSha:'UNBOUND_ROLE_REVIEW_SHA',scopePlanSha:'UNBOUND_SCOPE_SHA',ciSha:'UNBOUND_CI_SHA'});
// Public guest review remains closed absent separately generated reviewed approval.
export const CHECKOUT_GUEST_PINS=null;
