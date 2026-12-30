import { post } from "../api";
import captureWorkletUrl from "./capture-worklet.js?url&no-inline";
import { createPCMEncoder, pcmToBase64, base64ToFloatPCM } from "./pcm";
import { resumeAudio } from "./playback.mjs";

export async function connectVoice(
  lessonId,
  {
    session,
    signal,
    history = [],
    onStatus,
    onTranscript,
    onBoard,
    onError,
    onCaption,
    playbackContext,
  },
) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio || !navigator.mediaDevices?.getUserMedia)
    throw new Error("Voice needs microphone support on HTTPS or localhost.");
  let stream,
    socket,
    capture,
    input,
    silent,
    output,
    timeout,
    readyResolve,
    readyReject;
  let context = playbackContext;
  let closed = false,
    connected = false,
    paused = false,
    muted = false,
    nextPlayback = 0;
  let inputText = "",
    outputText = "",
    inputTimer;
  let saves = Promise.resolve(),
    messages = Promise.resolve();
  const sources = new Set(),
    cancelledCalls = new Set();
  const ready = new Promise((resolve, reject) => {
    readyResolve = resolve;
    readyReject = reject;
  });
  ready.catch(() => {});
  const send = (message) => {
    if (!closed && socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
      return true;
    }
    return false;
  };
  function save(payload, callback) {
    saves = saves
      .then(async () => {
        await post(`/lessons/${lessonId}/voice-turn`, payload);
        if (!closed) callback?.();
      })
      .catch((error) => {
        if (!closed) onError("Could not save voice progress: " + error.message);
      });
    return saves;
  }
  function flushTranscript(role) {
    const text = (role === "user" ? inputText : outputText).trim();
    if (role === "user") {
      inputText = "";
      clearTimeout(inputTimer);
    } else outputText = "";
    if (text) save({ role, content: text }, () => onTranscript(role, text));
  }
  function stopAudio() {
    for (const source of sources) {
      try {
        source.stop();
      } catch {}
    }
    sources.clear();
    nextPlayback = context?.currentTime || 0;
  }
  function close() {
    if (closed) return;
    flushTranscript("user");
    flushTranscript("assistant");
    closed = true;
    connected = false;
    clearTimeout(timeout);
    clearTimeout(inputTimer);
    signal?.removeEventListener("abort", close);
    readyReject(new Error("Voice connection closed."));
    stream?.getTracks().forEach((track) => track.stop());
    capture?.disconnect();
    input?.disconnect();
    silent?.disconnect();
    stopAudio();
    output?.disconnect();
    context?.close().catch(() => {});
    if (socket && socket.readyState < 2) socket.close(1000);
    onStatus("disconnected");
  }
  signal?.addEventListener("abort", close, { once: true });
  if (signal?.aborted) close();
  function play(data, rate = 24000) {
    if (paused || closed) return;
    const samples = base64ToFloatPCM(data);
    if (!samples.length) return;
    if (context.state && context.state !== "running") {
      onError(
        "Audio playback is suspended. Press Play tutor audio to enable it.",
      );
    }
    if (nextPlayback - context.currentTime > 30) {
      stopAudio();
      onError("Audio playback fell behind. Raise your hand to continue.");
      return;
    }
    const buffer = context.createBuffer(1, samples.length, rate);
    buffer.copyToChannel(samples, 0);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(output);
    sources.add(source);
    source.onended = () => {
      sources.delete(source);
      if (!sources.size && !closed) onStatus("listening");
    };
    const start = Math.max(context.currentTime + 0.025, nextPlayback);
    source.start(start);
    nextPlayback = start + buffer.duration;
    onStatus("speaking");
  }
  async function handle(event) {
    if (closed) return;
    if (event.setupComplete) {
      connected = true;
      clearTimeout(timeout);
      onStatus("listening");
      readyResolve();
      send({
        clientContent: {
          turns: [
            ...history.slice(-16).map((t) => ({
              role: t.role === "assistant" ? "model" : "user",
              parts: [{ text: t.content }],
            })),
            {
              role: "user",
              parts: [
                {
                  text: "Continue our lesson from the conversation so far, or teach the first small step if this is a new class. Update the whiteboard and explain it aloud.",
                },
              ],
            },
          ],
          turnComplete: true,
        },
      });
    }
    if (event.error) {
      onError(
        "Gemini voice could not continue. Check model access and quota, then reconnect.",
      );
      close();
      return;
    }
    if (event.goAway)
      onError(
        "This voice session will end soon. Reconnect to continue; your lesson is saved.",
      );
    for (const id of event.toolCallCancellation?.ids || [])
      cancelledCalls.add(id);
    const content = event.serverContent;
    if (content) {
      if (content.interrupted) {
        stopAudio();
        flushTranscript("assistant");
        onStatus("listening");
      }
      if (content.inputTranscription?.text) {
        inputText += content.inputTranscription.text;
        clearTimeout(inputTimer);
        inputTimer = setTimeout(() => flushTranscript("user"), 1200);
      }
      if (content.outputTranscription?.text) {
        outputText += content.outputTranscription.text;
        if (!paused) onCaption?.(outputText);
      }
      for (const part of content.modelTurn?.parts || []) {
        if (
          part.inlineData?.data &&
          part.inlineData.mimeType?.startsWith("audio/pcm")
        ) {
          const rate = Number(
            part.inlineData.mimeType.match(/rate=(\d+)/)?.[1] || 24000,
          );
          play(part.inlineData.data, rate);
        }
      }
      if (content.turnComplete) {
        flushTranscript("user");
        flushTranscript("assistant");
        if (!sources.size) onStatus("listening");
      }
    }
    for (const call of event.toolCall?.functionCalls || []) {
      if (cancelledCalls.has(call.id)) continue;
      let response;
      if (call.name !== "update_whiteboard")
        response = { error: "Unsupported tool." };
      else {
        try {
          const board =
            typeof call.args === "string" ? JSON.parse(call.args) : call.args;
          // Save through the same schema and ownership checks as every other voice turn.
          await post(`/lessons/${lessonId}/voice-turn`, {
            role: "assistant",
            content: board.summary || board.title,
            board,
          });
          if (!closed && !cancelledCalls.has(call.id)) onBoard(board);
          response = {
            result:
              "Whiteboard updated. Explain this step aloud without another tool call.",
          };
        } catch (error) {
          response = {
            error: "Whiteboard could not be saved. Explain aloud instead.",
          };
          if (!closed)
            onError("Could not save the whiteboard: " + error.message);
        }
      }
      if (!cancelledCalls.has(call.id))
        send({
          toolResponse: {
            functionResponses: [{ id: call.id, name: call.name, response }],
          },
        });
    }
  }
  try {
    if (closed) throw new Error("Voice connection cancelled.");
    onStatus("connecting");
    context ||= new Audio();
    await resumeAudio(context, { signal });
    if (!context.audioWorklet)
      throw new Error(
        "This browser needs AudioWorklet support for continuous Gemini voice. You can still type questions.",
      );
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    if (closed) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error("Voice connection cancelled.");
    }
    await context.audioWorklet.addModule(captureWorkletUrl);
    if (closed) throw new Error("Voice connection cancelled.");
    output = context.createGain();
    output.connect(context.destination);
    input = context.createMediaStreamSource(stream);
    capture = new AudioWorkletNode(context, "pcm-capture");
    silent = context.createGain();
    silent.gain.value = 0;
    input.connect(capture);
    capture.connect(silent);
    silent.connect(context.destination);
    const encode = createPCMEncoder(context.sampleRate);
    capture.port.onmessage = ({ data }) => {
      if (closed || paused || !connected || socket.bufferedAmount > 256000)
        return;
      const bytes = encode(data);
      if (bytes.length)
        send({
          realtimeInput: {
            audio: {
              data: pcmToBase64(bytes),
              mimeType: "audio/pcm;rate=16000",
            },
          },
        });
    };
    socket = new WebSocket(
      "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=" +
        encodeURIComponent(session.value),
    );
    socket.onopen = () => send({ setup: session.setup });
    socket.onmessage = ({ data }) => {
      messages = messages
        .then(async () => {
          const text = typeof data === "string" ? data : await data.text();
          await handle(JSON.parse(text));
        })
        .catch(() => {
          if (!closed)
            onError(
              "Could not process a Gemini voice message. Reconnect to continue.",
            );
        });
    };
    socket.onerror = () => {
      if (!closed) {
        onError(
          "Gemini voice connection failed. Check your network or use text questions.",
        );
        close();
      }
    };
    socket.onclose = (event) => {
      if (!closed) {
        onError(
          `Gemini voice disconnected (${event.code}). Reconnect to continue; your lesson is saved.`,
        );
        close();
      }
    };
    timeout = setTimeout(() => {
      onError("Gemini voice connection timed out. Try reconnecting.");
      close();
    }, 30000);
    await ready;
    return {
      close,
      isConnected: () => connected && !closed,
      resumeAudio: () => resumeAudio(context, { signal }),
      flush: async () => {
        await messages;
        await saves;
      },
      mute(value) {
        muted = value;
        output.gain.value = muted || paused ? 0 : 1;
        if (!muted && !paused && context.state === "suspended")
          resumeAudio(context, { signal }).catch((e) => {
            if (!closed) onError(e.message);
          });
      },
      pause(value) {
        paused = value;
        stream.getAudioTracks().forEach((t) => {
          t.enabled = !paused;
        });
        output.gain.value = muted || paused ? 0 : 1;
        if (!paused && context.state === "suspended")
          resumeAudio(context, { signal }).catch((e) => {
            if (!closed) onError(e.message);
          });
        if (paused) {
          stopAudio();
          send({ realtimeInput: { audioStreamEnd: true } });
        }
      },
      interrupt() {
        stopAudio();
        flushTranscript("assistant");
        send({
          clientContent: {
            turns: [
              {
                role: "user",
                parts: [
                  {
                    text: "Pause your explanation and wait for my next question.",
                  },
                ],
              },
            ],
            turnComplete: false,
          },
        });
        onStatus("listening");
      },
      say(text) {
        stopAudio();
        flushTranscript("assistant");
        send({
          clientContent: {
            turns: [{ role: "user", parts: [{ text }] }],
            turnComplete: true,
          },
        });
      },
    };
  } catch (error) {
    close();
    throw error;
  }
}
