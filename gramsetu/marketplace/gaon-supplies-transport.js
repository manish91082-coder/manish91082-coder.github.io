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
  const actor = session.user.id;
  let roles;
  try {
    roles = await callHostedGaonRpc("read_my_gaon_saathi_workspace_roles");
  } catch (error) {
    if (error.code !== "28000") throw error;
    const refreshed = await getStagingSession(true);
    if (refreshed?.user?.id !== actor) return null;
    roles = await callHostedGaonRpc("read_my_gaon_saathi_workspace_roles");
  }
  return {user_id:actor,roles};
}
