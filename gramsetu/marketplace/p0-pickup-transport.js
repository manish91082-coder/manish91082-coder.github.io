import { callHostedP0Rpc, getStagingSession, isHostedP0Enabled } from "./backend.js";
import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

export function p0PickupEnabled(flag) {
  return isHostedP0Enabled() || fixtureEnabled(flag);
}

export async function callP0PickupRpc(flag, name, args = {}) {
  if (!isHostedP0Enabled()) {
    return callFixtureRpc(flag, "__franchise_pickup_fixture__", name, args);
  }
  if (name === "session") {
    const session = await getStagingSession();
    return session ? {user_id:session.user.id} : null;
  }
  return callHostedP0Rpc(name, args);
}
