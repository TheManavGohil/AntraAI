import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Hand,
  Headphones,
  LogOut,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  Pause,
  Play,
  Send,
  Settings,
  StickyNote,
  Volume2,
  VolumeX,
  X,
  Compass,
} from "lucide-react";
import { useApp } from "./App";
import { api, post, downloadText } from "./api";
import { Avatar, Empty, ErrorBox, Modal, Select, Spinner } from "./components";
import { ResourceForm, toolList } from "./pages";
import { connectVoice } from "./realtime";
import { primeAudio, playTurnSpeech } from "./voice/speech";
import { TextbookImages } from "./TeachingVisual";
import SceneBoard from "./teaching/SceneBoard";
import { useTeachingPlayer } from "./teaching/useTeachingPlayer";
import { useChapterLesson } from "./teaching/useChapterLesson";
import Brand from "./brand/Brand";
import { useTour } from "./experience/TourProvider";
import {
  speechLocale,
  selectBrowserVoice,
  loadBrowserVoices,
} from "./voice/browser.mjs";

export default function ClassroomRoute() {
  const { id } = useParams();
  return <Classroom key={id} />;
}
function savedDraft(userId, lessonId) {
  try {
    return JSON.parse(
      localStorage.getItem(`antra:draft:${userId}:${lessonId}`) || "{}",
    );
  } catch {
    return {};
  }
}

function Classroom() {
  const { id } = useParams();
  const { catalog, notify, config, user } = useApp();
  const tour = useTour();
  const tourActive = useRef(tour.active);
  tourActive.current = tour.active;
  const continuation = useRef(false);
  const navigate = useNavigate();
  const [lesson, setLesson] = useState(null),
    [turns, setTurns] = useState([]),
    [board, setBoard] = useState(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [input, setInput] = useState(
      () => savedDraft(user.id, id).input?.slice(0, 4000) || "",
    ),
    [paused, setPaused] = useState(false),
    [muted, setMuted] = useState(false),
    [speaking, setSpeaking] = useState(false),
    [listening, setListening] = useState(false),
    [panel, setPanel] = useState(""),
    [tab, setTab] = useState("notes"),
    [settings, setSettings] = useState(false),
    [leaving, setLeaving] = useState(false),
    [notes, setNotes] = useState([]),
    [note, setNote] = useState(
      () => savedDraft(user.id, id).note?.slice(0, 5000) || "",
    ),
    [kind, setKind] = useState("remember"),
    [tool, setTool] = useState(null),
    [choice, setChoice] = useState(null),
    [voiceStatus, setVoiceStatus] = useState("disconnected"),
    [voiceConnecting, setVoiceConnecting] = useState(false);
  const [liveCaption, setLiveCaption] = useState("");
  const [source, setSource] = useState(null),
    [sourcePage, setSourcePage] = useState(null);
  const playbackContext = useRef(null);
  const [speechNotice, setSpeechNotice] = useState("");
  const [changingLanguage, setChangingLanguage] = useState(false);
  const [previousLessonId, setPreviousLessonId] = useState(null);
  const alive = useRef(true),
    recognition = useRef(null),
    voice = useRef(null),
    voiceAbort = useRef(null),
    speechAbort = useRef(null),
    utterance = useRef(null),
    inFlight = useRef(false),
    inputRef = useRef(null),
    pausedRef = useRef(false),
    mutedRef = useRef(false),
    endRef = useRef(null);
  const objectQuestion = useRef(null);
  const [doubt, setDoubt] = useState(null),
    [doubtBoard, setDoubtBoard] = useState(null),
    [doubtExpanded, setDoubtExpanded] = useState(false),
    [topicList, setTopicList] = useState(false);
  const doubtRef = useRef(null);
  const chapterMode = useRef(false);
  const doubtPlayer = useTeachingPlayer({
    lessonId: id,
    tutor: catalog.tutors.find((t) => t.id === lesson?.tutor),
    language: lesson?.language,
    contextRef: playbackContext,
    mutedRef,
    persist: false,
    onCaption: setLiveCaption,
    onNotice: setSpeechNotice,
    onError: setError,
    onSpeaking: (value) => {
      setSpeaking(value);
      voice.current?.setTeacherPlayback?.(value);
    },
  });
  const [prefsDraft, setPrefsDraft] = useState({
    pace: "normal",
    interests: "",
    reducedMotion: false,
  });
  const player = useTeachingPlayer({
    lessonId: id,
    tutor: catalog.tutors.find((t) => t.id === lesson?.tutor),
    language: lesson?.language,
    contextRef: playbackContext,
    mutedRef,
    onCaption: setLiveCaption,
    onNotice: setSpeechNotice,
    onError: setError,
    onSpeaking: (value) => {
      setSpeaking(value);
      voice.current?.setTeacherPlayback?.(value);
    },
  });
  const chapterLesson = useChapterLesson({
    lessonId: id,
    onTurn: (turn, auto, progress) => {
      setError("");
      setBoard(turn.board);
      setSource(turn.board.source);
      setTurns((ts) => (ts.some((t) => t.id === turn.id) ? ts : [...ts, turn]));
      player.present(turn, {
        auto: auto && !continuation.current && !tourActive.current,
        progress,
      });
      continuation.current = false;
      setTopicList(false);
      chapterMode.current = true;
    },
    onPause: () => player.pause(),
    onError: setError,
  });
  const chapter = chapterLesson.chapter;
  useEffect(() => {
    try {
      localStorage.setItem(
        `antra:draft:${user.id}:${id}`,
        JSON.stringify({ input, note }),
      );
    } catch {}
  }, [input, note, id, user.id]);
  async function openDoubt() {
    if (!chapterMode.current || doubtRef.current) return;
    player.pause();
    player.stop();
    const { doubt: branch } = await post(
      `/lessons/${id}/chapter/doubt`,
      player.cursor(),
    );
    doubtRef.current = branch;
    setDoubt(branch);
    setDoubtExpanded(false);
  }
  async function presentAnswer(result) {
    if (chapterMode.current && doubtRef.current) {
      doubtRef.current = { ...doubtRef.current, turn: result };
      setDoubtBoard(result.board);
      setDoubt((d) => ({ ...d, turn: result }));
      return doubtPlayer.present(result, { auto: !tourActive.current });
    }
    setBoard(result.board);
    setSource(result.source);
    return player.present(result, { auto: !tourActive.current });
  }
  async function returnToLesson() {
    doubtPlayer.stop();
    try {
      const { origin } = await api(`/lessons/${id}/chapter/doubt`, {
        method: "DELETE",
      });
      doubtRef.current = null;
      setDoubt(null);
      setDoubtBoard(null);
      setDoubtExpanded(false);
      chapterLesson.setChapter((c) => ({ ...c, doubt: null }));
      if (origin.recording) {
        navigate(
          `/recordings/${origin.recording.packageId}?topic=${origin.recording.topicId}&time=${origin.recording.seconds}`,
        );
        return;
      }
      player.restoreParameters(origin.sceneId, origin.parameters);
      await player.resume();
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => setPrefsDraft(player.preferences), [player.preferences]);
  useEffect(() => {
    if (
      !chapter ||
      error ||
      busy ||
      voiceStatus === "thinking" ||
      doubt ||
      chapterLesson.preparing ||
      player.view.mode !== "complete"
    )
      return;
    const i = chapter.topics.findIndex((t) => t.id === chapter.currentTopicId);
    if (i < 0 || i >= chapter.topics.length - 1) return;
    const timer = setTimeout(() => chapterLesson.next(), 1600);
    return () => clearTimeout(timer);
  }, [
    player.view.mode,
    chapter?.currentTopicId,
    doubt,
    chapterLesson.preparing,
    error,
    busy,
    voiceStatus,
  ]);
  useEffect(() => {
    alive.current = true;
    let active = true;
    Promise.all([
      api("/lessons/" + id),
      api("/library"),
      api("/lessons/" + id + "/teaching"),
      api("/lessons/" + id + "/chapter"),
    ])
      .then(([d, l, teaching, chapterState]) => {
        if (!active) return;
        setLesson(d.lesson);
        setPreviousLessonId(d.previousLessonId);
        setSource(d.source);
        setTurns(d.turns);
        player.init(teaching);
        doubtPlayer.init(teaching);
        chapterLesson.setChapter(chapterState.chapter);
        chapterMode.current = !!chapterState.chapter;
        const branch = chapterState.chapter?.doubt;
        if (branch) {
          doubtRef.current = branch;
          setDoubt(branch);
          if (branch.turn) {
            setDoubtBoard(branch.turn.board);
            doubtPlayer.present(branch.turn);
          }
        }
        const savedTurn =
          d.turns.find((t) => t.id === branch?.origin.turnId) ||
          d.turns.find(
            (t) =>
              t.id === teaching.progress?.turn_id &&
              (!chapterState.chapter ||
                t.board?.chapterTopic?.topicId ===
                  chapterState.chapter.currentTopicId),
          ) ||
          [...d.turns]
            .reverse()
            .find(
              (t) =>
                t.board &&
                (!chapterState.chapter ||
                  t.board.chapterTopic?.topicId ===
                    chapterState.chapter.currentTopicId),
            );
        setBoard(savedTurn?.board || null);
        if (savedTurn)
          player.present(savedTurn, {
            progress: branch
              ? {
                  scene_id: branch.origin.sceneId,
                  review_scene_id: branch.origin.reviewSceneId,
                  elapsed: branch.origin.elapsed,
                }
              : teaching.progress?.turn_id === savedTurn.id
                ? teaching.progress
                : chapterState.chapter?.currentProgress || null,
          });
        setNotes(l.bookmarks.filter((b) => b.lesson_id === d.lesson.id));
        setLoading(false);
        if (chapterState.chapter?.continuing) {
          continuation.current = true;
          chapterLesson.begin();
        }
      })
      .catch((e) => {
        if (active) {
          setError(e.message);
          setLoading(false);
        }
      });
    return () => {
      active = false;
      alive.current = false;
      window.speechSynthesis?.cancel();
      speechAbort.current?.abort();
      recognition.current?.abort();
      voiceAbort.current?.abort();
      voice.current?.close();
      playbackContext.current?.close().catch(() => {});
    };
  }, [id]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns.length, tab]);
  useEffect(() => {
    setChoice(null);
  }, [board]);
  useEffect(() => {
    // Start the asynchronous system voice enumeration before the first answer.
    window.speechSynthesis?.getVoices();
  }, []);
  useEffect(() => {
    const pauseForTour = () => {
      player.pause();
      doubtPlayer.pause();
      stopSpeech();
      voice.current?.pause(true);
    };
    window.addEventListener("antra:tour-open", pauseForTour);
    return () => window.removeEventListener("antra:tour-open", pauseForTour);
  }, []);
  useEffect(() => {
    if (!loading && new URLSearchParams(location.search).has("ask"))
      inputRef.current?.focus();
  }, [loading]);
  const tutor = catalog.tutors.find((t) => t.id === lesson?.tutor);
  function stopSpeech() {
    player.stop();
    doubtPlayer.stop();
    speechAbort.current?.abort();
    window.speechSynthesis?.cancel();
    utterance.current = null;
    setSpeaking(false);
  }
  async function changeLanguage(language) {
    if (language === lesson.language || inFlight.current || changingLanguage)
      return;
    setChangingLanguage(true);
    setBusy(true);
    inFlight.current = true;
    setError("");
    player.pause();
    doubtPlayer.pause();
    stopSpeech();
    voiceAbort.current?.abort();
    voice.current?.close();
    voice.current = null;
    recognition.current?.abort();
    setVoiceStatus("disconnected");
    try {
      const cursor = player.cursor();
      const { lesson: next } = await post(`/lessons/${id}/language`, {
        language,
        ...(cursor.turnId && cursor.sceneId
          ? {
              sceneContext: { turnId: cursor.turnId, sceneId: cursor.sceneId },
            }
          : {}),
      });
      notify(
        `Continuing in ${language}. Your earlier class is saved in history.`,
      );
      navigate(`/live-class/${next.id}`);
    } catch (e) {
      setError(e.message);
      setChangingLanguage(false);
      setBusy(false);
      inFlight.current = false;
    }
  }
  async function ask(message) {
    if (
      !message.trim() ||
      inFlight.current ||
      lesson?.status === "completed" ||
      lesson?.legacy
    )
      return;
    setError("");
    setLiveCaption("");
    if (voiceConnecting) {
      setError(
        "Wait for the voice connection to finish, or disconnect it in Class controls.",
      );
      return;
    }
    if (voice.current?.isConnected()) {
      if (voiceStatus === "thinking") {
        setError(
          "Your teacher is checking the previous question. Please wait a moment.",
        );
        return;
      }
      try {
        await openDoubt();
        await voice.current.say(message);
        setInput("");
      } catch (e) {
        setError(e.message);
      }
      return;
    }
    if (!mutedRef.current && !playbackContext.current) {
      try {
        playbackContext.current = primeAudio();
      } catch {}
    }
    inFlight.current = true;
    setBusy(true);
    player.pause();
    stopSpeech();
    try {
      await openDoubt();
      const result = await post("/lessons/" + id + "/turn", {
        message,
        sceneContext: doubtRef.current?.turn
          ? doubtPlayer.context(objectQuestion.current)
          : player.context(objectQuestion.current),
      });
      objectQuestion.current = null;
      if (!alive.current) return;
      setInput("");
      setTurns((t) => [
        ...t,
        { role: "user", content: message },
        {
          id: result.turnId,
          role: "assistant",
          content: result.speech,
          board: result.board,
        },
      ]);
      presentAnswer(result);
    } catch (e) {
      if (alive.current) {
        setError(e.message);
        setInput(message);
      }
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  }
  function pause() {
    const next = !(
      paused ||
      (board && ["paused", "review"].includes(player.view.mode))
    );
    setPaused(next);
    pausedRef.current = next;
    voice.current?.pause(next);
    if (next) {
      (doubtRef.current ? doubtPlayer : player).pause();
      window.speechSynthesis?.pause();
      playbackContext.current?.suspend().catch(() => {});
      recognition.current?.stop();
    } else {
      (doubtRef.current ? doubtPlayer : player).resume();
      window.speechSynthesis?.resume();
      playbackContext.current?.resume().catch(() => {});
    }
  }
  function interrupt() {
    (doubtRef.current ? doubtPlayer : player).pause();
    voice.current?.interrupt();
    voice.current?.pause(false);
    setPaused(false);
    pausedRef.current = false;
    inputRef.current?.focus();
    notify("Go ahead—ask your question.");
  }
  function mic() {
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!R) {
      setError(
        "Voice dictation is unavailable in this browser. Type your question, or enable Realtime voice in class controls.",
      );
      return;
    }
    interrupt();
    const r = new R();
    recognition.current = r;
    r.lang =
      lesson.language === "Marathi"
        ? "mr-IN"
        : lesson.language === "English"
          ? "en-IN"
          : "hi-IN";
    r.onresult = (e) => {
      const text = e.results[0][0].transcript;
      setInput(text);
      ask(text);
    };
    r.onend = () => setListening(false);
    r.onerror = () => {
      setListening(false);
      setError(
        "Microphone access failed. Allow microphone permission, or type your question.",
      );
    };
    try {
      r.start();
      setListening(true);
    } catch (e) {
      setError(e.message);
    }
  }
  async function addNote() {
    if (!note.trim()) return;
    try {
      const r = await post("/bookmarks", {
        title: lesson.topic,
        lessonId: lesson.id,
        kind,
        content: note,
      });
      setNotes((n) => [
        { id: r.id, title: lesson.topic, kind, content: note },
        ...n,
      ]);
      setNote("");
      notify("Sticky note saved");
    } catch (e) {
      setError(e.message);
    }
  }
  async function realtime() {
    if (voiceConnecting || voice.current?.isConnected()) return;
    const controller = new AbortController();
    voiceAbort.current = controller;
    setVoiceConnecting(true);
    setError("");
    stopSpeech();
    setSpeechNotice("");
    recognition.current?.abort();
    try {
      playbackContext.current ||= primeAudio();
      const connection = await connectVoice(id, {
        autoStart: !config.completeChapters,
        playbackContext: playbackContext.current,
        getSceneContext: () =>
          doubtRef.current?.turn
            ? doubtPlayer.context(objectQuestion.current)
            : player.context(objectQuestion.current),
        beforeAsk: openDoubt,
        onTeach: presentAnswer,
        onHalt: () => {
          player.pause();
          player.stop();
          doubtPlayer.stop();
        },
        signal: controller.signal,
        history: turns,
        onCaption: (text) => {
          if (alive.current) setLiveCaption(text);
        },
        onStatus: (s) => {
          if (alive.current) setVoiceStatus(s);
        },
        onError: (e) => {
          if (alive.current) setError(e);
        },
        onAnswer: (result, message) => {
          objectQuestion.current = null;
          if (!alive.current) return;
          setTurns((t) => [
            ...t,
            { role: "user", content: message },
            {
              id: result.turnId,
              role: "assistant",
              content: result.speech,
              board: result.board,
            },
          ]);
          if (!chapterMode.current) {
            setBoard(result.board);
            setSource(result.source);
          }
        },
        onTranscript: (role, content) => {
          if (alive.current) setTurns((t) => [...t, { role, content }]);
        },
        onBoard: (b) => {
          if (alive.current) {
            setBoard(b);
            setTurns((t) => [
              ...t,
              { role: "assistant", content: b.summary, board: b },
            ]);
          }
        },
      });
      if (!alive.current) connection.close();
      else {
        voice.current = connection;
        connection.mute(mutedRef.current);
        connection.pause(pausedRef.current);
      }
    } catch (e) {
      if (alive.current && !controller.signal.aborted) setError(e.message);
    } finally {
      if (alive.current) setVoiceConnecting(false);
    }
  }
  async function complete() {
    try {
      stopSpeech();
      const connection = voice.current;
      connection?.close();
      await connection?.flush?.();
      voiceAbort.current?.abort();
      voice.current = null;
      await post("/lessons/" + id + "/complete", {});
      notify("Class completed. You earned 20 XP.");
      navigate("/activity");
    } catch (e) {
      setError(e.message);
      setLeaving(false);
    }
  }
  if (loading) return <Spinner text="Opening your classroom…" />;
  if (!lesson)
    return (
      <div className="loading">
        <ErrorBox error={error} />
        <Link to="/">Back home</Link>
      </div>
    );
  const lastTurn = [...turns].reverse().find((t) => t.role === "assistant");
  const lastSpeech = lastTurn?.content;
  const activeSource = board?.source || source;
  const citations = board?.citations || [];
  const page =
    sourcePage || citations[0]?.page || activeSource?.pageNumbers?.[0];
  const boards = turns.filter((t) => t.board);
  const voiceActive = voiceStatus !== "disconnected";
  const waiting = busy || voiceStatus === "thinking";
  const classPaused =
    paused ||
    (board &&
      ["paused", "review"].includes((doubt ? doubtPlayer : player).view.mode));
  const status =
    lesson.status === "completed"
      ? "Completed"
      : busy || voiceStatus === "thinking"
        ? "Thinking"
        : voiceConnecting
          ? "Connecting"
          : classPaused
            ? "Paused"
            : listening || voiceStatus === "listening"
              ? "Listening"
              : speaking || voiceStatus === "speaking"
                ? "Speaking"
                : "Ready";
  return (
    <div className="classroom scene-classroom">
      <header className="class-header">
        <Link to="/" className="class-brand" aria-label="AntraAI home">
          <Brand symbol />
        </Link>
        <button
          data-tour="chapter"
          className="icon-button"
          aria-label="Lesson plan"
          onClick={() => {
            player.pause();
            doubtPlayer.pause();
            setPanel(panel === "plan" ? "" : "plan");
          }}
        >
          <Menu />
        </button>
        <strong>
          {!chapter && boards.length ? "Step " + boards.length + " · " : ""}
          {lesson.topic}
        </strong>
        <span className="class-line" />
        <span className="class-subject">{lesson.subject}</span>
        <button
          className="icon-button"
          aria-label="Classroom tour"
          onClick={() => tour.open("classroom", true)}
        >
          <Compass size={19} />
        </button>
        <button
          className="icon-button"
          aria-label="Leave lesson"
          onClick={() => {
            player.pause();
            doubtPlayer.pause();
            setLeaving(true);
          }}
        >
          <LogOut />
        </button>
        <button
          className="icon-button"
          aria-label="Class controls"
          onClick={() => {
            player.pause();
            doubtPlayer.pause();
            setSettings(true);
          }}
        >
          <Settings />
        </button>
      </header>
      <main className={"class-workspace " + (panel ? "with-panel" : "")}>
        <div className="whiteboard">
          <button
            className="open-panel icon-button"
            aria-label="Open notes, conversation and AI tools"
            onClick={() => {
              player.pause();
              doubtPlayer.pause();
              setPanel(panel === "side" ? "" : "side");
            }}
          >
            <ChevronLeft />
          </button>
          {error && <ErrorBox error={error} />}
          <div className="board-heading">
            <span className="board-label">{lesson.subject}</span>
            <label className="class-language" data-tour="language">
              <span>Explain in</span>
              <select
                aria-label="Explanation language"
                value={lesson.language}
                disabled={
                  busy ||
                  changingLanguage ||
                  voiceConnecting ||
                  voiceStatus === "thinking" ||
                  lesson.legacy ||
                  lesson.status !== "active"
                }
                onChange={(e) => changeLanguage(e.target.value)}
              >
                {catalog.curriculum.languages.map((language) => (
                  <option key={language} value={language}>
                    {language}
                  </option>
                ))}
              </select>
            </label>
            {changingLanguage && <span role="status">Changing language…</span>}
          </div>
          {previousLessonId && (
            <Link
              className="class-source-link text-button"
              to={`/live-class/${previousLessonId}`}
            >
              <ArrowLeft size={13} />
              Previous language class · return to your saved explanation or
              doubt
            </Link>
          )}
          <p className="language-change-hint">
            Changing language restarts the matching topic. Your earlier class
            stays saved.
          </p>
          {activeSource && (
            <button
              className="class-source-link text-button"
              onClick={() => {
                player.pause();
                doubtPlayer.pause();
                setSourcePage(null);
                setPanel(panel === "source" ? "" : "source");
              }}
            >
              {activeSource.title} · {activeSource.chapter} · View sources
            </button>
          )}
          {lesson.legacy && (
            <p className="notice">
              Earlier class · Read-only.{" "}
              <Link to="/learn/books">Choose an official textbook chapter</Link>{" "}
              to start a new lesson.
            </p>
          )}
          {chapter && (
            <div className="chapter-toolbar">
              <button
                className="chapter-topic-toggle"
                onClick={() => {
                  player.pause();
                  doubtPlayer.pause();
                  setTopicList(!topicList);
                }}
              >
                <Menu size={17} />
                <span>
                  Topic{" "}
                  {Math.max(
                    1,
                    chapter.topics.findIndex(
                      (t) => t.id === chapter.currentTopicId,
                    ) + 1,
                  )}{" "}
                  of {chapter.topics.length || "…"}
                </span>
              </button>
              <span className="chapter-topic-title">
                {chapter.topics.find((t) => t.id === chapter.currentTopicId)
                  ?.title || "Planning the complete chapter"}
              </span>
              {chapterLesson.preparing ? (
                <span role="status">
                  Preparing{" "}
                  {chapterLesson.target ? "subtopic" : "chapter outline"}…
                </span>
              ) : (
                chapter.topics.findIndex(
                  (t) => t.id === chapter.currentTopicId,
                ) <
                  chapter.topics.length - 1 && (
                  <button
                    className="text-button"
                    disabled={!!doubt}
                    onClick={() => chapterLesson.next()}
                  >
                    Next topic <ChevronRight size={15} />
                  </button>
                )
              )}
            </div>
          )}
          {!chapter &&
            board &&
            config.completeChapters &&
            lesson.status === "active" &&
            !lesson.legacy && (
              <button
                className="outline-button"
                onClick={() => {
                  chapterMode.current = true;
                  chapterLesson.begin();
                }}
              >
                Teach the complete chapter
              </button>
            )}
          {chapter?.error && (
            <p className="notice" role="alert">
              {chapter.error}{" "}
              <button onClick={() => chapterLesson.begin()}>
                Retry chapter preparation
              </button>
            </p>
          )}
          {topicList && chapter && (
            <nav className="chapter-topic-list" aria-label="Chapter topics">
              <h3>Complete chapter plan</h3>
              {chapter.topics.map((t, i) => (
                <button
                  key={t.id}
                  aria-current={
                    t.id === chapter.currentTopicId ? "step" : undefined
                  }
                  disabled={!!doubt || chapterLesson.preparing}
                  onClick={() => chapterLesson.select(t.id)}
                >
                  <span>{i + 1}</span>
                  <div>
                    <strong>{t.title}</strong>
                    <small>
                      {t.status === "failed"
                        ? t.error
                        : t.status === "ready"
                          ? "Prepared"
                          : "Prepare when opened"}
                    </small>
                  </div>
                </button>
              ))}
            </nav>
          )}
          {doubt && (
            <div className="doubt-banner" role="status">
              <strong>Doubt explanation · Lesson paused</strong>
              <button
                className="text-button"
                onClick={() => {
                  doubtPlayer.pause();
                  setDoubtExpanded(!doubtExpanded);
                }}
              >
                {doubtExpanded ? "Show lesson board" : "Open scratchboard"}
              </button>
              <button className="primary" onClick={returnToLesson}>
                {doubt.origin.recording
                  ? "Return to recording"
                  : "Resume lesson"}
              </button>
            </div>
          )}
          {!board ? (
            <div className="class-welcome">
              <Avatar tutor={tutor} size="large" />
              <h1>Let’s explore {lesson.topic}</h1>
              <p>
                I’m {tutor.name}, your AI tutor. We’ll build understanding
                together, one step at a time.
              </p>
              <button
                className="primary"
                data-tour="playback"
                disabled={waiting || lesson.legacy || chapterLesson.preparing}
                onClick={() => {
                  if (config.completeChapters) {
                    if (!mutedRef.current)
                      playbackContext.current ||= primeAudio();
                    chapterMode.current = true;
                    chapterLesson.begin();
                  } else
                    ask(
                      "Start the lesson. Introduce the topic and teach the first concept.",
                    );
                }}
              >
                <Play size={18} />
                {busy || chapterLesson.preparing
                  ? "Preparing your lesson…"
                  : "Begin lesson"}
              </button>
              <small>
                AI-generated explanations · You can ask questions at any time
              </small>
            </div>
          ) : (
            <SceneBoard
              suspended={!!doubt && !(doubtExpanded && doubtBoard)}
              board={doubt && doubtExpanded && doubtBoard ? doubtBoard : board}
              player={
                doubt && doubtExpanded && doubtBoard ? doubtPlayer : player
              }
              completed={lesson.status === "completed" || lesson.legacy}
              onOpenSource={(page) => {
                setSourcePage(page);
                setPanel("source");
              }}
              onAsk={(message, objectId) => {
                if (objectId) {
                  objectQuestion.current = objectId;
                  setInput(message);
                  inputRef.current?.focus();
                } else ask(message);
              }}
            />
          )}
          {doubt && !doubtExpanded && (
            <aside className="doubt-response" aria-label="Answer to your doubt">
              <span className="eyebrow">YOUR TEACHER EXPLAINS</span>
              {doubtBoard ? (
                <>
                  <h3>{doubtBoard.title}</h3>
                  <p>
                    {doubtPlayer.sequence?.scenes[doubtPlayer.view.index]
                      ?.narration || doubtBoard.summary}
                  </p>
                  <div className="doubt-controls">
                    <button onClick={() => doubtPlayer.replay()}>
                      Replay answer
                    </button>
                    <button
                      onClick={() =>
                        doubtPlayer.view.mode === "playing" ||
                        doubtPlayer.view.mode === "preparing"
                          ? doubtPlayer.pause()
                          : doubtPlayer.resume()
                      }
                    >
                      {["playing", "preparing"].includes(doubtPlayer.view.mode)
                        ? "Pause answer"
                        : "Play answer"}
                    </button>
                    {doubtPlayer.view.index <
                      (doubtPlayer.sequence?.scenes.length || 1) - 1 && (
                      <button onClick={() => doubtPlayer.next()}>
                        Next part
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <p>
                  {busy
                    ? "Checking your question against this chapter…"
                    : "Ask your question below. Your lesson will stay here."}
                </p>
              )}
            </aside>
          )}
        </div>
        {panel === "source" && activeSource && (
          <aside className="class-panel source-panel">
            <div className="modal-head">
              <h2>Textbook sources</h2>
              <button
                className="icon-button"
                aria-label="Close textbook sources"
                onClick={() => setPanel("")}
              >
                <X />
              </button>
            </div>
            <h3>{activeSource.title}</h3>
            <p>{activeSource.chapter}</p>
            <p className="muted">
              {activeSource.board} · Class 9 · English medium
              <br />
              {activeSource.edition}
            </p>
            <div className="source-citations">
              {(citations.length
                ? citations
                : activeSource.pageNumbers.map((page) => ({ page }))
              ).map((c, i) => (
                <button
                  className={"chip " + (page === c.page ? "selected" : "")}
                  key={i}
                  onClick={() => setSourcePage(c.page)}
                >
                  PDF {c.page}
                </button>
              ))}
            </div>
            <a
              className="quiet-link"
              href={activeSource.documentUrl + "#page=" + page}
              target="_blank"
              rel="noreferrer"
            >
              Open referenced PDF page {page}
            </a>
            <TextbookImages
              items={board?.textbookVisuals}
              onOpen={(page) => setSourcePage(page)}
            />
            <iframe
              title="Textbook source page"
              src={activeSource.documentUrl + "#page=" + page}
            />
            {activeSource.sourceUrl && (
              <a
                className="quiet-link"
                href={activeSource.sourceUrl}
                target="_blank"
                rel="noreferrer"
              >
                Official eBalbharati original
              </a>
            )}
          </aside>
        )}
        {panel === "plan" && (
          <aside className="class-panel">
            <div className="modal-head">
              <h2>Lesson plan</h2>
              <button
                className="icon-button"
                aria-label="Close lesson plan"
                onClick={() => setPanel("")}
              >
                <X />
              </button>
            </div>
            <p>{lesson.topic}</p>
            {boards.map((t, i) => (
              <button
                className="plan-step"
                key={i}
                onClick={() => {
                  player.pause();
                  doubtPlayer.pause();
                  setBoard(t.board);
                  player.present(t);
                  setPanel("");
                }}
              >
                <span>{i + 1}</span>
                {t.board.title}
              </button>
            ))}
            {!boards.length && (
              <p className="muted">
                Your lesson steps appear here as you learn.
              </p>
            )}
            <button
              className="secondary"
              onClick={async () => {
                try {
                  const notebook = await api(`/lessons/${id}/notebook`);
                  downloadText(
                    lesson.topic + "-notebook.txt",
                    notebook.turns
                      .map((t) =>
                        [
                          t.board?.title,
                          ...(t.board?.blocks || []).map((b) => b.text),
                          ...(t.board?.sequence?.scenes || []).flatMap((s) => [
                            s.title,
                            ...s.bullets,
                            s.narration,
                          ]),
                          ...(t.board?.citations || []).map(
                            (c) => `Textbook PDF page ${c.page}`,
                          ),
                        ].join("\n"),
                      )
                      .join("\n\n") +
                      "\n\nPractice feedback\n" +
                      notebook.practice
                        .map((a) => a.result.feedback)
                        .join("\n"),
                  );
                } catch (e) {
                  setError(e.message);
                }
              }}
            >
              <Download size={16} />
              Download lesson notebook
            </button>
            <button
              className="secondary"
              onClick={() =>
                downloadText(
                  lesson.topic + ".txt",
                  turns
                    .map((t) => t.role.toUpperCase() + ": " + t.content)
                    .join("\n\n"),
                )
              }
            >
              <Download size={16} />
              Export conversation
            </button>
          </aside>
        )}
        {panel === "side" && (
          <aside className="class-panel">
            <div className="side-tabs">
              {["notes", "conversation", "tools"].map((t) => (
                <button
                  key={t}
                  className={tab === t ? "active" : ""}
                  onClick={() => setTab(t)}
                >
                  {t === "tools" ? "AI Tools" : t[0].toUpperCase() + t.slice(1)}
                </button>
              ))}
              <button
                className="icon-button"
                aria-label="Close classroom panel"
                onClick={() => setPanel("")}
              >
                <X size={17} />
              </button>
            </div>
            {tab === "notes" && (
              <>
                <div className="note-categories">
                  {["remember", "confused", "mistake"].map((k) => (
                    <button
                      key={k}
                      className={"chip " + (kind === k ? "selected" : "")}
                      onClick={() => setKind(k)}
                    >
                      {k}
                    </button>
                  ))}
                </div>
                {!notes.length && (
                  <div className="notes-empty">
                    <StickyNote size={36} />
                    <h3>Your sticky notes live here</h3>
                    <p>Little notes now, easy revision later.</p>
                  </div>
                )}
                {notes.map((n) => (
                  <article className={"sticky " + n.kind} key={n.id}>
                    <small>{n.kind}</small>
                    <p>{n.content}</p>
                  </article>
                ))}
                <form
                  className="note-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    addNote();
                  }}
                >
                  <textarea
                    aria-label="Write a sticky note"
                    placeholder="Write a sticky note…"
                    value={note}
                    maxLength={2000}
                    onChange={(e) => setNote(e.target.value)}
                  />
                  <button className="primary" disabled={!note.trim()}>
                    Save note
                  </button>
                </form>
              </>
            )}
            {tab === "conversation" && (
              <div className="conversation">
                {turns.map((t, i) => (
                  <article className={"message " + t.role} key={i}>
                    <small>{t.role === "user" ? "You" : tutor.name}</small>
                    <p>{t.content}</p>
                  </article>
                ))}
                <div ref={endRef} />
              </div>
            )}
            {tab === "tools" && (
              <>
                <p className="eyebrow">CREATE STUDY RESOURCES</p>
                {["flashcards", "notes", "formula-sheet", "quiz"].map((k) => {
                  const t = toolList.find((t) => t[0] === k);
                  return (
                    <button
                      className="class-tool"
                      key={k}
                      onClick={() => setTool(t)}
                    >
                      <span>{t[3]}</span>
                      <div>
                        <h3>{t[1]}</h3>
                        <p>{t[2]}</p>
                      </div>
                    </button>
                  );
                })}
              </>
            )}
          </aside>
        )}
      </main>
      <div className={"tutor-dock " + (panel ? "shifted" : "")}>
        <Avatar tutor={tutor} size="dock-avatar" />
        <div className="dock-body">
          <div className="dock-status">
            <span
              className={
                "speaking-badge " + (status === "Speaking" ? "speaking" : "")
              }
            >
              {status}
            </span>
            <button
              className="icon-button"
              aria-label={muted ? "Unmute tutor" : "Mute tutor"}
              onClick={() => {
                const value = !muted;
                setMuted(value);
                mutedRef.current = value;
                voice.current?.mute(value);
                if (value) {
                  player.reveal();
                  stopSpeech();
                }
              }}
            >
              {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
            {(lastSpeech || voiceActive) && (
              <button
                className="icon-button"
                aria-label="Play tutor audio"
                disabled={waiting || voiceConnecting}
                onClick={async () => {
                  setMuted(false);
                  mutedRef.current = false;
                  setPaused(false);
                  pausedRef.current = false;
                  setError("");
                  voice.current?.mute(false);
                  voice.current?.pause(false);
                  (doubtRef.current ? doubtPlayer : player).replay();
                }}
              >
                <Play size={16} />
              </button>
            )}
            <button
              className="icon-button conversation-button"
              aria-label="Conversation history"
              onClick={() => {
                player.pause();
                doubtPlayer.pause();
                setPanel("side");
                setTab("conversation");
              }}
            >
              <MessageSquare size={16} />
            </button>
          </div>
          <p className="tutor-caption" aria-live="polite">
            {busy
              ? "Let me work through that with you…"
              : classPaused
                ? "Class paused. Press play when you’re ready."
                : liveCaption ||
                  lastSpeech ||
                  "Ready when you are. Start the lesson above."}
          </p>
          {speechNotice && !voiceActive && (
            <p className="muted" role="status">
              {speechNotice}
            </p>
          )}
          <form
            className="class-input"
            data-tour="doubt"
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
          >
            <button
              className={"mic-button " + (listening ? "recording" : "")}
              type="button"
              aria-label={listening ? "Stop microphone" : "Speak your doubt"}
              disabled={
                busy ||
                voiceActive ||
                lesson.status === "completed" ||
                lesson.legacy
              }
              onClick={mic}
            >
              {listening ? <Mic size={20} /> : <MicOff size={20} />}
            </button>
            <input
              ref={inputRef}
              aria-label="Type your doubt"
              placeholder={
                lesson.status === "completed"
                  ? "This class is complete"
                  : "Type or speak your doubt"
              }
              value={input}
              disabled={
                busy ||
                chapterLesson.preparing ||
                lesson.status === "completed" ||
                lesson.legacy
              }
              maxLength={4000}
              onChange={(e) => setInput(e.target.value)}
            />
            {input.trim() ? (
              <button
                className="icon-button"
                aria-label="Send question"
                disabled={
                  busy || lesson.status === "completed" || lesson.legacy
                }
              >
                <Send size={18} />
              </button>
            ) : (
              <button
                className="icon-button"
                aria-label="Raise hand"
                type="button"
                onClick={interrupt}
              >
                <Hand size={19} />
              </button>
            )}
            <button
              className="pause-button"
              aria-label={classPaused ? "Resume class" : "Pause class"}
              type="button"
              onClick={pause}
            >
              {classPaused ? <Play size={21} /> : <Pause size={21} />}
            </button>
          </form>
        </div>
      </div>
      {settings && (
        <Modal title="Class controls" onClose={() => setSettings(false)}>
          <div className="settings-tutor">
            <Avatar tutor={tutor} />
            <div>
              <h3>{tutor.name}</h3>
              <p>
                {lesson.subject} · {lesson.language}
              </p>
            </div>
          </div>
          {tutor?.voice && (
            <p>
              Voice: {tutor.voice.gender === "male" ? "Male" : "Female"} ·{" "}
              {tutor.voice.description} · Indian English / Hindi / Marathi
            </p>
          )}
          <form
            className="teaching-preferences"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await player.updatePreferences(prefsDraft);
                notify("Teaching preferences saved");
              } catch (error) {
                setError(error.message);
              }
            }}
          >
            <h3>Make this class yours</h3>
            <label>
              Teaching pace
              <select
                aria-label="Teaching pace"
                value={prefsDraft.pace}
                onChange={(e) =>
                  setPrefsDraft({ ...prefsDraft, pace: e.target.value })
                }
              >
                <option value="calm">Calm</option>
                <option value="normal">Normal</option>
                <option value="brisk">Brisk</option>
              </select>
            </label>
            <label>
              Examples I enjoy (optional)
              <input
                aria-label="Example interests"
                value={prefsDraft.interests}
                maxLength={120}
                placeholder="Sports, cooking, travel…"
                onChange={(e) =>
                  setPrefsDraft({ ...prefsDraft, interests: e.target.value })
                }
              />
            </label>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={prefsDraft.reducedMotion}
                onChange={(e) =>
                  setPrefsDraft({
                    ...prefsDraft,
                    reducedMotion: e.target.checked,
                  })
                }
              />
              Show diagrams without drawing animation
            </label>
            <div className="action-row">
              <button className="primary">Save teaching preferences</button>
              <button
                type="button"
                className="text-button"
                onClick={async () => {
                  try {
                    await player.resetPreferences();
                    notify("Teaching preferences reset");
                  } catch (e) {
                    setError(e.message);
                  }
                }}
              >
                Reset preferences
              </button>
            </div>
          </form>
          <h3>Textbook voice conversation</h3>
          <p>
            Ask questions aloud. Your teacher checks the selected textbook
            before speaking and updating the whiteboard. Your conversation is
            saved to this lesson.
          </p>
          {voiceActive || voiceConnecting ? (
            <button
              className="secondary"
              onClick={() => {
                voice.current?.close();
                voiceAbort.current?.abort();
                voice.current = null;
              }}
            >
              {voiceConnecting ? "Cancel connection" : "Disconnect voice"}
            </button>
          ) : (
            <button
              className="primary"
              disabled={
                voiceConnecting ||
                busy ||
                lesson.status === "completed" ||
                lesson.legacy
              }
              onClick={realtime}
            >
              <Headphones size={18} />
              {voiceConnecting ? "Connecting…" : "Connect microphone"}
            </button>
          )}
          <p className="muted">
            Teacher audio uses a distinct voice for each tutor. If cloud audio
            is unavailable, typed lessons can use your device voice. You can
            request English, Hindi, Hinglish or Marathi explanations.
          </p>
          {speechNotice && <p role="status">{speechNotice}</p>}
          <ErrorBox error={error} />
        </Modal>
      )}
      {leaving && (
        <Modal title="Leave this lesson?" onClose={() => setLeaving(false)}>
          <p>
            Your conversation, whiteboard and sticky notes are saved. You can
            resume this class from My Activity.
          </p>
          <div className="action-row">
            <button className="secondary" onClick={() => setLeaving(false)}>
              Stay in lesson
            </button>
            <button className="primary" onClick={() => navigate("/")}>
              Save and leave
            </button>
          </div>
          {boards.length > 0 && lesson.status !== "completed" && (
            <button className="text-button" disabled={busy} onClick={complete}>
              Mark complete and finish
            </button>
          )}
        </Modal>
      )}
      {tool && (
        <ResourceForm
          tool={tool}
          initial={lesson.topic}
          bookId={lesson.source_book || undefined}
          chapterIndex={lesson.source_chapter ?? undefined}
          onClose={() => setTool(null)}
        />
      )}
    </div>
  );
}
function Diagram({ diagram }) {
  if (!diagram || diagram.kind === "none") return null;
  if (diagram.kind === "cycle")
    return (
      <div className="cycle-diagram">
        {diagram.labels.map((label, i) => (
          <div key={i}>{label}</div>
        ))}
      </div>
    );
  return (
    <svg
      className="coordinate-diagram"
      viewBox="0 0 520 360"
      role="img"
      aria-label="Coordinate diagram"
    >
      <defs>
        <pattern
          id="class-grid"
          width="28"
          height="28"
          x="36"
          y="12"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M 28 0 H 0 V 28"
            fill="none"
            stroke="#a8d3d5"
            strokeWidth="0.6"
          />
        </pattern>
      </defs>
      <rect
        x="36"
        y="12"
        width="448"
        height="336"
        rx="12"
        fill="url(#class-grid)"
      />
      <path
        d="M 48 180 H 472 M 260 22 V 338"
        stroke="#244e50"
        strokeWidth="1.5"
      />
      <text x="466" y="171">
        x
      </text>
      <text x="270" y="30">
        y
      </text>
      {[-4, -2, 0, 2, 4].map((n) => (
        <React.Fragment key={n}>
          <text x={260 + n * 28 - 3} y="197" fontSize="12">
            {n}
          </text>
          {n !== 0 && (
            <text x="244" y={180 - n * 28 + 3} fontSize="12">
              {n}
            </text>
          )}
        </React.Fragment>
      ))}
      {diagram.points
        .filter((p) => Math.abs(p.x) <= 5 && Math.abs(p.y) <= 5)
        .map((p, i) => (
          <g key={i}>
            <path
              d={`M ${260 + p.x * 28} 180 V ${180 - p.y * 28} H 260`}
              stroke="#d88642"
              strokeDasharray="4 4"
              fill="none"
            />
            <circle
              cx={260 + p.x * 28}
              cy={180 - p.y * 28}
              r="5"
              fill="#d77736"
            />
            <text
              x={270 + p.x * 28}
              y={170 - p.y * 28}
              fontSize="14"
              fill="#9d4e13"
            >
              {p.label} ({p.x}, {p.y})
            </text>
          </g>
        ))}
    </svg>
  );
}
