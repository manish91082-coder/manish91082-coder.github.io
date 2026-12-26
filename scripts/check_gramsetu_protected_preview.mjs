/**
 * Read-only admission check for the City commercial PROTECTED_TEST packet.
 * Deployment metadata comes from the authorized provider control plane.
 * readAsset is a private runner port for bytes from the verified origin.
 */
import { createHash } from 'node:crypto';

const commit = /^[a-f0-9]{40}$/u;
const sha256 = /^[a-f0-9]{64}$/u;
const generatedOrigin = /^https:\/\/gramsetu-marketplace-preview-[a-z0-9]{9}-manish91082-1603\.vercel\.app$/u;
const safeAsset = /^(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*|commercial-artifacts\/[a-f0-9]{64}\.txt)$/u;
const manifestLimit = 256_000;
const assetLimit = 5 * 1024 * 1024;
const maximumAssets = 600;
const buildName = 'city-commercial-build.js';

function fail(code) {
  throw new Error(code);
}

function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function matches(pattern, value) {
  return typeof value === 'string' && pattern.test(value);
}

function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function json(bytes, code) {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    fail(code);
  }
}

export async function checkProtectedPreview({ expected, deployment, manifestBytes, readAsset } = {}) {
  if (!object(expected) || !matches(commit, expected.sourceSha) ||
      !matches(/^dpl_[A-Za-z0-9]+$/u, expected.deploymentId) ||
      !matches(generatedOrigin, expected.origin) || !matches(sha256, expected.manifestSha256) ||
      typeof readAsset !== 'function') fail('EXPECTED_PREVIEW_REQUIRED');

  if (!object(deployment) || deployment.deploymentId !== expected.deploymentId ||
      deployment.origin !== expected.origin || deployment.sourceSha !== expected.sourceSha ||
      deployment.target !== 'preview' || deployment.state !== 'READY') fail('DEPLOYMENT_MISMATCH');

  if (!(manifestBytes instanceof Uint8Array) || manifestBytes.byteLength > manifestLimit ||
      digest(manifestBytes) !== expected.manifestSha256) fail('MANIFEST_DIGEST_MISMATCH');

  const manifest = json(manifestBytes, 'INVALID_MANIFEST');
  if (!object(manifest) || manifest.mode !== 'PROTECTED_TEST' ||
      manifest.source_sha !== expected.sourceSha || manifest.origin !== expected.origin ||
      manifest.production_ready !== false || manifest.server_runtime_included !== false ||
      Object.hasOwn(manifest, 'payment_mode') || !object(manifest.files)) fail('UNSAFE_MANIFEST');

  const entries = Object.entries(manifest.files);
  if (entries.length > maximumAssets || !Object.hasOwn(manifest.files, 'index.html') ||
      !Object.hasOwn(manifest.files, buildName) ||
      entries.some(([name, hash]) => !safeAsset.test(name) || !matches(sha256, hash))) fail('UNSAFE_ASSET_LIST');

  async function reviewedAsset(name, hash) {
    let bytes;
    try {
      bytes = await readAsset(name, { origin: expected.origin, maxBytes: assetLimit });
    } catch {
      fail('ASSET_READ_FAILED');
    }
    if (!(bytes instanceof Uint8Array) || bytes.byteLength > assetLimit || digest(bytes) !== hash) {
      fail('ASSET_DIGEST_MISMATCH');
    }
    return bytes;
  }

  const configBytes = await reviewedAsset(buildName, manifest.files[buildName]);
  const prefix = 'export const CITY_COMMERCIAL_BUILD = ';
  const suffix = ';\n';
  const configText = Buffer.from(configBytes).toString('utf8');
  if (!configText.startsWith(prefix) || !configText.endsWith(suffix)) fail('INVALID_BUILD_CONFIG');
  const config = json(configBytes.subarray(prefix.length, configBytes.byteLength - suffix.length), 'INVALID_BUILD_CONFIG');
  if (!object(config) || config.enabled !== true || config.mode !== 'test' ||
      config.sourceSha !== expected.sourceSha || config.origin !== expected.origin ||
      config.authMode !== 'same_origin' || config.authUrl !== expected.origin + '/api/gramsetu/auth' ||
      config.enrollment !== 'managed' || config.paymentEnabled !== false) fail('UNSAFE_BUILD_CONFIG');

  for (const [name, hash] of entries) {
    if (name !== buildName) await reviewedAsset(name, hash);
  }

  return { sourceSha: expected.sourceSha, deploymentId: expected.deploymentId,
    checks: 'PROTECTED_TEST_ASSET_IDENTITY', assetCount: entries.length, productionReady: false };
}
