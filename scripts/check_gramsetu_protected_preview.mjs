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

function inspectedManifest(expected, manifestBytes) {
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
  return { manifest, entries };
}

export async function checkProtectedPreview({ expected, deployment, manifestBytes, readAsset } = {}) {
  if (!object(expected) || !matches(commit, expected.sourceSha) ||
      !matches(/^dpl_[A-Za-z0-9]+$/u, expected.deploymentId) ||
      !matches(generatedOrigin, expected.origin) || !matches(sha256, expected.manifestSha256) ||
      typeof readAsset !== 'function') fail('EXPECTED_PREVIEW_REQUIRED');

  if (!object(deployment) || deployment.deploymentId !== expected.deploymentId ||
      deployment.origin !== expected.origin || deployment.sourceSha !== expected.sourceSha ||
      deployment.target !== 'preview' || deployment.state !== 'READY') fail('DEPLOYMENT_MISMATCH');

  const reviewed = inspectedManifest(expected, manifestBytes);
  return checkReviewedPreviewAssets(expected, reviewed, readAsset);
}

async function checkReviewedPreviewAssets(expected, { manifest, entries }, readAsset) {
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

const cityRepository = 'manish91082-coder/manish91082-coder.github.io';
const cityRef = 'refs/heads/gramsetu-city-operational-mvp-20261223';
const observationWindowMs = 60_000;

function currentBinding(expected) {
  if (!object(expected) || expected.repository !== cityRepository || expected.gitRef !== cityRef ||
      !matches(/^prj_[A-Za-z0-9]+$/u, expected.projectId) ||
      !matches(commit, expected.sourceSha) || !matches(/^dpl_[A-Za-z0-9]+$/u, expected.deploymentId) ||
      !matches(generatedOrigin, expected.origin) || !matches(sha256, expected.manifestSha256)) {
    fail('CURRENT_CITY_BINDING_REQUIRED');
  }
  return Object.freeze({ ...expected });
}

async function observeCurrentDeployment(binding, observeDeployment, clock) {
  if (typeof observeDeployment !== 'function' || typeof clock !== 'function') fail('CURRENT_CITY_BINDING_REQUIRED');
  const context = Object.freeze({ deploymentId: binding.deploymentId, projectId: binding.projectId });
  let result;
  try {
    result = await observeDeployment(context, { signal: AbortSignal.timeout(15_000) });
  } catch {
    fail('DEPLOYMENT_OBSERVATION_FAILED');
  }
  const now = clock();
  if (!object(result) || !Number.isSafeInteger(now) || !Number.isSafeInteger(result.observedAtMs) ||
      result.observedAtMs > now || now - result.observedAtMs > observationWindowMs) fail('DEPLOYMENT_OBSERVATION_STALE');
  if (result.deploymentId !== binding.deploymentId || result.projectId !== binding.projectId ||
      result.origin !== binding.origin || result.sourceSha !== binding.sourceSha ||
      result.repository !== cityRepository || result.gitRef !== cityRef ||
      result.target !== 'preview' || result.state !== 'READY') fail('DEPLOYMENT_MISMATCH');
  return result;
}

/** Validate a reviewed manifest and observed identity without any asset port. */
export async function preflightCityPreviewMetadata({ expected, manifestBytes, observeDeployment, clock = Date.now } = {}) {
  const binding = currentBinding(expected);
  const { entries } = inspectedManifest(binding, manifestBytes);
  await observeCurrentDeployment(binding, observeDeployment, clock);
  return { check: 'METADATA_MATCH_ONLY', sourceSha: binding.sourceSha, deploymentId: binding.deploymentId,
    assetCount: entries.length, assetReads: 0, productionReady: false };
}

/**
 * Check the current branch's payment-disabled commercial packet. The caller
 * supplies a separately reviewed binding and an authenticated control-plane
 * reader. Neither this wrapper nor the static packet grants runner access.
 */
export async function checkCurrentCityProtectedPreview({
  enabled = false, expected, manifestBytes, observeDeployment, readAsset, clock = Date.now,
} = {}) {
  if (enabled !== true) fail('PREVIEW_CHECK_DISABLED');
  if (typeof readAsset !== 'function') fail('CURRENT_CITY_BINDING_REQUIRED');
  const binding = currentBinding(expected);
  const reviewed = inspectedManifest(binding, manifestBytes);
  await observeCurrentDeployment(binding, observeDeployment, clock);
  const result = await checkReviewedPreviewAssets(binding, reviewed, (name, { maxBytes }) => readAsset({
    method: 'GET', origin: binding.origin, pathname: '/gramsetu/marketplace/' + name,
    maxBytes, redirect: 'error', signal: AbortSignal.timeout(15_000),
  }));
  await observeCurrentDeployment(binding, observeDeployment, clock);
  return { ...result, repository: cityRepository, gitRef: cityRef, projectId: binding.projectId };
}

/**
 * HTTP byte reader for the vetted Preview. The caller supplies its already
 * authorized fetch port. The reader does not obtain or forward credentials.
 */
export function createCityPreviewAssetReader({ origin, fetchAsset } = {}) {
  if (!matches(generatedOrigin, origin) || typeof fetchAsset !== 'function') fail('ASSET_READER_SCOPE_REQUIRED');

  return async function readAsset(request = {}) {
    if (!object(request)) fail('ASSET_REQUEST_DENIED');
    const { method, origin: requestedOrigin, pathname, maxBytes, redirect, signal } = request;
    const prefix = '/gramsetu/marketplace/';
    if (method !== 'GET' || requestedOrigin !== origin || redirect !== 'error' ||
        typeof pathname !== 'string' || !pathname.startsWith(prefix) ||
        !safeAsset.test(pathname.slice(prefix.length)) ||
        !Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > assetLimit ||
        !(signal instanceof AbortSignal)) fail('ASSET_REQUEST_DENIED');

    const deadline = AbortSignal.any([signal, AbortSignal.timeout(15_000)]);
    const url = origin + pathname;
    let response;
    let reader;
    let complete = false;
    let cancelWait;
    try {
      deadline.throwIfAborted();
      const stopped = new Promise((_, reject) => {
        cancelWait = () => reject(new Error('ASSET_READ_INTERRUPTED'));
        deadline.addEventListener('abort', cancelWait, { once: true });
      });
      response = await Promise.race([stopped, fetchAsset(url, {
        method: 'GET', redirect: 'error', cache: 'no-store', credentials: 'omit',
        referrerPolicy: 'no-referrer', signal: deadline,
      })]);
      if (!(response instanceof Response) || response.status !== 200 ||
          response.redirected || response.url !== url || !response.body) fail('ASSET_RESPONSE_DENIED');

      const length = response.headers.get('content-length');
      if (length !== null && (!/^[0-9]+$/u.test(length) || Number(length) > maxBytes)) fail('ASSET_BODY_LIMIT');
      reader = response.body.getReader();
      const bytes = Buffer.allocUnsafe(maxBytes);
      let size = 0;
      for (;;) {
        const part = await Promise.race([stopped, reader.read()]);
        if (part.done) break;
        if (size + part.value.byteLength > maxBytes) fail('ASSET_BODY_LIMIT');
        bytes.set(part.value, size);
        size += part.value.byteLength;
      }
      deadline.throwIfAborted();
      complete = true;
      return bytes.subarray(0, size);
    } catch {
      fail('ASSET_HTTP_READ_FAILED');
    } finally {
      if (cancelWait) deadline.removeEventListener('abort', cancelWait);
      if (!complete && response instanceof Response) {
        const cancellation = reader ? reader.cancel() : response.body?.cancel();
        cancellation?.catch(() => {});
      }
      reader?.releaseLock();
    }
  };
}

/**
 * Reconcile two authenticated Vercel control-plane results. The list port must
 * honor the Preview, project, branch, and SHA filters forwarded by this reader.
 */
export function createVercelCityPreviewObserver({ getDeployment, listDeployments, clock = Date.now } = {}) {
  if (typeof getDeployment !== 'function' || typeof listDeployments !== 'function' ||
      typeof clock !== 'function') fail('VERCEL_OBSERVER_REQUIRED');

  return async function observeDeployment(context, { signal } = {}) {
    if (!object(context) || !matches(/^dpl_[A-Za-z0-9]+$/u, context.deploymentId) ||
        !matches(/^prj_[A-Za-z0-9]+$/u, context.projectId) ||
        !(signal instanceof AbortSignal) || signal.aborted) fail('VERCEL_OBSERVATION_SCOPE_REQUIRED');

    const { deploymentId, projectId } = context;
    const observedAtMs = clock();
    if (!Number.isSafeInteger(observedAtMs)) fail('VERCEL_OBSERVATION_CLOCK_INVALID');

    const [owner, repo] = cityRepository.split('/');
    const branch = cityRef.slice('refs/heads/'.length);
    const sameGit = (meta, sha) => object(meta) && meta.githubOrg === owner &&
      meta.githubRepo === repo && meta.githubCommitRef === branch && meta.githubCommitSha === sha;
    // Vercel's Git Preview detail and filtered inventory may show target:null.
    // Require the matching row from the explicitly preview-filtered query.
    const candidateTarget = target => target === null || target === 'preview';

    let detail;
    try {
      detail = await getDeployment({ idOrUrl: deploymentId, withGitRepoInfo: true }, { signal });
    } catch {
      fail('VERCEL_DEPLOYMENT_READ_FAILED');
    }
    const sourceSha = detail?.meta?.githubCommitSha;
    const origin = typeof detail?.url === 'string' ? 'https://' + detail.url : '';
    if (signal.aborted || !object(detail) || detail.id !== deploymentId ||
        detail.project?.id !== projectId || detail.source !== 'git' ||
        detail.readyState !== 'READY' || (Object.hasOwn(detail, 'state') && detail.state !== 'READY') ||
        !candidateTarget(detail.target) || !matches(generatedOrigin, origin) ||
        !matches(commit, sourceSha) || !sameGit(detail.meta, sourceSha)) fail('VERCEL_DEPLOYMENT_MISMATCH');

    // If returned, the explicit Git source must agree with the provider's
    // GitHub metadata rather than replacing a contradictory field.
    if (Object.hasOwn(detail, 'gitSource') &&
        (!object(detail.gitSource) || detail.gitSource.type !== 'github' ||
         detail.gitSource.sha !== sourceSha || ![branch, cityRef].includes(detail.gitSource.ref))) {
      fail('VERCEL_GIT_SOURCE_MISMATCH');
    }

    let rows;
    try {
      rows = await listDeployments({ projectId, branch, sha: sourceSha, target: 'preview', limit: 20 }, { signal });
    } catch {
      fail('VERCEL_PREVIEW_LOOKUP_FAILED');
    }
    if (signal.aborted || !Array.isArray(rows)) fail('VERCEL_PREVIEW_NOT_OBSERVED');
    const matchesById = rows.filter(row => object(row) && row.id === deploymentId);
    const row = matchesById[0];
    if (matchesById.length !== 1 || row.url !== detail.url || row.state !== 'READY' ||
        !candidateTarget(row.target) || !sameGit(row.meta, sourceSha) ||
        (Object.hasOwn(row, 'projectId') && row.projectId !== projectId)) fail('VERCEL_PREVIEW_NOT_OBSERVED');

    return { deploymentId, projectId, origin, sourceSha, repository: cityRepository, gitRef: cityRef,
      target: 'preview', state: 'READY', observedAtMs };
  };
}
