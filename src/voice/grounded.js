import { api, post } from "../api";
import { playTurnSpeech } from "./speech";
import { resumeAudio } from "./playback.mjs";

// The microphone supplies questions only. All teacher content comes from the
// same retrieval, verification and persistence endpoint as typed questions.
export async function connectVoice(
  lessonId,
  {
    session,
    signal,
    playbackContext: context,
    onStatus,
    onError,
    onAnswer,
    onTeach,
    onHalt,
    getSceneContext,
    beforeAsk,
    ownsPlaybackContext = true,
    onCaption,
    history = [],
    autoStart = true,
  },
) {
  let closed = false,
    paused = false,
    muted = false,
    working = false,
    teacherPlayback = false,
    recognition,
    stream,
    recorder,
    analyser,
    input,
    meter;
  let playback,
    request,
    task = Promise.resolve(),
    restart,
    generation = 0;
  const Recognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;
  const locale =
    session.language === "Marathi"
      ? "mr-IN"
      : session.language === "English"
        ? "en-IN"
        : "hi-IN";
  const status = (value) => {
    if (!closed) onStatus(value);
  };
  function halt() {
    onHalt?.();
    playback?.abort();
    window.speechSynthesis?.cancel();
  }
  function stopInput() {
    clearTimeout(restart);
    recognition?.abort();
    if (recorder?.state === "recording") recorder.stop();
  }
  function close() {
    if (closed) return;
    closed = true;
    generation++;
    clearInterval(meter);
    stopInput();
    halt();
    request?.abort();
    stream?.getTracks().forEach((t) => t.stop());
    input?.disconnect();
    analyser?.disconnect();
    if (ownsPlaybackContext) context?.close().catch(() => {});
    signal?.removeEventListener("abort", close);
    onStatus("disconnected");
  }
  function listenSoon() {
    clearTimeout(restart);
    if (!closed && !paused && !working && !teacherPlayback)
      restart = setTimeout(listen, 400);
  }
  async function say(message) {
    if (closed || paused || !message.trim()) return;
    if (working && (onTeach || (playback && !playback.signal.aborted))) {
      halt();
      await task;
    }
    if (working) {
      onError(
        "Your teacher is checking the previous question. Please wait a moment.",
      );
      return;
    }
    working = true;
    generation++;
    stopInput();
    halt();
    status("thinking");
    onCaption?.("Checking your textbook…");
    const current = generation;
    request = new AbortController();
    task = (async () => {
      try {
        await beforeAsk?.();
        const result = await api(`/lessons/${lessonId}/turn`, {
          method: "POST",
          body: { message, sceneContext: getSceneContext?.() },
          signal: request.signal,
        });
        if (closed || current !== generation) return;
        onAnswer?.(result, message);
        onCaption?.(result.speech);
        if (onTeach) {
          status("speaking");
          await onTeach(result);
        } else if (!muted && !paused) {
          playback = new AbortController();
          try {
            await playTurnSpeech(lessonId, result.turnId, {
              context,
              signal: playback.signal,
              onStart: () => status("speaking"),
            });
          } catch (error) {
            if (error.name !== "AbortError")
              onError(
                "Teacher audio could not play: " +
                  error.message +
                  " Use Play tutor audio to retry.",
              );
          }
        }
      } catch (error) {
        if (!closed && error.name !== "AbortError") onError(error.message);
      } finally {
        working = false;
        if (!closed) {
          status(paused ? "paused" : "listening");
          listenSoon();
        }
      }
    })();
    return task;
  }
  function listen() {
    if (closed || paused || working || teacherPlayback) return;
    if (Recognition) {
      recognition = new Recognition();
      recognition.lang = locale;
      recognition.interimResults = true;
      let final = "";
      recognition.onresult = (event) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const text = event.results[i][0].transcript;
          if (event.results[i].isFinal) final += text;
          else interim += text;
        }
        onCaption?.(final || interim);
      };
      recognition.onend = () => {
        if (final.trim() && !paused && !closed && !working) say(final.trim());
        else listenSoon();
      };
      recognition.onerror = (event) => {
        if (
          ["not-allowed", "service-not-allowed", "audio-capture"].includes(
            event.error,
          )
        ) {
          onError(
            "Microphone permission or speech recognition is unavailable. Allow microphone access and reconnect, or type your question.",
          );
          close();
        } else if (!["aborted", "no-speech"].includes(event.error)) {
          onError(
            "Speech recognition stopped. Reconnect or type your question.",
          );
          close();
        }
      };
      try {
        recognition.start();
        status("listening");
      } catch {
        listenSoon();
      }
    } else recordQuestion();
  }
  function recordQuestion() {
    if (
      closed ||
      paused ||
      working ||
      teacherPlayback ||
      recorder?.state === "recording"
    )
      return;
    const type = [
      "audio/webm;codecs=opus",
      "audio/mp4",
      "audio/ogg;codecs=opus",
    ].find((t) => MediaRecorder.isTypeSupported(t));
    recorder = new MediaRecorder(stream, type ? { mimeType: type } : {});
    let chunks = [],
      heard = false,
      lastVoice = 0,
      start = Date.now(),
      size = 0;
    const samples = new Float32Array(analyser.fftSize);
    recorder.ondataavailable = (e) => {
      if (e.data.size) {
        chunks.push(e.data);
        size += e.data.size;
      }
    };
    recorder.onstop = async () => {
      clearInterval(meter);
      if (closed || paused || working || teacherPlayback || !heard) {
        listenSoon();
        return;
      }
      working = true;
      status("thinking");
      request = new AbortController();
      try {
        const audio = new Blob(chunks, { type: recorder.mimeType });
        if (audio.size > 2 * 1024 * 1024)
          throw new Error("Please ask a shorter question.");
        const response = await fetch(`/api/lessons/${lessonId}/transcribe`, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": audio.type },
          body: audio,
          signal: request.signal,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        working = false;
        if (result.text && !closed && !paused) await say(result.text);
      } catch (error) {
        if (!closed && error.name !== "AbortError") onError(error.message);
      } finally {
        working = false;
        listenSoon();
      }
    };
    recorder.start(250);
    status("listening");
    meter = setInterval(() => {
      if (closed || paused || working || teacherPlayback) return;
      analyser.getFloatTimeDomainData(samples);
      const rms = Math.sqrt(
          samples.reduce((n, v) => n + v * v, 0) / samples.length,
        ),
        now = Date.now();
      if (rms > 0.025) {
        heard = true;
        lastVoice = now;
      }
      if (
        (heard && now - lastVoice > 1300) ||
        now - start > 20000 ||
        size > 1500000
      ) {
        if (recorder.state === "recording") recorder.stop();
        clearInterval(meter);
      }
    }, 100);
  }
  try {
    signal?.addEventListener("abort", close, { once: true });
    if (signal?.aborted) throw new DOMException("Cancelled.", "AbortError");
    await resumeAudio(context, { signal });
    // Request permission inside connection setup, including the recognition path.
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    if (closed) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error("Voice connection cancelled.");
    }
    if (!Recognition) {
      if (!window.MediaRecorder)
        throw new Error(
          "Microphone recording is unavailable. Type your question in this browser.",
        );
      input = context.createMediaStreamSource(stream);
      analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      input.connect(analyser);
    }
    status("listening");
    const connection = {
      close,
      setTeacherPlayback(active) {
        teacherPlayback = active;
        if (active) stopInput();
        else listenSoon();
      },
      isConnected: () => !closed,
      flush: () => task,
      resumeAudio: () => resumeAudio(context, { signal }),
      say,
      async replay(turnId) {
        halt();
        if (working) await task;
        if (closed || paused) return;
        working = true;
        stopInput();
        playback = new AbortController();
        try {
          await playTurnSpeech(lessonId, turnId, {
            context,
            signal: playback.signal,
            onStart: () => status("speaking"),
          });
        } catch (error) {
          if (error.name !== "AbortError") onError(error.message);
        } finally {
          working = false;
          status("listening");
          listenSoon();
        }
      },
      interrupt() {
        halt();
        status("listening");
      },
      mute(value) {
        muted = value;
        if (value) halt();
      },
      pause(value) {
        paused = value;
        stream?.getAudioTracks().forEach((t) => {
          t.enabled = !value;
        });
        if (value) {
          stopInput();
          if (!onTeach) halt();
          status("paused");
        } else listenSoon();
      },
    };
    if (autoStart && !history.some((t) => t.role === "assistant"))
      setTimeout(() => {
        if (!closed)
          say("Start the lesson. Introduce the first concept in this chapter.");
      }, 0);
    else listenSoon();
    return connection;
  } catch (error) {
    close();
    throw error;
  }
}
