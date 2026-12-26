import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { checkProtectedPreview } from './check_gramsetu_protected_preview.mjs';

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
