import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { checkCurrentCityProtectedPreview, checkProtectedPreview, createCityPreviewAssetReader,
  createVercelCityPreviewObserver } from './check_gramsetu_protected_preview.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function fixture(changeConfig = {}, changeManifest = {}, identity = {}) {
  const origin = identity.origin ?? 'https://gramsetu-marketplace-preview-123456789-manish91082-1603.vercel.app';
  const sourceSha = identity.sourceSha ?? 'a'.repeat(40);
  const deploymentId = identity.deploymentId ?? 'dpl_SyntheticExample';
  const config = { origin, sourceSha, mode: 'test', enabled: true, authMode: 'same_origin',
    authUrl: origin + '/api/gramsetu/auth', enrollment: 'managed', paymentEnabled: false, ...changeConfig };
  const files = {
    'index.html': Buffer.from('<title>Synthetic</title>'),
    'city-commercial-build.js': Buffer.from('export const CITY_COMMERCIAL_BUILD = ' + JSON.stringify(config) + ';\n'),
  };
  const manifest = { mode: 'PROTECTED_TEST', source_sha: sourceSha, origin,
    production_ready: false, server_runtime_included: false,
    files: Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, hash(bytes)])), ...changeManifest };
  const manifestBytes = Buffer.from(JSON.stringify(manifest));
  const expected = { origin, sourceSha, deploymentId, manifestSha256: hash(manifestBytes) };
  const reads = [];
  const readAsset = async (name, options) => {
    assert.equal(options.origin, origin);
    reads.push(name);
    return files[name];
  };
  return { expected, deployment: { origin, sourceSha, deploymentId, target: 'preview', state: 'READY' },
    manifestBytes, readAsset, reads, files };
}

test('matches deployment, reviewed packet and exact asset bytes', async () => {
  const run = fixture();
  assert.deepEqual(await checkProtectedPreview(run), { sourceSha: run.expected.sourceSha,
    deploymentId: run.expected.deploymentId, checks: 'PROTECTED_TEST_ASSET_IDENTITY',
    assetCount: 2, productionReady: false });
  assert.deepEqual(run.reads, ['city-commercial-build.js', 'index.html']);
});

test('mismatched SHA, deployment, alias or production deny before asset reads', async () => {
  for (const change of [{ sourceSha: 'b'.repeat(40) }, { deploymentId: 'dpl_Other' },
    { origin: 'https://example.test' }, { state: 'QUEUED' }, { target: 'production' }]) {
    const run = fixture();
    Object.assign(run.deployment, change);
    await assert.rejects(checkProtectedPreview(run), /DEPLOYMENT_MISMATCH/);
    assert.equal(run.reads.length, 0);
  }
  const run = fixture();
  run.expected.origin = 'https://gramsetu-marketplace-preview-manish91082-1603.vercel.app';
  await assert.rejects(checkProtectedPreview(run), /EXPECTED_PREVIEW_REQUIRED/);
  assert.equal(run.reads.length, 0);
});

test('rejects tampered manifest bytes, payment packet and escaping asset path', async () => {
  const tampered = fixture();
  tampered.manifestBytes[0] = 0;
  await assert.rejects(checkProtectedPreview(tampered), /MANIFEST_DIGEST_MISMATCH/);
  const payment = fixture({}, { mode: 'REVIEWED_PAYMENT_CANDIDATE', payment_mode: 'test' });
  await assert.rejects(checkProtectedPreview(payment), /UNSAFE_MANIFEST/);
  const unsafe = fixture({}, { files: { '../index.html': 'a'.repeat(64), 'index.html': 'a'.repeat(64),
    'city-commercial-build.js': 'a'.repeat(64) } });
  await assert.rejects(checkProtectedPreview(unsafe), /UNSAFE_ASSET_LIST/);
  assert.deepEqual([tampered.reads, payment.reads, unsafe.reads], [[], [], []]);
});

test('rejects public enrollment, payment enablement, foreign auth and modified assets', async () => {
  for (const change of [{ enrollment: 'public' }, { paymentEnabled: true },
    { authUrl: 'https://example.test/api/gramsetu/auth' }, { sourceSha: 'b'.repeat(40) }]) {
    const run = fixture(change);
    await assert.rejects(checkProtectedPreview(run), /UNSAFE_BUILD_CONFIG/);
    assert.deepEqual(run.reads, ['city-commercial-build.js']);
  }
  const run = fixture();
  run.files['index.html'] = Buffer.from('Different contents');
  await assert.rejects(checkProtectedPreview(run), /ASSET_DIGEST_MISMATCH/);
});

test('redacts asset-port failures', async () => {
  const run = fixture();
  run.readAsset = async () => { throw new Error('private connector detail'); };
  await assert.rejects(checkProtectedPreview(run), { message: 'ASSET_READ_FAILED' });
});

test('a removed candidate cannot inherit the retained Preview identity or manifest', async () => {
  const retained = fixture();
  const candidate = fixture({}, {}, {
    origin: 'https://gramsetu-marketplace-preview-987654321-manish91082-1603.vercel.app',
    sourceSha: 'b'.repeat(40),
    deploymentId: 'dpl_SyntheticCandidate',
  });
  const prior = await checkProtectedPreview(retained);
  assert.equal((await checkProtectedPreview(candidate)).deploymentId, candidate.deployment.deploymentId);
  const candidateReads = candidate.reads.length;
  await assert.rejects(checkProtectedPreview({...candidate, deployment: retained.deployment}), /DEPLOYMENT_MISMATCH/);
  await assert.rejects(checkProtectedPreview({...candidate, manifestBytes: retained.manifestBytes}), /MANIFEST_DIGEST_MISMATCH/);
  await assert.rejects(checkProtectedPreview({...candidate, deployment: {...candidate.deployment, state: 'CANCELED'}}), /DEPLOYMENT_MISMATCH/);
  assert.equal(candidate.reads.length, candidateReads);
  assert.deepEqual(await checkProtectedPreview(retained), prior);
  assert.equal(retained.reads.length, 4);
});

function currentBranchFixture() {
  const packet = fixture();
  const observedAtMs = 1_800_000_000_000;
  const scope = {
    repository: 'manish91082-coder/manish91082-coder.github.io',
    gitRef: 'refs/heads/gramsetu-city-operational-mvp-20261223',
    projectId: 'prj_fixture',
  };
  const events = [];
  const metadata = { ...packet.deployment, ...scope, observedAtMs };
  const expected = { ...packet.expected, ...scope };
  return {
    metadata, events, options: {
      enabled: true, expected, manifestBytes: packet.manifestBytes, clock: () => observedAtMs + 500,
      observeDeployment: async (context, { signal }) => {
        assert.deepEqual(context, { deploymentId: expected.deploymentId, projectId: scope.projectId });
        assert.ok(signal instanceof AbortSignal);
        events.push('observe');
        return metadata;
      },
      readAsset: async ({ method, origin, pathname, maxBytes, redirect, signal }) => {
        assert.equal(method, 'GET');
        assert.equal(origin, expected.origin);
        assert.equal(redirect, 'error');
        assert.ok(maxBytes > 0 && signal instanceof AbortSignal);
        events.push(pathname);
        return packet.files[pathname.substring('/gramsetu/marketplace/'.length)];
      },
    },
  };
}

test('current protected runner is closed unless explicitly enabled and bound to the current branch', async () => {
  const run = currentBranchFixture();
  await assert.rejects(checkCurrentCityProtectedPreview({ ...run.options, enabled: false }), /PREVIEW_CHECK_DISABLED/);
  for (const scope of [{ repository: 'other/repo' }, { gitRef: 'refs/heads/main' }, { projectId: '' }]) {
    await assert.rejects(checkCurrentCityProtectedPreview({
      ...run.options, expected: { ...run.options.expected, ...scope },
    }), /CURRENT_CITY_BINDING_REQUIRED/);
  }
  assert.deepEqual(run.events, []);
});

test('reads only exact marketplace assets and checks provider identity again after reading', async () => {
  const run = currentBranchFixture();
  const result = await checkCurrentCityProtectedPreview(run.options);
  assert.equal(result.checks, 'PROTECTED_TEST_ASSET_IDENTITY');
  assert.equal(result.productionReady, false);
  assert.equal(result.assetCount, 2);
  assert.equal(result.gitRef, run.options.expected.gitRef);
  assert.deepEqual(run.events, [
    'observe', '/gramsetu/marketplace/city-commercial-build.js', '/gramsetu/marketplace/index.html', 'observe',
  ]);
});

test('wrong provider project, branch, repo, deployment, build, origin, target or state deny before any asset read', async () => {
  for (const change of [
    { projectId: 'prj_other' }, { gitRef: 'refs/heads/main' }, { repository: 'other/repo' },
    { deploymentId: 'dpl_other' }, { sourceSha: 'b'.repeat(40) }, { origin: 'https://alias.invalid' },
    { target: 'production' }, { state: 'CANCELED' },
  ]) {
    const run = currentBranchFixture();
    Object.assign(run.metadata, change);
    await assert.rejects(checkCurrentCityProtectedPreview(run.options), /DEPLOYMENT_MISMATCH/);
    assert.deepEqual(run.events, ['observe']);
  }
});

test('stale or future metadata denies before any asset read', async () => {
  for (const skew of [-60_000, 1000]) {
    const run = currentBranchFixture();
    run.metadata.observedAtMs += skew;
    await assert.rejects(checkCurrentCityProtectedPreview(run.options), /DEPLOYMENT_OBSERVATION_STALE/);
    assert.deepEqual(run.events, ['observe']);
  }
});

test('invalid local manifest denies before provider metadata or asset requests', async () => {
  const run = currentBranchFixture();
  const manifest = JSON.parse(run.options.manifestBytes.toString());
  run.options.manifestBytes[0] = 0;
  await assert.rejects(checkCurrentCityProtectedPreview(run.options), /MANIFEST_DIGEST_MISMATCH/);
  assert.deepEqual(run.events, []);

  const closed = currentBranchFixture();
  const manifestBytes = Buffer.from(JSON.stringify({ ...manifest, mode: 'DEFAULT_CLOSED_REVIEW' }));
  await assert.rejects(checkCurrentCityProtectedPreview({
    ...closed.options, manifestBytes,
    expected: { ...closed.options.expected, manifestSha256: createHash('sha256').update(manifestBytes).digest('hex') },
  }), /UNSAFE_MANIFEST/);
  assert.deepEqual(closed.events, []);
});

test('observation errors are redacted and an invalid final observation cannot report success', async () => {
  const run = currentBranchFixture();
  await assert.rejects(checkCurrentCityProtectedPreview({
    ...run.options, observeDeployment: async () => { throw new Error('private provider detail'); },
  }), { message: 'DEPLOYMENT_OBSERVATION_FAILED' });
  const read = run.options.readAsset;
  run.options.readAsset = async request => {
    const bytes = await read(request);
    if (request.pathname.endsWith('/index.html')) run.metadata.state = 'CANCELED';
    return bytes;
  };
  await assert.rejects(checkCurrentCityProtectedPreview(run.options), /DEPLOYMENT_MISMATCH/);
  assert.equal(run.events.at(-1), 'observe');
});

const assetOrigin = 'https://gramsetu-marketplace-preview-123456789-manish91082-1603.vercel.app';
const assetPath = '/gramsetu/marketplace/index.html';

function assetRequest(changes = {}) {
  return {
    method: 'GET', origin: assetOrigin, pathname: assetPath, redirect: 'error',
    maxBytes: 64, signal: new AbortController().signal, ...changes,
  };
}

function assetResponse(body, init, facts = {}) {
  const response = new Response(body, init);
  Object.defineProperty(response, 'url', { value: facts.url ?? assetOrigin + assetPath });
  Object.defineProperty(response, 'redirected', { value: facts.redirected ?? false });
  return response;
}

test('asset reader issues only a scoped, uncached GET with no caller headers or referrer', async () => {
  const read = createCityPreviewAssetReader({ origin: assetOrigin, fetchAsset: async (url, options) => {
    assert.equal(url, assetOrigin + assetPath);
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    assert.equal(options.headers, undefined);
    assert.ok(options.signal instanceof AbortSignal);
    return assetResponse('reviewed');
  } });
  assert.equal((await read(assetRequest({ headers: { Cookie: 'ignored' } }))).toString(), 'reviewed');
});

test('foreign origin, path escapes, query, redirects, method and invalid caps never dispatch', async () => {
  let calls = 0;
  const read = createCityPreviewAssetReader({ origin: assetOrigin, fetchAsset: async () => { calls++; } });
  for (const change of [
    { origin: 'https://foreign.invalid' }, { method: 'POST' }, { redirect: 'follow' },
    { pathname: '/api/gramsetu/auth' }, { pathname: '/gramsetu/marketplace/../index.html' },
    { pathname: '/gramsetu/marketplace/%2e%2e/index.html' }, { pathname: assetPath + '?secret=1' },
    { pathname: assetPath + '#section' }, { maxBytes: 0 }, { maxBytes: 6 * 1024 * 1024 },
  ]) await assert.rejects(read(assetRequest(change)), /ASSET_REQUEST_DENIED/);
  assert.equal(calls, 0);
});

test('rejects redirect responses, wrong final URL, partial or unauthorized responses without returning bytes', async () => {
  for (const response of [
    assetResponse('redirect', { status: 302, headers: { location: 'https://foreign.invalid/' } }),
    assetResponse('redirected', {}, { redirected: true }),
    assetResponse('wrong URL', {}, { url: 'https://foreign.invalid/index.html' }),
    assetResponse('partial', { status: 206 }),
    assetResponse('blocked', { status: 401 }),
  ]) {
    const read = createCityPreviewAssetReader({ origin: assetOrigin, fetchAsset: async () => response });
    await assert.rejects(read(assetRequest()), { message: 'ASSET_HTTP_READ_FAILED' });
  }
});

test('header cap and missing or understated content length cannot allow an oversize body', async () => {
  for (const length of ['100', 'invalid', null, '1']) {
    let canceled = false;
    const stream = new ReadableStream({
      start(controller) { controller.enqueue(new Uint8Array(8)); },
      cancel() { canceled = true; },
    });
    const response = assetResponse(stream, length === null ? {} : { headers: { 'content-length': length } });
    const read = createCityPreviewAssetReader({ origin: assetOrigin, fetchAsset: async () => response });
    await assert.rejects(read(assetRequest({ maxBytes: 4 })), /ASSET_HTTP_READ_FAILED/);
    assert.equal(canceled, true);
  }
});

test('abort stops a pending fetch and a stalled body without returning partial data or private errors', async () => {
  const controller = new AbortController();
  const read = createCityPreviewAssetReader({ origin: assetOrigin, fetchAsset: () => new Promise(() => {}) });
  const beforeHeaders = read(assetRequest({ signal: controller.signal }));
  controller.abort('private fixture detail');
  await assert.rejects(beforeHeaders, { message: 'ASSET_HTTP_READ_FAILED' });

  const duringBody = new AbortController();
  let canceled = false;
  let startRead;
  const requested = new Promise(resolve => { startRead = resolve; });
  const stream = new ReadableStream({
    pull() { startRead(); return new Promise(() => {}); },
    cancel() { canceled = true; },
  });
  const stalled = createCityPreviewAssetReader({ origin: assetOrigin, fetchAsset: async () => assetResponse(stream) });
  const pending = stalled(assetRequest({ signal: duringBody.signal }));
  await requested;
  duringBody.abort();
  await assert.rejects(pending, { message: 'ASSET_HTTP_READ_FAILED' });
  assert.equal(canceled, true);

  const privateFailure = createCityPreviewAssetReader({
    origin: assetOrigin, fetchAsset: async () => { throw new Error('private connector detail'); },
  });
  await assert.rejects(privateFailure(assetRequest()), { message: 'ASSET_HTTP_READ_FAILED' });
});

test('current verifier checks a streamed, payment-disabled packet via the scoped asset reader', async () => {
  const packet = fixture();
  const run = currentBranchFixture();
  const requested = [];
  const readAsset = createCityPreviewAssetReader({
    origin: assetOrigin,
    fetchAsset: async url => {
      requested.push(url);
      const name = new URL(url).pathname.split('/').at(-1);
      return assetResponse(packet.files[name], {}, { url });
    },
  });
  const result = await checkCurrentCityProtectedPreview({ ...run.options, readAsset });
  assert.equal(result.assetCount, 2);
  assert.deepEqual(requested, [
    assetOrigin + '/gramsetu/marketplace/city-commercial-build.js', assetOrigin + assetPath,
  ]);
  assert.deepEqual(run.events, ['observe', 'observe']);
});

function vercelControlPlaneFixture() {
  const run = currentBranchFixture();
  const scope = run.options.expected;
  const meta = {
    githubCommitSha: scope.sourceSha, githubCommitRef: scope.gitRef.slice('refs/heads/'.length),
    githubOrg: 'manish91082-coder', githubRepo: 'manish91082-coder.github.io',
  };
  const detail = {
    id: scope.deploymentId, url: new URL(scope.origin).hostname, project: { id: scope.projectId },
    source: 'git', state: 'READY', readyState: 'READY', target: null, meta,
  };
  const row = { id: detail.id, url: detail.url, state: 'READY', target: null, meta: { ...meta } };
  const events = [];
  const ports = {
    clock: run.options.clock,
    getDeployment: async (query, { signal }) => {
      assert.deepEqual(query, { idOrUrl: scope.deploymentId, withGitRepoInfo: true });
      assert.ok(signal instanceof AbortSignal);
      events.push('detail');
      return detail;
    },
    listDeployments: async (query, { signal }) => {
      assert.deepEqual(query, { projectId: scope.projectId, branch: meta.githubCommitRef,
        sha: meta.githubCommitSha, target: 'preview', limit: 20 });
      assert.ok(signal instanceof AbortSignal);
      events.push('list');
      return [row];
    },
  };
  return { run, detail, row, ports, events, context: { projectId: scope.projectId, deploymentId: scope.deploymentId },
    options: { signal: new AbortController().signal } };
}

test('reconciles Vercel Git detail with authenticated Preview inventory even when both targets are null', async () => {
  const f = vercelControlPlaneFixture();
  const observed = await createVercelCityPreviewObserver(f.ports)(f.context, f.options);
  assert.deepEqual(observed, { ...f.run.metadata, observedAtMs: f.ports.clock() });
  assert.deepEqual(f.events, ['detail', 'list']);
});

test('missing or contradictory project, source, target, repo, SHA or Git ref fails before Preview lookup', async () => {
  for (const mutate of [
    d => { delete d.project; }, d => { d.project = { id: 'prj_other' }; },
    d => { d.source = 'cli'; }, d => { delete d.target; }, d => { d.target = 'production'; },
    d => { d.meta.githubRepo = 'other'; }, d => { delete d.meta.githubOrg; },
    d => { delete d.meta.githubCommitRef; }, d => { d.meta.githubCommitRef = 'main'; },
    d => { delete d.meta.githubCommitSha; }, d => { d.state = 'ERROR'; },
    d => { d.gitSource = { type: 'github', ref: 'main', sha: d.meta.githubCommitSha }; },
  ]) {
    const f = vercelControlPlaneFixture();
    mutate(f.detail);
    await assert.rejects(createVercelCityPreviewObserver(f.ports)(f.context, f.options), /VERCEL_.*MISMATCH/);
    assert.deepEqual(f.events, ['detail']);
  }
});

test('Preview-filtered inventory must independently have one exact matching deployment', async () => {
  for (const rows of [
    () => [],
    row => [row, row],
    row => [{ ...row, url: 'wrong.invalid' }],
    row => [{ ...row, state: 'ERROR' }],
    row => [{ ...row, meta: { ...row.meta, githubCommitSha: 'b'.repeat(40) } }],
    row => [{ ...row, target: undefined }],
  ]) {
    const f = vercelControlPlaneFixture();
    const observe = createVercelCityPreviewObserver({ ...f.ports, listDeployments: async () => rows(f.row) });
    await assert.rejects(observe(f.context, f.options), /VERCEL_PREVIEW_NOT_OBSERVED/);
  }
});

test('observed Vercel source cannot substitute for a different reviewed manifest target', async () => {
  const f = vercelControlPlaneFixture();
  const observedSha = 'c'.repeat(40);
  f.detail.meta.githubCommitSha = observedSha;
  f.row.meta.githubCommitSha = observedSha;
  const observer = createVercelCityPreviewObserver(f.ports);
  await assert.rejects(checkCurrentCityProtectedPreview({ ...f.run.options, observeDeployment: observer }), /DEPLOYMENT_MISMATCH/);
  assert.deepEqual(f.run.events, []);
});

function runMetadataCommand(mutate = () => {}) {
  const f = vercelControlPlaneFixture();
  const review = f.run.options.expected;
  const observed = {
    observedAtMs: Date.now(),
    detail: f.detail,
    previewLookup: {
      filters: { projectId: review.projectId, branch: review.gitRef.slice('refs/heads/'.length),
        target: 'preview', sha: review.sourceSha },
      rows: [f.row],
    },
  };
  const input = { review, manifestBytes: f.run.options.manifestBytes, observed };
  mutate(input);
  const folder = mkdtempSync(join(tmpdir(), 'gramsetu-metadata-test-'));
  try {
    const reviewPath = join(folder, 'binding.json');
    const manifestPath = join(folder, 'manifest.json');
    const observationPath = join(folder, 'observation.json');
    writeFileSync(reviewPath, JSON.stringify(input.review));
    writeFileSync(manifestPath, input.manifestBytes);
    writeFileSync(observationPath, JSON.stringify(input.observed));
    const cli = fileURLToPath(new URL('./check_gramsetu_city_preview_metadata.mjs', import.meta.url));
    return spawnSync(process.execPath, [cli, reviewPath, manifestPath, observationPath], { encoding: 'utf8' });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

test('metadata command reports only identity parity with zero asset reads', () => {
  const run = runMetadataCommand();
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(JSON.parse(run.stdout), { check: 'METADATA_MATCH_ONLY', sourceSha: 'a'.repeat(40),
    deploymentId: 'dpl_SyntheticExample', assetCount: 2, assetReads: 0, productionReady: false });
});

test('metadata command fails closed on empty or incorrectly filtered Preview inventory', () => {
  for (const mutate of [
    ({ observed }) => { observed.previewLookup.rows = []; },
    ({ observed }) => { observed.previewLookup.filters.target = 'production'; },
    ({ observed }) => { delete observed.previewLookup.filters.sha; },
  ]) {
    const run = runMetadataCommand(mutate);
    assert.equal(run.status, 1);
    assert.equal(run.stdout, '');
    const result = JSON.parse(run.stderr);
    assert.equal(result.check, 'PREFLIGHT_BLOCKED');
    assert.equal(result.assetReads, 0);
  }
});

test('metadata command refuses older source, stale capture, and modified reviewed manifest', () => {
  for (const [mutate, reason] of [
    [({ observed }) => {
      const sha = 'c'.repeat(40);
      observed.detail.meta.githubCommitSha = sha;
      observed.previewLookup.rows[0].meta.githubCommitSha = sha;
      observed.previewLookup.filters.sha = sha;
    }, 'DEPLOYMENT_MISMATCH'],
    [({ observed }) => { observed.observedAtMs -= 61_000; }, 'DEPLOYMENT_OBSERVATION_STALE'],
    [input => { input.manifestBytes[0] = 0; }, 'MANIFEST_DIGEST_MISMATCH'],
  ]) {
    const run = runMetadataCommand(mutate);
    assert.equal(run.status, 1);
    assert.equal(run.stdout, '');
    assert.deepEqual(JSON.parse(run.stderr), { check: 'PREFLIGHT_BLOCKED', reason, assetReads: 0, productionReady: false });
  }
});
