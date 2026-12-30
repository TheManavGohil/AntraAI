import { playSceneSpeech, playTurnSpeech, primeAudio } from "../voice/speech";
import {
  loadBrowserVoices,
  selectBrowserVoice,
  speechLocale,
} from "../voice/browser.mjs";

export async function narrate({
  lessonId,
  turnId,
  scene,
  version,
  contextRef,
  signal,
  waitReady,
  onProgress,
  onStart,
  onNotice,
  tutor,
  language,
  pace,
  offset,
  feedback = false,
}) {
  contextRef.current ||= primeAudio();
  const rate = { calm: 0.85, normal: 1, brisk: 1.15 }[pace] || 1;
  try {
    const play = (opts) => playSceneSpeech(lessonId, turnId, scene.id, opts);
    await play({
      feedback,
      context: contextRef.current,
      signal,
      waitReady,
      onProgress,
      onStart,
      rate,
      offset,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    if (!window.speechSynthesis) throw error;
    onNotice("Cloud audio unavailable. Using your device voice for this step.");
    const voices = await loadBrowserVoices(speechSynthesis, { signal });
    await waitReady();
    if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
    const locale = speechLocale(scene.narration, language),
      voice = selectBrowserVoice(voices, locale, tutor?.voice);
    await new Promise((resolve, reject) => {
      const utterance = new SpeechSynthesisUtterance(scene.narration);
      utterance.lang = locale;
      if (voice) utterance.voice = voice;
      utterance.rate = (tutor?.voice?.rate || 0.95) * rate;
      utterance.pitch = tutor?.voice?.pitch || 1;
      const abort = () => {
        speechSynthesis.cancel();
        reject(new DOMException("Cancelled", "AbortError"));
      };
      const clean = () => signal.removeEventListener("abort", abort);
      signal.addEventListener("abort", abort, { once: true });
      utterance.onstart = () => {
        onStart();
        onProgress(0, 1);
      };
      // Browser boundaries vary by device; reveal a complete scene on completion.
      utterance.onend = () => {
        clean();
        onProgress(1, 1);
        resolve();
      };
      utterance.onerror = (event) => {
        clean();
        reject(new Error(event.error || "Device audio failed"));
      };
      speechSynthesis.resume();
      speechSynthesis.speak(utterance);
    });
  }
}
