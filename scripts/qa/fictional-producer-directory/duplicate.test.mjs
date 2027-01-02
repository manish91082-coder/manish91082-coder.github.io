import assert from 'node:assert/strict';
import {project} from './decision.mjs';
import {A,B} from './fixtures.mjs';
import {render} from './render.mjs';

for (const rows of [[A,A], [A,B,structuredClone(A)], [B,structuredClone(B)]]) {
  assert.equal(project(rows).status,'SYNTHETIC_INPUT_INVALID');
  assert.deepEqual(project(rows).cards,[]);
  assert.doesNotMatch(render(rows),/<article/);
}
console.log('PASS repeated and cloned approved tuples withheld');
