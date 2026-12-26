/** Local-only replay of separately reviewed and authenticated Preview records. */
import { createReadStream } from 'node:fs';
import {
  createVercelCityPreviewObserver, preflightCityPreviewMetadata,
} from './check_gramsetu_protected_preview.mjs';

async function readInput(path, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of createReadStream(path)) {
    size += chunk.byteLength;
    if (size > limit) throw new Error('PREFLIGHT_INPUT_TOO_LARGE');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

function parse(bytes) {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new Error('PREFLIGHT_INPUT_INVALID');
  }
}

async function main([reviewPath, manifestPath, observationPath, ...extra]) {
  if (!reviewPath || !manifestPath || !observationPath || extra.length) {
    throw new Error('PREFLIGHT_REQUIRES_BINDING_MANIFEST_AND_OBSERVATION');
  }
  const [review, manifestBytes, captured] = await Promise.all([
    readInput(reviewPath, 4096).then(parse),
    readInput(manifestPath, 256_000),
    readInput(observationPath, 65_536).then(parse),
  ]);
  if (!Number.isSafeInteger(captured?.observedAtMs) ||
      !captured.detail || !Array.isArray(captured.previewLookup?.rows)) {
    throw new Error('PREFLIGHT_OBSERVATION_INVALID');
  }
  const observeDeployment = createVercelCityPreviewObserver({
    clock: () => captured.observedAtMs,
    getDeployment: async ({ idOrUrl }) => {
      if (captured.detail.id !== idOrUrl) return null;
      return captured.detail;
    },
    listDeployments: async ({ projectId, branch, target, sha }) => {
      const filters = captured.previewLookup.filters;
      if (!filters || filters.projectId !== projectId || filters.branch !== branch ||
          filters.target !== target || filters.sha !== sha) return [];
      return captured.previewLookup.rows;
    },
  });
  return preflightCityPreviewMetadata({ expected: review, manifestBytes, observeDeployment });
}

try {
  const result = await main(process.argv.slice(2));
  console.log(JSON.stringify(result));
} catch (error) {
  const code = typeof error?.message === 'string' && /^[A-Z_]+$/u.test(error.message)
    ? error.message : 'PREFLIGHT_FAILED';
  console.error(JSON.stringify({ check: 'PREFLIGHT_BLOCKED', reason: code, assetReads: 0, productionReady: false }));
  process.exitCode = 1;
}
