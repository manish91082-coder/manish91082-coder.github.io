import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const repository = 'manish91082-coder/manish91082-coder.github.io';
const gitRef = 'refs/heads/gramsetu-city-operational-mvp-20261223';
const workflowPath = '.github/workflows/gramsetu-city-current-preview-source-qa.yml';
const workflowRef = repository + '/' + workflowPath + '@' + gitRef;
const reviewEnvironment = 'gramsetu-city-current-preview-readonly';
const commit = /^[a-f0-9]{40}$/u;
const previewOrigin = /^https:\/\/gramsetu-marketplace-preview-[a-z0-9]{9}-manish91082-1603\.vercel\.app$/u;

export function assertCityPreviewSourceDispatch(env, checkoutSha) {
  if (env.GRAMSETU_PREVIEW_SOURCE_ONLY !== 'true') throw new Error('SOURCE_ONLY_DISPATCH_DISABLED');
  if (env.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
      env.GITHUB_REPOSITORY !== repository ||
      env.GITHUB_REF !== gitRef ||
      env.GITHUB_WORKFLOW_REF !== workflowRef) throw new Error('SOURCE_ONLY_WORKFLOW_SCOPE_MISMATCH');

  const sourceSha = env.GRAMSETU_PREVIEW_SOURCE_SHA;
  const workflowSha = env.GRAMSETU_PREVIEW_WORKFLOW_SHA;
  if (typeof sourceSha !== 'string' || !commit.test(sourceSha) ||
      sourceSha !== env.GITHUB_SHA || sourceSha !== checkoutSha) throw new Error('SOURCE_ONLY_COMMIT_MISMATCH');
  if (typeof workflowSha !== 'string' || !commit.test(workflowSha) ||
      workflowSha !== env.GITHUB_WORKFLOW_SHA || workflowSha !== sourceSha) {
    throw new Error('SOURCE_ONLY_WORKFLOW_COMMIT_MISMATCH');
  }

  const origin = env.GRAMSETU_PREVIEW_ORIGIN;
  if (typeof origin !== 'string' || !previewOrigin.test(origin) ||
      env.GRAMSETU_PREVIEW_REVIEW_ENVIRONMENT !== reviewEnvironment) {
    throw new Error('SOURCE_ONLY_REVIEW_SCOPE_MISMATCH');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const checkoutSha = execFileSync('git', ['rev-parse', '--verify', 'HEAD'], { encoding: 'utf8' }).trim();
  assertCityPreviewSourceDispatch(process.env, checkoutSha);
  console.log('PASS source dispatch identity; no hosted request made');
}
