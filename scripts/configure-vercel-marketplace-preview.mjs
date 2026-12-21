import { readFile, writeFile } from "node:fs/promises";

const hostedBranch = "gramsetu-parallel-delivery-20261217";

function hostedConfig() {
  const { GRAMSETU_HOSTED_P0_AUTH_URL: authUrl, GRAMSETU_HOSTED_P0_DATA_API_URL: dataApiUrl,
    VERCEL_GIT_COMMIT_REF: branch } = process.env;
  if (branch !== hostedBranch || (!authUrl && !dataApiUrl)) return null;
  const auth = /^https:\/\/(ep-[a-z0-9-]+)\.neonauth\.([a-z0-9.-]+)\.neon\.tech\/(gramsetu_stock_test_[a-f0-9]{12})\/auth$/.exec(authUrl ?? "");
  const api = /^https:\/\/(ep-[a-z0-9-]+)\.apirest\.([a-z0-9.-]+)\.neon\.tech\/(gramsetu_stock_test_[a-f0-9]{12})\/rest\/v1$/.exec(dataApiUrl ?? "");
  if (!auth || !api || auth.slice(1).some((part, index) => part !== api[index + 1])) {
    throw new Error("Expected matching isolated GramSetu hosted P0 Auth and Data API endpoints.");
  }
  return {authUrl, dataApiUrl};
}

const previewProject = "prj_ZVmZKHnX6QPj1g39qA25X4LuExZ9";
if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_PROJECT_ID === previewProject) {
  const deployment = process.env.VERCEL_URL ?? "";
  const hostname = /^gramsetu-marketplace-preview-[a-z0-9]{9}-manish91082-1603\.vercel\.app$/;
  if (!hostname.test(deployment)) {
    throw new Error("Expected the GramSetu Marketplace Preview deployment hostname.");
  }

  const backendModule = new URL("../gramsetu/marketplace/backend.js", import.meta.url);
  const source = await readFile(backendModule, "utf8");
  const marker = "const DEPLOYED_STAGING_ORIGIN = null;";
  if (source.split(marker).length !== 2) {
    throw new Error("Expected one staging deployment origin declaration.");
  }
  const origin = JSON.stringify(`https://${deployment}`);
  const configMarker = "const HOSTED_P0_CONFIG = null;";
  if (source.split(configMarker).length !== 2) {
    throw new Error("Expected one hosted P0 configuration declaration.");
  }
  const config = JSON.stringify(hostedConfig());
  await writeFile(backendModule, source
    .replace(marker, `const DEPLOYED_STAGING_ORIGIN = ${origin};`)
    .replace(configMarker, `const HOSTED_P0_CONFIG = ${config};`));
}
