import React, { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  FileText,
  Search,
  Trash2,
  Bookmark,
  ChartNoAxesCombined,
  Check,
  Headphones,
  PencilLine,
} from "lucide-react";
import { useApp } from "../App";
import { api } from "../api";
import { useLoad, ErrorBox, Spinner, Select, Modal } from "../components";
import SubjectGlyph from "../brand/SubjectGlyph";
const formatDate = (value) =>
  new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(
    new Date(value.replace(" ", "T") + (value.endsWith("Z") ? "" : "Z")),
  );
export function Notebook() {
  const { catalog, t, notify } = useApp(),
    { data, setData, error } = useLoad(() => api("/library"));
  const [params, setParams] = useSearchParams();
  const subject = params.get("subject") || "",
    kind = params.get("kind") || "all",
    query = params.get("q") || "";
  function update(key, value) {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  }
  const setSubject = (value) => update("subject", value),
    setKind = (value) => update("kind", value),
    setQuery = (value) => update("q", value);
  const [remove, setRemove] = useState(null),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState("");
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  const match = (item) =>
    (!subject ||
      catalog.books.find((b) => b.id === item.book_id)?.subject === subject) &&
    `${item.title} ${item.content || ""}`
      .toLowerCase()
      .includes(query.toLowerCase());
  const notes = data.bookmarks.filter(
    (b) => match(b) && (kind === "all" || b.kind === kind),
  );
  const resources = data.artifacts.filter(
    (a) => match(a) && ["all", "resources"].includes(kind),
  );
  async function deleteNote() {
    setBusy(true);
    setFailure("");
    try {
      await api(`/bookmarks/${remove.id}`, { method: "DELETE" });
      setData((d) => ({
        ...d,
        bookmarks: d.bookmarks.filter((b) => b.id !== remove.id),
      }));
      setRemove(null);
      notify("Note removed");
    } catch (e) {
      setFailure(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="study-page-heading">
        <div>
          <span className="eyebrow">KEEP WHAT HELPS</span>
          <h1>{t("notebook")}</h1>
          <p>Notes, useful explanations and your own little discoveries.</p>
        </div>
        <Link className="outline-button" to="/tools">
          <PencilLine size={17} />
          Create a resource
        </Link>
      </div>
      <div className="notebook-filters">
        <Select
          label="Subject"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
        >
          <option value="">All subjects</option>
          {[...new Set(catalog.books.map((b) => b.subject))].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </Select>
        <label className="search-field">
          <Search size={18} />
          <input
            aria-label="Search saved work"
            placeholder="Find a note or resource"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      <div className="subject-tabs" aria-label="Saved work categories">
        {[
          "all",
          "resources",
          "remember",
          "confused",
          "mistake",
          "bookmark",
        ].map((k) => (
          <button
            key={k}
            className={kind === k ? "active" : ""}
            onClick={() => setKind(k)}
            aria-pressed={kind === k}
          >
            {k === "all"
              ? "All saved work"
              : k.charAt(0).toUpperCase() + k.slice(1)}
          </button>
        ))}
      </div>
      {!notes.length && !resources.length && (
        <div className="honest-empty">
          <Bookmark size={30} />
          <h2>
            {data.artifacts.length || data.bookmarks.length
              ? "No matches this time."
              : "A good idea deserves a place to stay."}
          </h2>
          <p>
            {data.artifacts.length || data.bookmarks.length
              ? "Try another subject or search term."
              : "Save a note during a lesson, or create a chapter resource. You’ll find it here."}
          </p>
          <Link className="primary" to="/subjects">
            Choose a chapter
            <ArrowRight size={16} />
          </Link>
        </div>
      )}
      <div className="antra-notebook-grid">
        {resources.map((a) => (
          <Link className="saved-resource" key={a.id} to={`/resources/${a.id}`}>
            <FileText size={23} />
            <span className="eyebrow">{a.kind.replaceAll("-", " ")}</span>
            <h2>{a.title}</h2>
            <span>{formatDate(a.created_at)}</span>
            <ArrowRight className="resource-arrow" size={18} />
          </Link>
        ))}
        {notes.map((b) => (
          <article className={`saved-note ${b.kind}`} key={b.id}>
            <div className="saved-note-top">
              <span>{b.kind}</span>
              <button
                className="icon-button"
                aria-label={`Delete ${b.title}`}
                onClick={() => setRemove(b)}
              >
                <Trash2 size={16} />
              </button>
            </div>
            <h2>{b.title}</h2>
            <p>{b.content}</p>
            {b.lesson_id && (
              <Link className="quiet-link" to={`/live-class/${b.lesson_id}`}>
                Back to lesson
                <ArrowRight size={15} />
              </Link>
            )}
            <span className="saved-date">{formatDate(b.created_at)}</span>
          </article>
        ))}
      </div>
      {remove && (
        <Modal
          title="Delete this note?"
          onClose={() => !busy && setRemove(null)}
        >
          <p>“{remove.title}” will be removed from your notebook.</p>
          <ErrorBox error={failure} />
          <div className="action-row">
            <button
              className="secondary"
              disabled={busy}
              onClick={() => setRemove(null)}
            >
              Keep note
            </button>
            <button className="primary" disabled={busy} onClick={deleteNote}>
              {busy ? "Removing…" : "Delete note"}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
export function Progress() {
  const { t } = useApp(),
    { data, error } = useLoad(() => api("/dashboard"));
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  const groups = new Map();
  for (const l of data.lessons) {
    const key = l.root_id || l.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(l);
  }
  return (
    <>
      <div className="study-page-heading">
        <div>
          <span className="eyebrow">LOOK HOW FAR YOU’VE COME</span>
          <h1>{t("progress")}</h1>
          <p>Every question and every chapter is part of the journey.</p>
        </div>
        <ChartNoAxesCombined size={35} strokeWidth={1.3} />
      </div>
      <div className="progress-metrics">
        {[
          [data.completed, "Classes completed", Check],
          [data.quizzes, "Quizzes attempted", PencilLine],
          [
            data.recordingProgress.length,
            "Chapter recordings opened",
            Headphones,
          ],
        ].map(([n, label, Icon]) => (
          <div key={label}>
            <Icon size={21} />
            <strong>{n}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <div className="progress-disclaimer">
        Completed means you finished the class. Practice results help you see
        what to revisit.
      </div>
      <section className="study-section">
        <div className="section-head">
          <h2>{t("lessonHistory")}</h2>
          <span className="muted">Latest classes first</span>
        </div>
        <div className="learning-history">
          {[...groups.values()].map((list) => {
            const l = list[0];
            return (
              <article className="history-group" key={l.root_id || l.id}>
                <Link className="history-main" to={`/live-class/${l.id}`}>
                  <SubjectGlyph subject={l.subject} />
                  <div>
                    <span>
                      {l.subject} · {l.language}
                    </span>
                    <h3>{l.topic}</h3>
                    <p>{l.current_topic || formatDate(l.updated_at)}</p>
                  </div>
                  <span className={`history-status ${l.status}`}>
                    {l.status === "completed"
                      ? "Completed"
                      : l.source_book
                        ? "Continue"
                        : "Earlier class"}
                  </span>
                  <ArrowRight size={18} />
                </Link>
                {list.length > 1 && (
                  <details>
                    <summary>
                      {list.length} language versions · earlier explanations and
                      doubts
                    </summary>
                    {list.map((v) => (
                      <Link key={v.id} to={`/live-class/${v.id}`}>
                        {v.language} · {v.current_topic || v.topic}
                        <ArrowRight size={15} />
                      </Link>
                    ))}
                  </details>
                )}
              </article>
            );
          })}
        </div>
        {!data.lessons.length && (
          <div className="honest-empty">
            <BookOpen size={30} />
            <h3>Your first chapter starts here.</h3>
            <p>Your learning history will grow as you study.</p>
            <Link className="primary" to="/subjects">
              Choose a subject
              <ArrowRight size={17} />
            </Link>
          </div>
        )}
      </section>
      {!!data.practiceResults.length && (
        <section className="study-section">
          <h2>Your practice results</h2>
          <div className="practice-results">
            {data.practiceResults.map((a) => (
              <div key={a.id}>
                <PencilLine size={18} />
                <div>
                  <strong>{a.title}</strong>
                  <span>{formatDate(a.created_at)}</span>
                </div>
                <span>
                  {a.score} / {a.total}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
      {!!data.recordingProgress.length && (
        <section className="study-section">
          <h2>Recordings you’ve explored</h2>
          {data.recordingProgress.map((r) => (
            <Link
              key={r.package_id}
              className="resume-card"
              to={`/recordings/${r.package_id}`}
            >
              <Headphones />
              <div>
                <strong>{r.title}</strong>
                <small>{r.language} · continue watching</small>
              </div>
              <ArrowRight size={17} />
            </Link>
          ))}
        </section>
      )}
      <section className="study-section">
        <h2>Learning timeline</h2>
        <div className="timeline">
          {data.events.map((e) => (
            <div key={e.id}>
              <span className="timeline-icon">
                <BookOpen size={17} />
              </span>
              <div>
                <strong>{e.title}</strong>
                <small>{formatDate(e.created_at)}</small>
              </div>
            </div>
          ))}
        </div>
        <p className="learning-points">
          Learning points earned: <strong>{data.xp}</strong>
        </p>
      </section>
    </>
  );
}
