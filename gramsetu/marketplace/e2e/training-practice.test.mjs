import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
import {TRAINING,TRAINING_VERSION,TRAINING_NOTICE} from '../training-content-v1.mjs';
import {createTrainingPractice,PRACTICE_RULE,roleForTrainingRoute} from '../training-practice-engine.mjs';
const req=readFileSync(process.env.GS_DECISION_SOURCE||new URL('../../city-mvp-acceptance/DECISION-117.csv',import.meta.url));
assert.equal(createHash('sha256').update(req).digest('hex'),'3e2d78ddae832ec9e4f3f32e0ff2ab8c655b809cadac1ad26f0d13095d40918a');
const decisions=new Set(req.toString('utf8').split(/\r?\n/).map(x=>Number(x.split(',')[0])).filter(Number.isInteger));
test('8 scenario decisions per role, valid approved decision IDs, immutable exact drafts',()=>{
 assert.equal(TRAINING_VERSION,'GS_ROLE_PRACTICE_HI_V1_DRAFT');
 assert.ok(TRAINING_NOTICE.includes('कोई आधिकारिक'));
 const ids=new Set();for(const [role,c] of Object.entries(TRAINING)){assert.equal(c.questions.length,8);assert.equal(roleForTrainingRoute(c.route),role);
 for(const q of c.questions){assert.ok(!ids.has(q.id));ids.add(q.id);assert.equal(q.options.length,3);assert.equal(new Set(q.options).size,3);assert.ok(Number.isInteger(q.correct)&&q.correct>=0&&q.correct<3);assert.ok(q.decisions.every(x=>decisions.has(x)));assert.ok(q.feedback.length>20);assert.ok(Object.isFrozen(q)&&Object.isFrozen(q.options));}}
 assert.equal(ids.size,16);assert.throws(()=>createTrainingPractice('OPS'));assert.equal(roleForTrainingRoute('/workspace/partner/training/extra'),null);assert.equal(roleForTrainingRoute('/workspace/partner/training?role=FRANCHISE'),null);
});
test('actual complete attempt scored once, repeat submit idempotent; new attempt after retry clears answers',()=>{
 for(const role of Object.keys(TRAINING)){
  const p=createTrainingPractice(role),q=TRAINING[role].questions;
  assert.throws(()=>p.submit(),/INCOMPLETE/);assert.throws(()=>p.answer('other',0));assert.throws(()=>p.answer(q[0].id,3));
  for(const x of q)p.answer(x.id,x.correct);
  p.answer(q[0].id,q[0].correct);assert.equal(p.snapshot().answered,8);
  const r=p.submit();assert.equal(r.score,8);assert.equal(r.criticalMissed,0);assert.equal(r.outcome,'PRACTICE_THRESHOLD_MET');assert.equal(r.authorizesWork,false);assert.equal(r.official,false);assert.equal(r.verifiedIdentity,false);assert.equal(p.submit(),r);assert.equal(p.snapshot().completedAttempts,1);
  assert.throws(()=>p.answer(q[0].id,0),/SUBMITTED/);assert.equal(p.retry().attemptNo,2);assert.equal(p.snapshot().answered,0);assert.equal(p.selected(q[0].id),null);assert.equal(p.snapshot().completedAttempts,1);assert.throws(()=>p.submit(),/INCOMPLETE/);
 }
});
test('7/8 with critical missed does not reach provisional threshold, noncritical 7/8 does',()=>{
 assert.equal(PRACTICE_RULE.official,false);
 for(const [role,c] of Object.entries(TRAINING))for(const critical of [true,false]){
  const p=createTrainingPractice(role),missed=c.questions.find(q=>q.critical===critical);
  for(const q of c.questions)p.answer(q.id,q.id===missed.id?(q.correct+1)%3:q.correct);
  const r=p.submit();assert.equal(r.score,7);assert.equal(r.criticalMissed,critical?1:0);assert.equal(r.outcome,critical?'PRACTICE_AGAIN':'PRACTICE_THRESHOLD_MET');
 }
});
test('discard and fresh role do not retain old answers or completion records',()=>{
 const p=createTrainingPractice('PARTNER'),q=TRAINING.PARTNER.questions[0];p.answer(q.id,q.correct);assert.throws(()=>p.retry());p.discard();assert.equal(p.snapshot().attemptNo,2);assert.equal(p.snapshot().answered,0);assert.equal(p.snapshot().completedAttempts,0);
 const f=createTrainingPractice('FRANCHISE');assert.equal(f.snapshot().attemptNo,1);assert.equal(f.snapshot().completedAttempts,0);assert.equal(f.selected(q.id),null);assert.throws(()=>f.answer(q.id,0));
});
test('no network, persistent storage, raw identity or role-activation calls in practice engine/view',()=>{
 for(const file of ['training-practice-engine.mjs','training-practice-panel.mjs','training-content-v1.mjs']){
  const text=readFileSync(new URL('../'+file,import.meta.url),'utf8');
  assert.ok(!/\b(?:fetch|XMLHttpRequest|localStorage|sessionStorage|indexedDB|sendBeacon|WebSocket)\s*[(.]/.test(text));
 }
 const panel=readFileSync(new URL('../training-practice-panel.mjs',import.meta.url),'utf8');
 for(const str of ['fieldset','legend',"type:'radio'","aria-live","focus()","reviewedPractice===true","roleForTrainingRoute(path)"])assert.ok(panel.includes(str),str);
});
