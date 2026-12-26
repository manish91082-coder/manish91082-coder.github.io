// Local fixture transport and separately compiled, exact-host synthetic City MVP.
// Never enable the dormant operational controls on the normal shared/main app.
import {fixtureEnabled,callFixtureRpc} from "./fixture-api.js";
import {isHostedCityOperationalMvpEnabled,getStagingSession,callHostedP0Rpc} from "./backend.js";
const routes={
 gs_p0_city:{ns:"__franchise_pickup_fixture__",methods:["list_franchise_p0_intake_queue","start_franchise_p0_intake_review","review_city_p0_test_seller","admit_city_p0_test_seller","approve_city_p0_test_seller_draft_site"]},
 gs_city_distributor:{ns:"__city_distributor_fixture__",methods:["list_city_p0_test_distributor_queue","read_my_city_p0_distributor_admission","accept_my_city_p0_test_distributor_terms","review_city_p0_test_distributor","admit_city_p0_test_distributor"]},
 gs_city_franchise:{ns:"__city_franchise_fixture__",methods:["list_city_p0_test_franchise_queue","read_my_city_p0_franchise_admission","accept_my_city_p0_test_franchise_terms","review_city_p0_test_franchise","admit_city_p0_test_franchise"]},
 gs_listing_queue:{ns:"__listing_queue_fixture__",methods:["list_my_listing_draft_sites","list_listing_draft_queue","search_city_p0_listing_families","save_listing_draft_revision","read_listing_review_revision","read_listing_correction_revision","review_listing_draft_revision","approve_franchise_reviewed_listing"]},
 gs_city_variant:{ns:"__city_variant_fixture__",methods:["list_city_p0_test_reviewed_variant_queue","materialize_city_p0_test_variant_draft"]},
 gs_city_variant_evidence:{ns:"__city_variant_evidence_fixture__",methods:["list_city_p0_test_variant_evidence_queue","submit_city_p0_test_variant_evidence","review_city_p0_test_variant_evidence","publish_city_p0_test_variant","revoke_city_p0_test_variant_evidence"]},
 gs_city_pos_review:{ns:"__city_pos_review_fixture__",methods:["list_city_pos_test_reconciliation_work","confirm_city_pos_test_reconciliation"]},
 gs_city_inbound:{ns:"__city_inbound_fixture__",methods:["list_city_p0_test_inbound_work","receive_city_p0_test_inventory","inspect_city_p0_test_inventory"]}
};
export function cityMvpTransportEnabled(flag){
 return fixtureEnabled(flag)||(Object.hasOwn(routes,flag)&&isHostedCityOperationalMvpEnabled());
}
export async function callCityMvpRpc(flag,namespace,name,args={}){
 if(fixtureEnabled(flag))return callFixtureRpc(flag,namespace,name,args);
 const route=routes[flag];
 if(!isHostedCityOperationalMvpEnabled()||!route||namespace!==route.ns)throw Error("CITY_MVP_TRANSPORT_DISABLED");
 if(name==="session")return {user_id:(await getStagingSession(true))?.user?.id};
 if(!route.methods.includes(name))throw Error("CITY_MVP_RPC_DISABLED");
 return callHostedP0Rpc(name,args);
}
