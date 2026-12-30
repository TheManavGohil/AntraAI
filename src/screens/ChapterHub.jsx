import React, { useEffect, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Play,
  MessageSquare,
  Headphones,
  PencilLine,
  ExternalLink,
} from "lucide-react";
import { useApp } from "../App";
import { api } from "../api";
import { Select, ErrorBox, Spinner } from "../components";
import { useStartClass, ResourceForm, toolList } from "../pages";
import SubjectGlyph from "../brand/SubjectGlyph";
import { defaultTeachingLanguage } from "../../shared/teaching-language.mjs";
export default function ChapterHub() {
  const { bookId, chapterIndex } = useParams(),
    { catalog, t, experience } = useApp();
  const nav = useNavigate(),
    [params, setParams] = useSearchParams();
  const book = catalog.books.find((b) => b.id === bookId),
    index = Number(chapterIndex);
  const [language, setLanguage] = useState(
    () =>
      experience.subjectLanguages[book?.subject] ||
      defaultTeachingLanguage(book?.subject),
  );
  const [recordings, setRecordings] = useState(null),
    [error, setError] = useState(""),
    [tool, setTool] = useState(null);
  const { start, busy, error: startError } = useStartClass();
  useEffect(() => {
    let active = true;
    api("/recordings")
      .then((r) => active && setRecordings(r.recordings))
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, []);
  if (!book || !Number.isInteger(index) || !book.chapters[index])
    return (
      <div className="empty">
        <h1>Chapter not found</h1>
        <Link to="/subjects">Choose a subject</Link>
      </div>
    );
  const title = book.chapters[index],
    tutor = catalog.tutors.find((t) =>
      book.tutorId ? t.id === book.tutorId : t.subject === book.subject,
    ),
    ready = book.chapterDetails[index]?.ready;
  const tab = ["learn", "watch", "read", "practice"].includes(params.get("tab"))
    ? params.get("tab")
    : "learn";
  const available =
    recordings?.filter(
      (r) =>
        r.bookId === book.id &&
        r.chapterIndex === index &&
        r.language === language,
    ) || [];
  const documentUrl =
    book.document.url + `#page=${book.document.chapterPages[index]}`;
  return (
    <>
      <Link
        className="back-link"
        to={`/subjects?subject=${encodeURIComponent(book.subject)}&book=${book.id}`}
      >
        <ArrowLeft size={16} />
        {book.subject} chapters
      </Link>
      <div className="chapter-hub-title">
        <div>
          <span className="eyebrow">
            {t("chapter")} {String(index + 1).padStart(2, "0")} ·{" "}
            {t("standard")}
          </span>
          <h1>{title}</h1>
          <p>
            {book.title} · {t("board")}
          </p>
        </div>
        <SubjectGlyph subject={book.subject} large />
      </div>
      <div
        className="chapter-hub-tabs"
        role="tablist"
        aria-label="Chapter activities"
      >
        {[
          ["learn", t("learn"), Play],
          ["watch", t("watch"), Headphones],
          ["read", t("read"), BookOpen],
          ["practice", t("practice"), PencilLine],
        ].map(([id, label, Icon]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            aria-controls={`chapter-panel-${id}`}
            onClick={() => setParams({ tab: id })}
          >
            <Icon size={18} />
            {label}
          </button>
        ))}
      </div>
      <section
        className="chapter-hub-panel"
        id={`chapter-panel-${tab}`}
        role="tabpanel"
      >
        {tab === "learn" && (
          <div className="chapter-learn-grid">
            <div>
              <span className="eyebrow">LET’S MAKE IT MAKE SENSE</span>
              <h2>
                A chapter. A conversation.
                <br />A clearer understanding.
              </h2>
              <p>{t("chapterHint")}</p>
              <div className="teacher-identity">
                <SubjectGlyph subject={book.subject} />
                <div>
                  <strong>{tutor?.name}</strong>
                  <span>
                    {book.subject} · {t("aiTeacher")}
                  </span>
                </div>
              </div>
            </div>
            <div className="chapter-launch">
              <Select
                label="Explanation language"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
              >
                {catalog.curriculum.languages.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </Select>
              <button
                className="primary full"
                disabled={busy || !ready}
                onClick={() =>
                  start(title, tutor.id, {
                    bookId: book.id,
                    chapterIndex: index,
                    language,
                  })
                }
              >
                <Play size={17} />
                {busy ? "Opening your class…" : t("learn")}
                <ArrowRight size={17} />
              </button>
              <button
                className="outline-button full"
                disabled={busy || !ready}
                onClick={() =>
                  start(title, tutor.id, {
                    bookId: book.id,
                    chapterIndex: index,
                    language,
                    intent: "doubt",
                  })
                }
              >
                <MessageSquare size={17} />
                {t("ask")}
              </button>
              <p>
                Full explanations, useful examples and time for your questions.
              </p>
              {!ready && (
                <p className="notice">
                  Teaching for this chapter needs preparation. You can read the
                  official textbook now.
                </p>
              )}
              <ErrorBox error={startError} />
            </div>
          </div>
        )}
        {tab === "watch" && (
          <>
            <h2>{t("watch")}</h2>
            <Select
              label="Explanation language"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
            >
              {catalog.curriculum.languages.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </Select>
            <ErrorBox error={error} />
            {!recordings && !error ? (
              <Spinner text="Finding chapter recordings…" />
            ) : available.length ? (
              <div className="recording-grid">
                {available.map((r) => (
                  <Link
                    key={r.id}
                    className="recording-card"
                    to={`/recordings/${r.id}`}
                  >
                    <Headphones />
                    <h3>{r.title}</h3>
                    <span>
                      {r.topics.length} topics · {r.language}
                    </span>
                    <span className="quiet-link">
                      Watch chapter
                      <ArrowRight size={16} />
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="honest-empty">
                <Headphones size={32} />
                <h3>This chapter’s recording isn’t ready yet.</h3>
                <p>
                  You can learn the complete chapter with your AI teacher now.
                </p>
                <button
                  className="primary"
                  onClick={() => setParams({ tab: "learn" })}
                >
                  Learn with teacher
                  <ArrowRight size={17} />
                </button>
              </div>
            )}
          </>
        )}
        {tab === "read" && (
          <>
            <div className="reader-toolbar">
              <h2>{t("read")}</h2>
              <a
                className="quiet-link"
                href={documentUrl}
                target="_blank"
                rel="noreferrer"
              >
                Open PDF
                <ExternalLink size={16} />
              </a>
            </div>
            <iframe
              title={`${title} — official textbook`}
              src={documentUrl}
              className="chapter-pdf"
            />
            <p className="muted">
              Official eBalbharati textbook · PDF page{" "}
              {book.document.chapterPages[index]}
            </p>
          </>
        )}
        {tab === "practice" && (
          <>
            <h2>Give your understanding a try.</h2>
            <p>
              Generate a quiz, revision notes or flashcards for this chapter.
            </p>
            <div className="practice-options">
              {[
                ["quiz", "Chapter quiz"],
                ["notes", "Revision notes"],
                ["flashcards", "Flashcards"],
              ].map(([id, label]) => (
                <button
                  className="outline-button"
                  key={id}
                  onClick={() => setTool(id)}
                >
                  <PencilLine size={18} />
                  {label}
                  <ArrowRight size={16} />
                </button>
              ))}
            </div>
          </>
        )}
      </section>
      <p className="chapter-source-note">
        <BookOpen size={16} />
        Based on the official textbook. You can check source pages during every
        lesson.
      </p>
      {tool && (
        <ResourceForm
          tool={toolList.find((t) => t[0] === tool)}
          initial={title}
          bookId={book.id}
          chapterIndex={index}
          onClose={() => setTool(null)}
        />
      )}
    </>
  );
}
