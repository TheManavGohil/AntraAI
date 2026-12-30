export async function resumeAudio(context, { signal, timeoutMs = 4000 } = {}) {
  if (signal?.aborted)
    throw new DOMException("Playback cancelled.", "AbortError");
  if (context.state === "running") return;
  await new Promise((resolve, reject) => {
    let timer;
    const finish = (error) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", aborted);
      error ? reject(error) : resolve();
    };
    const aborted = () =>
      finish(new DOMException("Playback cancelled.", "AbortError"));
    signal?.addEventListener("abort", aborted, { once: true });
    timer = setTimeout(
      () =>
        finish(
          new Error(
            "Your browser blocked audio. Press Play tutor audio to enable it, then reconnect if needed.",
          ),
        ),
      timeoutMs,
    );
    try {
      Promise.resolve(context.resume()).then(() => finish(), finish);
    } catch (error) {
      finish(error);
    }
  });
  if (context.state && context.state !== "running")
    throw new Error(
      "Audio is suspended. Press Play tutor audio to enable playback.",
    );
}
