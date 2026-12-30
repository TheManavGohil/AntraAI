import { post } from "../api";

export async function connectVoice(
  lessonId,
  {
    onStatus,
    onTranscript,
    onBoard,
    onError,
    onCaption,
    signal,
    session,
    history = [],
  },
) {
  if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection)
    throw new Error(
      "Voice needs a browser with microphone support on HTTPS or localhost.",
    );
  const pc = new RTCPeerConnection();
  const audio = new Audio();
  audio.autoplay = true;
  let stream, channel, readyResolve, readyReject, connectionTimer;
  let closed = false,
    paused = false,
    muted = false;
  let responseActive = false,
    outputPlaying = false,
    responseQueued = false,
    toolsPending = 0;
  let caption = "";
  const ready = new Promise((resolve, reject) => {
    readyResolve = resolve;
    readyReject = reject;
  });
  // A connection may fail while the SDP request is still pending.
  ready.catch(() => {});
  const send = (event) => {
    if (!closed && channel?.readyState === "open") {
      channel.send(JSON.stringify(event));
      return true;
    }
    return false;
  };
  function respond() {
    responseQueued = true;
    if (!responseActive && !toolsPending && !paused && !closed) {
      responseQueued = false;
      responseActive = send({ type: "response.create" });
    }
  }
  function stopResponse() {
    responseQueued = false;
    if (responseActive) send({ type: "response.cancel" });
    if (responseActive || outputPlaying)
      send({ type: "output_audio_buffer.clear" });
    outputPlaying = false;
  }
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(connectionTimer);
    signal?.removeEventListener("abort", close);
    readyReject(new Error("Voice connection closed."));
    stream?.getTracks().forEach((t) => t.stop());
    channel?.close();
    pc.close();
    audio.pause();
    audio.srcObject = null;
    onStatus("disconnected");
  }
  signal?.addEventListener("abort", close, { once: true });
  if (signal?.aborted) close();
  onStatus(closed ? "disconnected" : "connecting");
  try {
    if (closed) throw new Error("Voice connection cancelled.");
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (closed) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error("Voice connection cancelled.");
    }
    const { value } = session;
    if (closed) throw new Error("Voice connection cancelled.");
    pc.ontrack = (e) => {
      audio.srcObject = e.streams[0];
      audio
        .play()
        .catch(() =>
          onError("Click a class control to enable audio playback."),
        );
    };
    stream.getTracks().forEach((t) => pc.addTrack(t, stream));
    channel = pc.createDataChannel("oai-events");
    channel.onopen = () => {
      if (closed) return;
      clearTimeout(connectionTimer);
      for (const turn of history.slice(-16)) {
        send({
          type: "conversation.item.create",
          item: {
            type: "message",
            role: turn.role,
            content: [
              {
                type: turn.role === "assistant" ? "output_text" : "input_text",
                text: turn.content,
              },
            ],
          },
        });
      }
      onStatus("listening");
      readyResolve();
      // Keep the tutor instructions configured by the server for this response.
      respond();
    };
    channel.onclose = () => close();
    channel.onerror = () => {
      onError("Voice data connection failed. Reconnect or type your question.");
      close();
    };
    channel.onmessage = async ({ data }) => {
      if (closed) return;
      try {
        const e = JSON.parse(data);
        if (e.type === "response.created") {
          responseActive = true;
          caption = "";
        }
        if (e.type === "response.output_audio_transcript.delta") {
          caption += e.delta || "";
          onCaption?.(caption);
        }
        if (e.type === "input_audio_buffer.speech_started")
          onStatus("listening");
        if (e.type === "output_audio_buffer.started") outputPlaying = true;
        if (
          [
            "output_audio_buffer.stopped",
            "output_audio_buffer.cleared",
          ].includes(e.type)
        ) {
          outputPlaying = false;
          onStatus("listening");
        }
        if (
          e.type === "response.output_audio.delta" ||
          e.type === "response.output_audio_transcript.delta"
        )
          onStatus("speaking");
        if (e.type === "response.done") {
          responseActive = false;
          if (!outputPlaying) onStatus("listening");
          if (e.response?.status === "failed")
            onError(
              "The voice tutor could not respond. Reconnect or type your question.",
            );
          if (responseQueued && !toolsPending) respond();
        }
        if (e.type === "error")
          onError(e.error?.message || "Voice session error.");
        if (e.type === "conversation.item.input_audio_transcription.failed")
          onError(
            "Your speech could not be transcribed. Please try again or type your question.",
          );
        if (
          [
            "conversation.item.input_audio_transcription.completed",
            "response.output_audio_transcript.done",
          ].includes(e.type)
        ) {
          const role = e.type.startsWith("conversation.")
            ? "user"
            : "assistant";
          if (e.transcript?.trim()) {
            await post("/lessons/" + lessonId + "/voice-turn", {
              role,
              content: e.transcript,
            });
            if (!closed) onTranscript(role, e.transcript);
          }
        }
        if (
          e.type === "response.function_call_arguments.done" &&
          e.name === "update_whiteboard"
        ) {
          toolsPending++;
          let output =
            "Whiteboard updated. Continue explaining this step without another tool call.";
          try {
            const board = JSON.parse(e.arguments);
            await post("/lessons/" + lessonId + "/voice-turn", {
              role: "assistant",
              content: board.summary || board.title,
              board,
            });
            if (!closed) onBoard(board);
          } catch (error) {
            output =
              "Whiteboard could not be saved. Explain the concept aloud without another tool call.";
            if (!closed)
              onError("Could not save the whiteboard: " + error.message);
          } finally {
            toolsPending--;
          }
          send({
            type: "conversation.item.create",
            item: { type: "function_call_output", call_id: e.call_id, output },
          });
          // Wait until response.done before asking for the spoken continuation.
          respond();
        }
      } catch (error) {
        if (!closed) onError("Could not save voice progress: " + error.message);
      }
    };
    pc.onconnectionstatechange = () => {
      if (!closed && ["failed", "disconnected"].includes(pc.connectionState)) {
        onError("Voice connection lost. Reconnect or type your question.");
        close();
      }
    };
    connectionTimer = setTimeout(() => {
      onError("Voice connection timed out. Check your network and try again.");
      close();
    }, 30000);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const response = await fetch("https://api.openai.com/v1/realtime/calls", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + value,
        "Content-Type": "application/sdp",
      },
      body: offer.sdp,
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(30000)])
        : AbortSignal.timeout(30000),
    });
    if (!response.ok)
      throw new Error(
        "Voice connection failed. Check that the configured Realtime model is available to your API project.",
      );
    if (closed) throw new Error("Voice connection cancelled.");
    await pc.setRemoteDescription({
      type: "answer",
      sdp: await response.text(),
    });
    await ready;
    return {
      resumeAudio: () => audio.play(),
      close,
      isConnected: () => !closed && channel?.readyState === "open",
      mute(value) {
        muted = value;
        audio.muted = muted || paused;
      },
      pause(value) {
        paused = value;
        stream.getAudioTracks().forEach((t) => (t.enabled = !paused));
        audio.muted = paused || muted;
        if (paused) stopResponse();
        else if (responseQueued) respond();
      },
      interrupt() {
        stopResponse();
        onStatus("listening");
      },
      say(text) {
        stopResponse();
        send({
          type: "conversation.item.create",
          item: {
            type: "message",
            role: "user",
            content: [{ type: "input_text", text }],
          },
        });
        respond();
      },
    };
  } catch (e) {
    close();
    throw e;
  }
}
