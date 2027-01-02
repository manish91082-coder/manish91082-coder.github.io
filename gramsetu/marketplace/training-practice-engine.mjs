import {TRAINING,TRAINING_VERSION} from './training-content-v1.mjs';
// In-memory practice only. Client score is not security/authorization evidence.
export const PRACTICE_RULE=Object.freeze({minimumCorrect:7,allCriticalCorrect:true,official:false});
const own=(v,k)=>Object.hasOwn(v,k);
export function roleForTrainingRoute(path){
 if(typeof path!=='string')return null;
 return Object.keys(TRAINING).find(role=>TRAINING[role].route===path)||null;
}
export function createTrainingPractice(role){
 if(typeof role!=='string'||!own(TRAINING,role))throw Error('TRAINING_ROLE_DENIED');
 const course=TRAINING[role],qs=course.questions;
 let answers=new Map(),attemptNo=1,completed=0,result=null;
 function snapshot(){
  return Object.freeze({role,version:TRAINING_VERSION,attemptNo,total:qs.length,answered:answers.size,completedAttempts:completed,submitted:result!==null});
 }
 function answer(questionId,option){
  if(result!==null)throw Error('ATTEMPT_ALREADY_SUBMITTED');
  const q=qs.find(x=>x.id===questionId);
  if(!q||!Number.isInteger(option)||option<0||option>=q.options.length)throw Error('INVALID_ANSWER');
  answers.set(questionId,option);return snapshot();
 }
 function selected(questionId){const n=answers.get(questionId);return n===undefined?null:n;}
 function submit(){
  if(result!==null)return result;
  if(answers.size!==qs.length)throw Error('INCOMPLETE_ATTEMPT');
  const feedback=qs.map(q=>Object.freeze({id:q.id,title:q.title,correct:answers.get(q.id)===q.correct,critical:q.critical,explanation:q.feedback}));
  const score=feedback.filter(x=>x.correct).length,criticalMissed=feedback.filter(x=>x.critical&&!x.correct).length;
  completed++;
  result=Object.freeze({role,version:TRAINING_VERSION,attemptNo,total:qs.length,score,criticalMissed,
   outcome:score>=PRACTICE_RULE.minimumCorrect&&criticalMissed===0?'PRACTICE_THRESHOLD_MET':'PRACTICE_AGAIN',
   official:false,verifiedIdentity:false,authorizesWork:false,feedback:Object.freeze(feedback)});
  return result;
 }
 function retry(){
  if(result===null)throw Error('COMPLETE_OR_DISCARD_FIRST');
  attemptNo++;answers=new Map();result=null;return snapshot();
 }
 function discard(){attemptNo++;answers=new Map();result=null;return snapshot();}
 return Object.freeze({snapshot,answer,selected,submit,retry,discard});
}
