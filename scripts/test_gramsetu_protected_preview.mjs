import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { checkCurrentCityProtectedPreview, checkProtectedPreview } from './check_gramsetu_protected_preview.mjs';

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

test('stale or future metadata and modified manifest deny before any asset read', async () => {
  for (const skew of [-60_000, 1000]) {
    const run = currentBranchFixture();
    run.metadata.observedAtMs += skew;
    await assert.rejects(checkCurrentCityProtectedPreview(run.options), /DEPLOYMENT_OBSERVATION_STALE/);
    assert.deepEqual(run.events, ['observe']);
  }
  const run = currentBranchFixture();
  run.options.manifestBytes[0] = 0;
  await assert.rejects(checkCurrentCityProtectedPreview(run.options), /MANIFEST_DIGEST_MISMATCH/);
  assert.deepEqual(run.events, ['observe']);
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
