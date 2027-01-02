// Resolve from the checked-in e2e project as the historical workflow does.
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { createHash } = require('node:crypto');
const project = createRequire(path.resolve('gramsetu/marketplace/e2e/package.json'));

async function main() {
  for (const name of ['@playwright/test', 'playwright', 'playwright-core']) {
    if (project(name + '/package.json').version !== '1.56.1') throw Error();
  }
  if (process.platform !== 'linux' || process.arch !== 'x64' || process.versions.node.split('.')[0] !== '22') throw Error();
  const core = path.dirname(project.resolve('playwright-core/package.json'));
  const meta = JSON.parse(fs.readFileSync(path.join(core, 'browsers.json')));
  const row = meta.browsers.find(b => b.name === 'chromium');
  if (!row || row.revision !== '1194' || row.browserVersion !== '141.0.7390.37') throw Error();
  const executable = project('playwright').chromium.executablePath();
  if (!path.isAbsolute(executable) || !executable.split(path.sep).includes('chromium-' + row.revision)) throw Error();
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(executable)) hash.update(chunk);
  const digest = hash.digest('hex');
  if (digest !== '85918a9937192b78da8edb51c38a7af4920ac6bd9ba19939ecb0bb724d5a1a95') throw Error();
  fs.accessSync(executable, fs.constants.X_OK);
  // The private step environment passes the path; only public artifact identity is printed.
  if (/[\r\n]/.test(executable)) throw Error();
  fs.appendFileSync(process.env.GITHUB_ENV, 'GS_TEST_CHROMIUM=' + executable + '\n');
  console.log(JSON.stringify({node:process.versions.node,playwright:'1.56.1',revision:row.revision,
    browser_version:row.browserVersion,executable_sha256:digest}));
}
main().catch(() => { console.log('BROWSER_IDENTITY_UNAVAILABLE'); process.exitCode = 1; });
