import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertCityPreviewSourceDispatch } from './check_gramsetu_city_preview_source_dispatch.mjs';

const sha = 'a'.repeat(40);
const repository = 'manish91082-coder/manish91082-coder.github.io';
const gitRef = 'refs/heads/gramsetu-city-operational-mvp-20261223';
const workflowRef = repository + '/.github/workflows/gramsetu-city-current-preview-source-qa.yml@' + gitRef;
const origin = 'https://gramsetu-marketplace-preview-123456789-manish91082-1603.vercel.app';
const dispatch = Object.freeze({
  GITHUB_EVENT_NAME: 'workflow_dispatch',
  GITHUB_REPOSITORY: repository,
  GITHUB_REF: gitRef,
  GITHUB_WORKFLOW_REF: workflowRef,
  GITHUB_SHA: sha,
  GITHUB_WORKFLOW_SHA: sha,
  GRAMSETU_PREVIEW_SOURCE_ONLY: 'true',
  GRAMSETU_PREVIEW_SOURCE_SHA: sha,
  GRAMSETU_PREVIEW_WORKFLOW_SHA: sha,
  GRAMSETU_PREVIEW_ORIGIN: origin,
  GRAMSETU_PREVIEW_REVIEW_ENVIRONMENT: 'gramsetu-city-current-preview-readonly',
});

test('accepts exact synthetic source context without producing provider credentials', () => {
  assert.equal(assertCityPreviewSourceDispatch(dispatch, sha), undefined);
});

test('requires explicit source-only manual dispatch', () => {
  assert.throws(() => assertCityPreviewSourceDispatch({ ...dispatch, GRAMSETU_PREVIEW_SOURCE_ONLY: 'false' }, sha),
    /SOURCE_ONLY_DISPATCH_DISABLED/);
  assert.throws(() => assertCityPreviewSourceDispatch({ ...dispatch, GITHUB_EVENT_NAME: 'push' }, sha),
    /SOURCE_ONLY_WORKFLOW_SCOPE_MISMATCH/);
});

test('rejects fork, unrelated ref and a historical workflow', () => {
  for (const changed of [
    { GITHUB_REPOSITORY: 'example/fork' },
    { GITHUB_REF: 'refs/heads/main' },
    { GITHUB_WORKFLOW_REF: workflowRef.replace('city-current-preview-source-qa', 'marketplace-browser-e2e') },
  ]) {
    assert.throws(() => assertCityPreviewSourceDispatch({ ...dispatch, ...changed }, sha),
      /SOURCE_ONLY_WORKFLOW_SCOPE_MISMATCH/);
  }
});

test('rejects wrong checkout, current source input or workflow commit', () => {
  assert.throws(() => assertCityPreviewSourceDispatch(dispatch, 'b'.repeat(40)), /SOURCE_ONLY_COMMIT_MISMATCH/);
  assert.throws(() => assertCityPreviewSourceDispatch({ ...dispatch, GRAMSETU_PREVIEW_SOURCE_SHA: 'main' }, sha),
    /SOURCE_ONLY_COMMIT_MISMATCH/);
  for (const changed of [
    { GRAMSETU_PREVIEW_WORKFLOW_SHA: 'b'.repeat(40) },
    { GITHUB_WORKFLOW_SHA: 'b'.repeat(40) },
    { GRAMSETU_PREVIEW_WORKFLOW_SHA: 'b'.repeat(40), GITHUB_WORKFLOW_SHA: 'b'.repeat(40) },
  ]) {
    assert.throws(() => assertCityPreviewSourceDispatch({ ...dispatch, ...changed }, sha),
      /SOURCE_ONLY_WORKFLOW_COMMIT_MISMATCH/);
  }
});

test('rejects legacy environment, alias, foreign site, credentials and URL suffixes', () => {
  for (const changed of [
    { GRAMSETU_PREVIEW_REVIEW_ENVIRONMENT: 'gramsetu-city-preview-qa' },
    { GRAMSETU_PREVIEW_ORIGIN: origin.replace('-123456789', '') },
    { GRAMSETU_PREVIEW_ORIGIN: 'https://example.test' },
    { GRAMSETU_PREVIEW_ORIGIN: origin.replace('https://', 'https://example@') },
    { GRAMSETU_PREVIEW_ORIGIN: origin + '/gramsetu/marketplace/' },
    { GRAMSETU_PREVIEW_ORIGIN: origin + '?x=1' },
  ]) {
    assert.throws(() => assertCityPreviewSourceDispatch({ ...dispatch, ...changed }, sha),
      /SOURCE_ONLY_REVIEW_SCOPE_MISMATCH/);
  }
});
