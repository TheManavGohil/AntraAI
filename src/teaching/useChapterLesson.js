import { useEffect, useRef, useState } from "react";
import { api, post } from "../api";

export function useChapterLesson({ lessonId, onTurn, onError, onPause }) {
  const [chapter, setChapter] = useState(null),
    [preparing, setPreparing] = useState(false),
    [target, setTarget] = useState(null);
  const options = useRef();
  options.current = { onTurn, onError, onPause };
  const pending = useRef(false),
    alive = useRef(true);
  const prefetched = useRef(new Set());
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, [lessonId]);
  async function select(topicId) {
    if (pending.current) return;
    options.current.onPause();
    setPreparing(true);
    setTarget(topicId);
    pending.current = true;
    try {
      const result = await post(
        `/lessons/${lessonId}/chapter/topics/${topicId}`,
        {},
      );
      if (!alive.current) return;
      setChapter(result.chapter);
      if (!result.preparing) {
        setTarget(null);
        setPreparing(false);
        options.current.onTurn(result.turn, true, result.progress);
      }
    } catch (e) {
      if (alive.current) {
        setPreparing(false);
        setTarget(null);
        options.current.onError(e.message);
      }
    } finally {
      pending.current = false;
    }
  }
  async function begin() {
    setPreparing(true);
    options.current.onPause();
    try {
      const result = await post(`/lessons/${lessonId}/chapter`, {});
      if (alive.current) setChapter(result.chapter);
    } catch (e) {
      if (alive.current) {
        setPreparing(false);
        options.current.onError(e.message);
      }
    }
  }
  useEffect(() => {
    if (!chapter?.currentTopicId || chapter.doubt || preparing) return;
    const current = chapter.currentTopicId,
      index = chapter.topics.findIndex((t) => t.id === current),
      next = chapter.topics[index + 1];
    if (!next || next.status !== "pending" || prefetched.current.has(next.id))
      return;
    prefetched.current.add(next.id);
    post(`/lessons/${lessonId}/chapter/prefetch`, {})
      .then((r) => {
        if (alive.current && r.chapter)
          setChapter((previous) =>
            previous?.currentTopicId === current ? r.chapter : previous,
          );
      })
      .catch(() => {}); // A failed prefetch never interrupts the current explanation.
  }, [chapter?.currentTopicId, preparing]);
  useEffect(() => {
    if (!chapter || chapter.doubt) return;
    if (chapter.status === "failed") {
      setPreparing(false);
      return;
    }
    if (
      preparing &&
      !chapter.currentTopicId &&
      chapter.topics.length &&
      !target
    ) {
      select(chapter.suggestedTopicId || chapter.topics[0].id);
      return;
    }
    const t = chapter.topics.find((t) => t.id === target);
    if (t?.status === "ready" && !pending.current) {
      select(t.id);
      return;
    }
    if (t?.status === "failed") {
      setPreparing(false);
      setTarget(null);
      options.current.onError(
        t.error ||
          "This topic could not be prepared. Open the topic list to retry.",
      );
      return;
    }
    if (!preparing && !["queued"].includes(chapter.status)) return;
    const timer = setTimeout(
      () =>
        api(`/lessons/${lessonId}/chapter`)
          .then((r) => {
            if (alive.current) setChapter(r.chapter);
          })
          .catch((e) => options.current.onError(e.message)),
      2000,
    );
    return () => clearTimeout(timer);
  }, [chapter, preparing, target]);
  return {
    chapter,
    setChapter,
    begin,
    select,
    preparing,
    target,
    next() {
      const i = chapter?.topics.findIndex(
        (t) => t.id === chapter.currentTopicId,
      );
      if (i >= 0 && i < chapter.topics.length - 1)
        select(chapter.topics[i + 1].id);
    },
  };
}
