const hindi = "hi-IN";

export function localHindiRecognitionAPI() {
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  return typeof Speech === "function" && typeof Speech.available === "function" &&
    "processLocally" in Speech.prototype ? Speech : null;
}

export async function createLocalHindiRecognition(Speech) {
  if (await Speech.available({langs:[hindi],processLocally:true}) !== "available") return null;
  const recognizer = new Speech();
  recognizer.lang = hindi;
  recognizer.processLocally = true;
  return recognizer.processLocally === true ? recognizer : null;
}

export function readWithLocalHindiVoice(text, onFinish) {
  const synthesis = window.speechSynthesis;
  if (!synthesis || typeof window.SpeechSynthesisUtterance !== "function") return false;
  const voice = synthesis.getVoices().find(candidate => candidate.localService === true && /^hi(?:[-_]|$)/i.test(candidate.lang));
  if (!voice) return false;
  const utterance = new window.SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  if (utterance.voice !== voice) return false;
  utterance.lang = voice.lang;
  utterance.rate = .92;
  if (onFinish) {
    utterance.onend = onFinish;
    utterance.onerror = onFinish;
  }
  synthesis.cancel();
  synthesis.speak(utterance);
  return true;
}
