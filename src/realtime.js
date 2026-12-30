import { api } from "./api";

export async function connectVoice(lessonId, options) {
  options.onStatus("connecting");
  // Unlock Web Audio inside the user's click, before credentials or adapter
  // imports cross a network boundary and lose transient user activation.
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  let playbackContext = options.playbackContext;
  const ownsPlaybackContext = !playbackContext;
  if (AudioContext && !playbackContext) {
    try {
      playbackContext = new AudioContext();
      Promise.resolve(playbackContext.resume()).catch(() => {});
    } catch {}
  }
  try {
    const session = await api(`/lessons/${lessonId}/voice`, {
      method: "POST",
      body: {},
      signal: options.signal,
    });
    if (options.signal?.aborted)
      throw new DOMException("Voice connection cancelled.", "AbortError");
    const provider = session.provider || "openai";
    const adapter =
      provider === "grounded"
        ? await import("./voice/grounded")
        : provider === "gemini"
          ? await import("./voice/gemini")
          : provider === "openai"
            ? await import("./voice/openai")
            : null;
    if (!adapter)
      throw new Error("The selected voice provider is unsupported.");
    if (!["gemini", "grounded"].includes(provider)) {
      await playbackContext?.close().catch(() => {});
      playbackContext = null;
    }
    return await adapter.connectVoice(lessonId, {
      ...options,
      session,
      playbackContext,
      ownsPlaybackContext,
    });
  } catch (error) {
    if (ownsPlaybackContext) await playbackContext?.close().catch(() => {});
    options.onStatus("disconnected");
    throw error;
  }
}
