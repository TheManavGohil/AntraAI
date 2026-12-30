import React, { useEffect, useRef, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  Play,
  BookOpen,
  ChevronRight,
  MessageSquare,
  ArrowLeft,
} from "lucide-react";
import { api, post } from "./api";
import { useApp } from "./App";
import { ErrorBox, Spinner, Select, Section } from "./components";

export const durationLabel = (s) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
function RecordingCard({ recording: r }) {
  return (
    <Link className="recording-card" to={`/recordings/${r.id}`}>
      <div className="recording-poster">
        <Play size={35} />
        <span>{r.language} explanation</span>
      </div>
      <div>
        <small>
          Class 9 · {r.topics.length} topics ·{" "}
          {durationLabel(
            r.topics.reduce((n, t) => n + (t.media?.duration || 0), 0),
          )}
        </small>
        <h3>{r.title}</h3>
        <span className="quiet-link">
          Watch chapter <ChevronRight size={16} />
        </span>
      </div>
    </Link>
  );
}
export function RecordingShelf() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    let active = true;
    api("/recordings")
      .then((r) => {
        if (active) setItems(r.recordings);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return (
    <Section
      title="Recorded lectures"
      subtitle="Learn a complete chapter, or go straight to a subtopic."
      action={
        <Link className="quiet-link" to="/recordings">
          Browse lectures <ChevronRight size={16} />
        </Link>
      }
    >
      {items.length ? (
        <div className="recording-grid">
          {items.slice(0, 3).map((r) => (
            <RecordingCard key={r.id} recording={r} />
          ))}
        </div>
      ) : (
        <div className="recording-empty">
          <BookOpen />
          <div>
            <strong>Your chapter lecture library</strong>
            <p>
              Published lectures will appear here. You can learn a chapter with
              your AI teacher while recordings are prepared.
            </p>
          </div>
          <Link className="outline-button" to="/learn/ai-tutor">
            Learn with AI teacher
          </Link>
        </div>
      )}
    </Section>
  );
}
export function Recordings() {
  const { catalog } = useApp(),
    [items, setItems] = useState(null),
    [error, setError] = useState(""),
    [book, setBook] = useState(""),
    [language, setLanguage] = useState("");
  useEffect(() => {
    api("/recordings")
      .then((r) => setItems(r.recordings))
      .catch((e) => setError(e.message));
  }, []);
  if (!items && !error) return <Spinner text="Opening recorded lectures…" />;
  const filtered = (items || []).filter(
    (r) =>
      (!book || r.bookId === book) && (!language || r.language === language),
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">YOUR CHAPTER LIBRARY</p>
          <h1>Recorded lectures</h1>
          <p>
            Complete explanations, organized into topics. Ask your AI teacher
            whenever you have a doubt.
          </p>
        </div>
      </div>
      <ErrorBox error={error} />
      <div className="recording-filters">
        <Select
          label="Textbook"
          value={book}
          onChange={(e) => setBook(e.target.value)}
        >
          <option value="">All textbooks</option>
          {catalog.books.map((b) => (
            <option key={b.id} value={b.id}>
              {b.title}
            </option>
          ))}
        </Select>
        <Select
          label="Explanation language"
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
        >
          <option value="">All languages</option>
          {["English", "Hindi", "Hinglish", "Marathi"].map((l) => (
            <option key={l}>{l}</option>
          ))}
        </Select>
      </div>
      <div className="recording-grid">
        {filtered.map((r) => (
          <RecordingCard key={r.id} recording={r} />
        ))}
      </div>
      {!filtered.length && (
        <div className="recording-empty">
          <BookOpen />
          <div>
            <h3>No published lectures for this selection yet</h3>
            <p>
              Chapter recordings appear after preparation and review. Full
              chapter teaching is available through your AI tutor.
            </p>
            <Link className="outline-button" to="/learn/ai-tutor">
              Choose a chapter
            </Link>
          </div>
        </div>
      )}
    </>
  );
}
export function RecordingPlayer() {
  const { id } = useParams(),
    [search, setSearch] = useSearchParams(),
    navigate = useNavigate();
  const [recording, setRecording] = useState(null),
    [topicId, setTopicId] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [intervals, setIntervals] = useState([]);
  const video = useRef(null),
    progress = useRef({
      revision: 0,
      queue: Promise.resolve(),
      last: null,
      range: null,
      blocked: false,
    }),
    initial = useRef(0),
    alive = useRef(true),
    currentTopic = useRef(null);
  useEffect(() => {
    alive.current = true;
    api(`/recordings/${id}`)
      .then(({ recording: r, progress: p }) => {
        if (!alive.current) return;
        setRecording(r);
        const tid = search.get("topic") || p?.topic_id || r.topics[0].id;
        const t = r.topics.find((t) => t.id === tid) || r.topics[0];
        const requested = Number(
          search.get("time") ?? (p?.topic_id === t.id ? p.seconds : 0),
        );
        initial.current = Number.isFinite(requested)
          ? Math.min(t.media.duration, Math.max(0, requested))
          : 0;
        progress.current.revision = p?.revision || 0;
        setIntervals(p?.intervals || []);
        currentTopic.current = t.id;
        setTopicId(t.id);
      })
      .catch((e) => setError(e.message));
    return () => {
      alive.current = false;
      save();
    };
  }, [id]);
  function save() {
    const s = progress.current,
      v = video.current,
      tid = currentTopic.current;
    if (!v || !tid || s.blocked) return;
    const payload = {
      topicId: tid,
      seconds: v.currentTime || 0,
      range: s.range,
    };
    s.range = null;
    s.queue = s.queue
      .catch(() => {})
      .then(async () => {
        if (s.blocked) return;
        try {
          const r = await api(`/recordings/${id}/progress`, {
            method: "PUT",
            body: { ...payload, revision: s.revision },
          });
          s.revision = r.revision;
          if (alive.current) setIntervals(r.intervals);
        } catch (e) {
          s.blocked = true;
          v.pause();
          if (alive.current) setError(e.message);
        }
      });
  }
  function tick() {
    const s = progress.current,
      v = video.current;
    if (!v) return;
    const now = v.currentTime;
    if (s.last !== null && !v.seeking && now >= s.last && now - s.last < 2) {
      if (!s.range) s.range = [s.last, now];
      else s.range[1] = now;
    }
    s.last = now;
    if (s.range && s.range[1] - s.range[0] >= 5) save();
  }
  function choose(tid) {
    video.current?.pause();
    save();
    progress.current.last = null;
    progress.current.range = null;
    initial.current = 0;
    currentTopic.current = tid;
    setTopicId(tid);
    setSearch({ topic: tid });
  }
  async function doubt() {
    if (!video.current) return;
    video.current.pause();
    save();
    setBusy(true);
    try {
      const r = await post(`/recordings/${id}/doubt`, {
        topicId,
        seconds: video.current.currentTime,
      });
      navigate(`/live-class/${r.lessonId}`);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  if (!recording)
    return error ? (
      <ErrorBox error={error} />
    ) : (
      <Spinner text="Opening your lecture…" />
    );
  const topic = recording.topics.find((t) => t.id === topicId);
  const watched = intervals.reduce((n, x) => n + x.end - x.start, 0),
    total = recording.topics.reduce((n, t) => n + t.media.duration, 0);
  return (
    <>
      <Link className="quiet-link" to="/recordings">
        <ArrowLeft size={16} /> Recorded lectures
      </Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow">
            {recording.language.toUpperCase()} EXPLANATION · CLASS 9
          </p>
          <h1>{recording.title}</h1>
          <p>
            {recording.topics.length} topics · {durationLabel(total)} ·{" "}
            {Math.min(100, Math.round((watched / total) * 100))}% watched
          </p>
        </div>
      </div>
      <ErrorBox error={error} />
      <div className="recording-player-layout">
        <section className="recording-screen">
          <video
            key={topicId}
            ref={video}
            controls
            playsInline
            preload="metadata"
            src={topic.media.videoUrl}
            onLoadedMetadata={() => {
              if (video.current) {
                video.current.currentTime = initial.current;
                progress.current.last = null;
              }
            }}
            onTimeUpdate={tick}
            onPause={save}
            onSeeking={() => {
              save();
              progress.current.last = null;
            }}
            onSeeked={() => {
              progress.current.last = null;
            }}
            onEnded={() => {
              save();
              const next = recording.topics[topic.position + 1];
              if (next) choose(next.id);
            }}
          >
            <track
              kind="captions"
              src={topic.media.captionsUrl}
              srcLang={
                recording.language === "Hindi"
                  ? "hi"
                  : recording.language === "Marathi"
                    ? "mr"
                    : "en"
              }
              label={recording.language}
            />
          </video>
          <div className="recording-current">
            <div>
              <small>
                Topic {topic.position + 1} of {recording.topics.length}
              </small>
              <h2>{topic.title}</h2>
            </div>
            <button className="primary" disabled={busy} onClick={doubt}>
              <MessageSquare size={17} />
              {busy ? "Opening your teacher…" : "Ask a doubt"}
            </button>
          </div>
          <p className="muted">
            Your teacher will see this topic and playback position. Return to
            the recording after your question.
          </p>
        </section>
        <nav
          className="recording-playlist"
          aria-label="Recorded chapter topics"
        >
          <h3>Chapter topics</h3>
          {recording.topics.map((t, i) => (
            <button
              key={t.id}
              aria-current={topicId === t.id ? "step" : undefined}
              onClick={() => choose(t.id)}
            >
              <span>{i + 1}</span>
              <div>
                <strong>{t.title}</strong>
                <small>{durationLabel(t.media.duration)}</small>
              </div>
              <Play size={15} />
            </button>
          ))}
        </nav>
      </div>
      <details className="recording-transcript">
        <summary>What this topic covers</summary>
        <ul>
          {topic.plan.objectives.map((o) => (
            <li key={o}>{o}</li>
          ))}
        </ul>
        <p>
          Source PDF pages: {topic.plan.pages.join(", ")}. Captions are
          available in the video controls.
        </p>
      </details>
    </>
  );
}
