import { readFile, writeFile } from "node:fs/promises";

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
  await writeFile(backendModule, source.replace(marker, `const DEPLOYED_STAGING_ORIGIN = ${origin};`));
}
