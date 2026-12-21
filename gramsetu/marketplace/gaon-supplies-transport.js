import { callHostedGaonRpc, getStagingSession, isHostedGaonEnabled } from "./backend.js";
import { callFixtureRpc, fixtureEnabled } from "./fixture-api.js";

export function gaonSuppliesEnabled(flag) {
  return isHostedGaonEnabled() || fixtureEnabled(flag);
}

export async function callGaonSuppliesRpc(flag, fixtureRoute, name, args = {}) {
  if (!isHostedGaonEnabled()) return callFixtureRpc(flag,fixtureRoute,name,args);
  if (name !== "session") return callHostedGaonRpc(name,args);

  const session = await getStagingSession();
  if (!session) return null;
  const roles = await callHostedGaonRpc("read_my_gaon_saathi_workspace_roles");
  return {user_id:session.user.id,roles};
}
