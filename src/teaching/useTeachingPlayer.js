import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { sequenceFor, paginateText } from "../../shared/teaching.mjs";
import { narrate } from "./narration";
import { prefetchSceneSpeech } from "../voice/speech";

const initial = {
  index: 0,
  teachingIndex: 0,
  mode: "paused",
  fraction: 0,
  elapsed: 0,
  review: false,
};
export function useTeachingPlayer({
  lessonId,
  tutor,
  language,
  contextRef,
  mutedRef,
  onCaption,
  onNotice,
  onError,
  onSpeaking,
  persist = true,
}) {
  const [view, setView] = useState(initial),
    [sequence, setSequence] = useState(null),
    [answers, setAnswers] = useState({});
  const [preferences, setPreferences] = useState({
    pace: "normal",
    interests: "",
    reducedMotion: false,
  });
  const options = useRef();
  options.current = {
    tutor,
    language,
    onCaption,
    onNotice,
    onError,
    onSpeaking,
    preferences,
  };
  const state = useRef({
    ...initial,
    sequence: null,
    turnId: null,
    generation: 0,
    revision: 0,
    gate: null,
    paused: false,
    saveQueue: Promise.resolve(),
    blockedSave: false,
  });
  const emit = (patch) => {
    Object.assign(state.current, patch);
    setView((v) => ({ ...v, ...patch }));
  };
  function stop() {
    const s = state.current;
    s.generation++;
    s.running = false;
    s.abort?.abort();
    s.gate?.();
    s.gate = null;
    window.speechSynthesis?.cancel();
    options.current.onSpeaking(false);
  }
  function save() {
    const s = state.current;
    if (!persist || s.sequence?.version !== 1 || !s.turnId || s.blockedSave)
      return;
    const payload = {
      turnId: s.turnId,
      sceneId: s.sequence.scenes[s.teachingIndex]?.id,
      reviewSceneId: s.review ? s.sequence.scenes[s.index]?.id : null,
      elapsed: Math.min(600, s.elapsed || 0),
      parameters: s.parameters?.[s.sequence.scenes[s.teachingIndex]?.id],
    };
    s.saveQueue = s.saveQueue
      .catch(() => {})
      .then(async () => {
        if (s.blockedSave) return;
        try {
          const r = await api(`/lessons/${lessonId}/progress`, {
            method: "PUT",
            body: { ...payload, revision: s.revision },
          });
          s.revision = r.revision;
        } catch (error) {
          if (/another tab/.test(error.message)) {
            s.blockedSave = true;
            pause();
          }
          options.current.onNotice(
            "Progress could not be saved. " + error.message,
          );
        }
      });
  }
  function pause() {
    const s = state.current;
    if (!s.sequence) return;
    s.paused = true;
    contextRef.current?.suspend().catch(() => {});
    window.speechSynthesis?.pause();
    options.current.onSpeaking(false);
    emit({ mode: "paused" });
    save();
  }
  async function waitReady(signal) {
    while (state.current.paused && !signal.aborted)
      await new Promise((resolve) => {
        state.current.gate = resolve;
        signal.addEventListener("abort", resolve, { once: true });
      });
    if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
  }
  async function run(
    start = state.current.teachingIndex,
    offset = state.current.elapsed,
    reviewOnly = false,
  ) {
    stop();
    const s = state.current;
    if (!s.sequence) return;
    s.paused = false;
    s.gate?.();
    s.gate = null;
    const generation = s.generation;
    const cursor = { index: s.teachingIndex, elapsed: s.elapsed };
    s.running = true;
    const controller = new AbortController();
    s.abort = controller;
    try {
      for (let i = start; i < s.sequence.scenes.length; i++) {
        if (controller.signal.aborted || generation !== s.generation) return;
        const scene = s.sequence.scenes[i];
        emit({
          index: i,
          teachingIndex: reviewOnly ? cursor.index : i,
          mode: "preparing",
          fraction: 0,
          elapsed: reviewOnly ? cursor.elapsed : i === start ? offset : 0,
          review: reviewOnly,
        });
        options.current.onCaption(scene.narration);
        save();
        if (mutedRef.current) {
          emit({
            mode: scene.interaction ? "question" : "paused",
            fraction: 1,
          });
          s.paused = true;
          save();
          return;
        }
        await narrate({
          lessonId,
          turnId: s.turnId,
          scene,
          version: s.sequence.version,
          contextRef,
          signal: controller.signal,
          offset: i === start ? offset : 0,
          waitReady: () => waitReady(controller.signal),
          pace: options.current.preferences.pace,
          tutor: options.current.tutor,
          language: options.current.language,
          onNotice: options.current.onNotice,
          onStart: () => {
            if (generation !== s.generation) return;
            emit({ mode: s.paused ? "paused" : "playing" });
            options.current.onSpeaking(true);
            options.current.onNotice("");
            const next = s.sequence.scenes[i + 1];
            if (
              next &&
              s.sequence.version === 1 &&
              !scene.interaction &&
              !reviewOnly
            )
              prefetchSceneSpeech(lessonId, s.turnId, next.id).catch(() => {});
          },
          onProgress: (elapsed, total) => {
            if (generation !== s.generation || controller.signal.aborted)
              return;
            emit({
              ...(reviewOnly ? {} : { elapsed }),
              fraction: total ? elapsed / total : 1,
            });
            const captions = paginateText(scene.narration, 125);
            options.current.onCaption(
              captions[
                Math.min(
                  captions.length - 1,
                  Math.floor((total ? elapsed / total : 0) * captions.length),
                )
              ] || scene.narration,
            );
          },
        });
        if (controller.signal.aborted || generation !== s.generation) return;
        options.current.onSpeaking(false);
        emit({ fraction: 1 });
        save();
        if (reviewOnly) {
          emit({
            teachingIndex: cursor.index,
            elapsed: cursor.elapsed,
            review: true,
            mode: "review",
            fraction: 1,
          });
          save();
          return;
        }
        if (scene.interaction) {
          emit({ mode: "question" });
          save();
          return;
        }
      }
      emit({ mode: "complete", fraction: 1 });
      save();
    } catch (error) {
      if (controller.signal.aborted || generation !== s.generation) return;
      options.current.onSpeaking(false);
      emit({ mode: "paused", fraction: 1 });
      s.paused = true;
      options.current.onNotice(
        "Audio stopped. Read this scene or press Replay step to retry.",
      );
    } finally {
      if (generation === s.generation) s.running = false;
    }
  }
  async function present(turn, { auto = false, progress = null } = {}) {
    stop();
    const s = state.current;
    s.sequence = sequenceFor(turn.board, turn.content || turn.speech);
    s.turnId = turn.id || turn.turnId;
    s.parameters = {};
    if (progress?.parameters) {
      try {
        s.parameters[progress.scene_id] =
          typeof progress.parameters === "string"
            ? JSON.parse(progress.parameters)
            : progress.parameters;
      } catch {}
    }
    setSequence(s.sequence);
    const index = Math.max(
      0,
      s.sequence.scenes.findIndex((scene) => scene.id === progress?.scene_id),
    );
    const reviewIndex = progress?.review_scene_id
      ? s.sequence.scenes.findIndex(
          (scene) => scene.id === progress.review_scene_id,
        )
      : -1;
    emit({
      ...initial,
      index: reviewIndex >= 0 ? reviewIndex : index,
      teachingIndex: index,
      fraction: auto ? 0 : 1,
      elapsed: progress?.elapsed || 0,
      review: reviewIndex >= 0,
    });
    s.paused = !auto;
    options.current.onCaption(s.sequence.scenes[index]?.narration || "");
    if (auto) return run(index, progress?.elapsed || 0);
  }
  function review(index) {
    const s = state.current;
    if (!s.sequence) return;
    stop();
    s.paused = true;
    emit({
      index: Math.max(0, Math.min(index, s.sequence.scenes.length - 1)),
      mode: "review",
      review: true,
      fraction: 1,
    });
    save();
  }
  async function resume() {
    const s = state.current;
    if (s.review) {
      emit({ index: s.teachingIndex, review: false });
      return run(s.teachingIndex, s.elapsed);
    }
    if (s.paused && s.abort && !s.abort.signal.aborted && s.gate) {
      s.paused = false;
      emit({ mode: "preparing" });
      s.gate();
      s.gate = null;
      return;
    }
    if (
      s.paused &&
      s.running &&
      s.abort &&
      !s.abort.signal.aborted &&
      s.mode === "paused"
    ) {
      s.paused = false;
      await contextRef.current?.resume();
      speechSynthesis?.resume();
      options.current.onSpeaking(true);
      emit({ mode: "playing" });
      return;
    }
    return run(s.teachingIndex, s.mode === "complete" ? 0 : s.elapsed);
  }
  function next() {
    const s = state.current;
    const index = s.index + 1;
    if (index >= s.sequence.scenes.length) return;
    if (s.review) {
      review(index);
      return;
    }
    run(index, 0);
  }
  function replay() {
    const s = state.current;
    return run(s.index, 0, s.review);
  }
  function reveal() {
    stop();
    state.current.paused = true;
    emit({ mode: "paused", fraction: 1 });
    save();
  }
  function context(objectId) {
    const s = state.current;
    return s.sequence?.version === 1 && s.turnId
      ? {
          turnId: s.turnId,
          sceneId: s.sequence.scenes[s.index]?.id,
          ...(objectId ? { objectId } : {}),
          parameters: s.parameters?.[s.sequence.scenes[s.index]?.id],
        }
      : undefined;
  }
  async function answer(choice) {
    const s = state.current,
      scene = s.sequence.scenes[s.index],
      turnId = s.turnId;
    if (s.sequence.version !== 1) return null;
    pause();
    stop();
    const generation = s.generation;
    const result = await api(`/lessons/${lessonId}/scene-answer`, {
      method: "POST",
      body: {
        turnId,
        sceneId: scene.id,
        choice,
        submissionId: crypto.randomUUID(),
      },
    });
    setAnswers((prev) => ({ ...prev, [`${turnId}:${scene.id}`]: result }));
    if (generation !== s.generation) return result;
    emit({ mode: "question", fraction: 1 });
    if (!mutedRef.current) {
      const controller = new AbortController();
      s.abort = controller;
      s.running = true;
      s.paused = false;
      options.current.onCaption(result.feedback);
      try {
        await narrate({
          lessonId,
          turnId,
          scene: { ...scene, narration: result.feedback },
          feedback: true,
          contextRef,
          signal: controller.signal,
          waitReady: () => waitReady(controller.signal),
          onStart: () => options.current.onSpeaking(true),
          onProgress: () => {},
          onNotice: options.current.onNotice,
          tutor: options.current.tutor,
          language: options.current.language,
          pace: options.current.preferences.pace,
          offset: 0,
        });
      } catch (error) {
        if (!controller.signal.aborted)
          options.current.onNotice(
            "Read the feedback below, or ask your teacher to explain another way.",
          );
      } finally {
        if (generation === s.generation) {
          s.running = false;
          options.current.onSpeaking(false);
          emit({ mode: "question" });
        }
      }
    }
    return result;
  }
  async function init(data) {
    state.current.revision = data.progress?.revision || 0;
    setPreferences(data.preferences);
    setAnswers(
      Object.fromEntries(
        data.attempts.map((a) => [`${a.turn_id}:${a.scene_id}`, a.result]),
      ),
    );
  }
  async function updatePreferences(value) {
    const p = await api("/teaching/preferences", {
      method: "PUT",
      body: value,
    });
    setPreferences(p);
    return p;
  }
  async function resetPreferences() {
    const p = await api("/teaching/preferences", { method: "DELETE" });
    setPreferences(p);
  }
  useEffect(() => {
    const timer = setInterval(() => {
      const s = state.current;
      if (s.running && !s.paused && !s.review) save();
    }, 4000);
    const hidden = () => {
      if (document.hidden) pause();
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", hidden);
      save();
      stop();
    };
  }, [lessonId]);
  return {
    view,
    sequence,
    answers,
    preferences,
    present,
    init,
    pause,
    resume,
    next,
    review,
    replay,
    reveal,
    stop,
    context,
    setParameters(parameters) {
      const s = state.current;
      s.parameters ||= {};
      s.parameters[s.sequence.scenes[s.index].id] = parameters;
    },
    getParameters() {
      const s = state.current;
      return s.parameters?.[s.sequence.scenes[s.index]?.id];
    },
    answer,
    updatePreferences,
    resetPreferences,
    turnId: state.current.turnId,
    save,
    cursor() {
      const s = state.current;
      return {
        turnId: s.turnId,
        sceneId: s.sequence?.scenes[s.teachingIndex]?.id,
        reviewSceneId: s.review ? s.sequence.scenes[s.index]?.id : null,
        elapsed: s.elapsed || 0,
        parameters: s.parameters?.[s.sequence?.scenes[s.index]?.id],
      };
    },
    restoreParameters(sceneId, parameters) {
      if (parameters) {
        state.current.parameters ||= {};
        state.current.parameters[sceneId] = parameters;
      }
    },
  };
}
