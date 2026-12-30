import { post } from "../api";
import { resumeAudio } from "./playback.mjs";

export function primeAudio() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) throw new Error("This browser cannot play teacher audio.");
  const context = new Audio();
  Promise.resolve(context.resume()).catch(() => {});
  return context;
}
export async function playTurnSpeech(lessonId, turnId, options = {}) {
  return playSavedSpeech(`/lessons/${lessonId}/speech`, { turnId }, options);
}
export async function playSceneSpeech(lessonId, turnId, sceneId, options = {}) {
  return playSavedSpeech(
    `/lessons/${lessonId}/scene-speech`,
    { turnId, sceneId, kind: options.feedback ? "feedback" : "narration" },
    options,
  );
}
const preparedAudio = new Map();
export function prefetchSceneSpeech(lessonId, turnId, sceneId) {
  return savedAudio(`/lessons/${lessonId}/scene-speech`, {
    turnId,
    sceneId,
    kind: "narration",
  });
}
function savedAudio(endpoint, body, signal) {
  if (body.kind !== "narration") return post(endpoint, body, { signal });
  const key = JSON.stringify([endpoint, body]);
  if (!preparedAudio.has(key)) {
    const promise = post(endpoint, body).catch((e) => {
      preparedAudio.delete(key);
      throw e;
    });
    preparedAudio.set(key, promise);
    while (preparedAudio.size > 8)
      preparedAudio.delete(preparedAudio.keys().next().value);
  }
  return preparedAudio.get(key);
}
async function playSavedSpeech(
  endpoint,
  body,
  {
    context,
    signal,
    onStart,
    onProgress,
    waitReady,
    offset = 0,
    rate = 1,
  } = {},
) {
  await waitReady?.();
  await resumeAudio(context, { signal });
  const audio = await savedAudio(endpoint, body, signal);
  if (signal?.aborted)
    throw new DOMException("Playback cancelled.", "AbortError");
  const bytes = Uint8Array.from(atob(audio.data), (c) => c.charCodeAt(0));
  let buffer;
  if (/audio\/(pcm|l16)/i.test(audio.mimeType)) {
    const pcm = new DataView(bytes.buffer),
      length = Math.floor(bytes.length / 2);
    buffer = context.createBuffer(
      1,
      length,
      Number(audio.mimeType.match(/rate=(\d+)/)?.[1]) || 24000,
    );
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < length; i++)
      samples[i] = pcm.getInt16(i * 2, true) / 32768;
  } else buffer = await context.decodeAudioData(bytes.buffer);
  if (signal?.aborted)
    throw new DOMException("Playback cancelled.", "AbortError");
  await waitReady?.();
  await resumeAudio(context, { signal });
  await new Promise((resolve, reject) => {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.connect(context.destination);
    const startOffset = Math.min(offset, Math.max(0, buffer.duration - 0.05));
    const startTime = context.currentTime;
    let frame;
    const progress = () => {
      onProgress?.(
        Math.min(
          buffer.duration,
          startOffset + (context.currentTime - startTime) * rate,
        ),
        buffer.duration,
      );
      frame = requestAnimationFrame(progress);
    };
    const cleanup = () => {
      cancelAnimationFrame(frame);
      signal?.removeEventListener("abort", abort);
      source.disconnect();
    };
    const abort = () => {
      try {
        source.stop();
      } catch {}
      cleanup();
      reject(new DOMException("Playback cancelled.", "AbortError"));
    };
    signal?.addEventListener("abort", abort, { once: true });
    source.onended = () => {
      cleanup();
      onProgress?.(buffer.duration, buffer.duration);
      resolve();
    };
    if (signal?.aborted) return abort();
    onStart?.(buffer.duration);
    source.start(0, startOffset);
    frame = requestAnimationFrame(progress);
  });
}
