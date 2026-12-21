import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

const projectId = "prj_ZVmZKHnX6QPj1g39qA25X4LuExZ9";
const placeholderOrigin = "https://gramsetu-marketplace-preview-000000000-manish91082-1603.vercel.app";
const { VERCEL_ENV, VERCEL_PROJECT_ID, VERCEL_URL, VERCEL_GIT_COMMIT_REF } = process.env;

assert.equal(VERCEL_ENV, "preview", "The detached City pilot is a Preview only.");
assert.equal(VERCEL_PROJECT_ID, projectId, "Use the existing protected Marketplace Preview project.");
assert(!VERCEL_GIT_COMMIT_REF, "A Git branch association can attach another address to the pilot.");
assert.match(VERCEL_URL ?? "", /^gramsetu-marketplace-preview-[a-z0-9]{9}-manish91082-1603\.vercel\.app$/);
const origin = `https://${VERCEL_URL}`;
assert.notEqual(origin, placeholderOrigin);

await mkdir("candidate");
execFileSync("tar", ["-xzf", "city-pilot.tgz", "-C", "candidate"]);
const marketplace = join("candidate", "gramsetu", "marketplace");
const metadataPath = join(marketplace, "city-tester-build.json");
const backendPath = join(marketplace, "backend.js");
const metadata = JSON.parse(await readFile(metadataPath, "utf8"));
assert.match(metadata.sourceSha, /^[0-9a-f]{40}$/);
assert.equal(metadata.origin, placeholderOrigin);
assert.equal(metadata.enrolment, "managed");

const backend = await readFile(backendPath, "utf8");
assert(backend.includes(`const CITY_TESTER_BUILD = ${JSON.stringify(metadata)};`));
assert(backend.includes(`const DEPLOYED_STAGING_ORIGIN = ${JSON.stringify(placeholderOrigin)};`));
assert.equal(backend.split(placeholderOrigin).length - 1, 2);
await writeFile(backendPath, backend.replaceAll(placeholderOrigin, origin));
await writeFile(metadataPath, `${JSON.stringify({ ...metadata, origin })}\n`);
console.log(`Detached City pilot ${metadata.sourceSha} bound to ${origin}`);
