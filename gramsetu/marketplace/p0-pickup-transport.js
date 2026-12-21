import { callHostedP0Rpc, getStagingSession, isHostedP0Enabled, readHostedP0Buyer } from "./backend.js";
import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

export function p0PickupEnabled(flag) {
  return isHostedP0Enabled() || fixtureEnabled(flag);
}

export async function callP0PickupRpc(flag, name, args = {}) {
  if (!isHostedP0Enabled()) {
    return callFixtureRpc(flag, "__franchise_pickup_fixture__", name, args);
  }
  if (name === "session") {
    const session = await getStagingSession(args.fresh === true);
    return session ? {user_id:session.user.id} : null;
  }
  return callHostedP0Rpc(name, args);
}

export function readP0Buyer(flag,userId) {
  return isHostedP0Enabled() ? readHostedP0Buyer(userId) : callP0PickupRpc(flag,"read_my_franchise_p0_buyer");
}
