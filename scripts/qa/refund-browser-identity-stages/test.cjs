'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, 'identity.cjs'), 'utf8');
const digest = '85918a9937192b78da8edb51c38a7af4920ac6bd9ba19939ecb0bb724d5a1a95';
const packages = {'@playwright/test':'TEST_PACKAGE',playwright:'PLAYWRIGHT_PACKAGE','playwright-core':'CORE_PACKAGE'};
async function run(fault) {
  const logs = [], writes = [];
  const fail = stage => { if (stage === fault) throw Error('mock-private-detail'); };
  const proc = {platform:'linux',arch:'x64',versions:{node:fault === 'NODE_RUNTIME'?'24':'22'},env:{GITHUB_ENV:'opaque'}};
  const exe = '/synthetic/chromium-1194/chrome' + (fault === 'ENV_PATH_FORMAT'?'\n':'');
  function project(name) {
    if (name === 'playwright') return {chromium:{executablePath(){fail('EXECUTABLE_RESOLUTION');return fault === 'REVISION_PATH'?'relative':exe;}}};
    return {version:packages[name.replace('/package.json','')] === fault?'0':'1.56.1'};
  }
  project.resolve = () => {fail('CORE_RESOLUTION');return '/synthetic/package.json';};
  const io = {
    constants:{X_OK:1},
    readFileSync(){fail('METADATA_READ');return JSON.stringify({browsers:[{name:'chromium',revision:fault === 'CHROMIUM_METADATA'?'1':'1194',browserVersion:'141.0.7390.37'}]});},
    async *createReadStream(){yield Buffer.from('sample');fail('EXECUTABLE_READ');},
    accessSync(){fail('EXECUTE_PERMISSION');},
    appendFileSync(key,value){fail('ENV_HANDOFF');writes.push([key,value]);}
  };
  const modules = {'node:fs':io,'node:path':path,'node:module':{createRequire(){fail('PROJECT_RESOLUTION');return project;}},
    'node:crypto':{createHash(){return {update(){},digest(){return fault === 'EXECUTABLE_DIGEST'?'wrong':digest;}};}}};
  await vm.runInNewContext(source,{require:key=>modules[key],process:proc,console:{log(value){
    if (value.startsWith('{')) fail('IDENTITY_REPORT');
    logs.push(value);
  }}});
  return {logs,writes,status:proc.exitCode??0};
}
for (const label of ['PROJECT_RESOLUTION',...Object.values(packages),'NODE_RUNTIME','CORE_RESOLUTION','METADATA_READ','CHROMIUM_METADATA','EXECUTABLE_RESOLUTION','REVISION_PATH','EXECUTABLE_READ','EXECUTABLE_DIGEST','EXECUTE_PERMISSION','ENV_PATH_FORMAT','ENV_HANDOFF','IDENTITY_REPORT']) {
  test(label, async () => {
    const result = await run(label);
    assert.equal(result.status,1);
    assert.deepEqual(result.logs,['BROWSER_IDENTITY_UNAVAILABLE_'+label]);
    assert.equal(result.writes.length,label === 'IDENTITY_REPORT'?1:0);
  });
}
test('complete public identity after exact pins',async()=>{
  const result=await run(null);
  assert.equal(result.status,0);
  assert.deepEqual(JSON.parse(result.logs[0]),{node:'22',playwright:'1.56.1',revision:'1194',browser_version:'141.0.7390.37',executable_sha256:digest});
  assert.deepEqual(result.writes,[['opaque','GS_TEST_CHROMIUM=/synthetic/chromium-1194/chrome\n']]);
});
