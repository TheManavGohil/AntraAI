import React, { useEffect, useRef, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Check,
  ChevronRight,
  Download,
  FileText,
  Flame,
  Mic,
  MonitorPlay,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
  Volume2,
  X,
  Zap,
} from "lucide-react";
import { useApp } from "./App";
import { api, post, downloadText } from "./api";
import { RecordingShelf } from "./Recordings";
import { defaultTeachingLanguage } from "../shared/teaching-language.mjs";
import ExperiencePreferences from "./experience/ExperiencePreferences";
import SubjectGlyph from "./brand/SubjectGlyph";
import {
  Avatar,
  Empty,
  ErrorBox,
  Modal,
  Section,
  Select,
  Spinner,
  useLoad,
} from "./components";

export const toolList = [
  [
    "concept",
    "Concept Explainer",
    "Clear revision notes, section by section.",
    "📝",
    "Learn & Understand",
  ],
  [
    "explain-back",
    "Explain to AI",
    "Teach it back and get thoughtful feedback.",
    "💬",
    "Learn & Understand",
  ],
  [
    "visualizer",
    "Concept Visualizer",
    "See the connections behind an idea.",
    "🧩",
    "Learn & Understand",
  ],
  [
    "mindmap",
    "Mindmap",
    "Explore a map of linked ideas.",
    "🧠",
    "Learn & Understand",
  ],
  [
    "infographic",
    "Infographic",
    "The key facts in a visual overview.",
    "📊",
    "Learn & Understand",
  ],
  [
    "notes",
    "Summarizer",
    "A concise overview of your topic.",
    "📋",
    "Learn & Understand",
  ],
  [
    "flashcards",
    "Flashcards",
    "Flip, recall and repeat.",
    "🎴",
    "Practice & Master",
  ],
  [
    "formula-sheet",
    "Formula sheet",
    "Formulas, units and worked examples.",
    "√",
    "Practice & Master",
  ],
  [
    "quiz",
    "Quiz me",
    "Test yourself, chapter by chapter.",
    "✅",
    "Practice & Master",
  ],
  [
    "rapid-fire",
    "Rapid Fire",
    "Quick questions against the clock.",
    "⚡",
    "Practice & Master",
  ],
  [
    "mnemonic",
    "Mnemonic",
    "Make tricky ideas easier to remember.",
    "💡",
    "Practice & Master",
  ],
  [
    "prompts",
    "Quick Prompts",
    "Questions to think, write and talk about.",
    "💭",
    "Practice & Master",
  ],
  [
    "podcast",
    "Podcast",
    "A spoken explanation with a transcript.",
    "🎧",
    "Listen & Create",
  ],
  [
    "story",
    "Visual Story",
    "Learn through an original story in visual cards.",
    "🎨",
    "Listen & Create",
  ],
  [
    "vocab",
    "Vocab",
    "Definitions, examples and related words.",
    "📚",
    "Speak & Improve",
  ],
];
export function useStartClass() {
  const nav = useNavigate();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function start(topic, tutor, source = {}) {
    setBusy(true);
    setError("");
    try {
      const r = await post("/lessons", {
        topic,
        tutor,
        ...source,
      });
      nav(
        "/live-class/" +
          r.lesson.id +
          (source.intent === "doubt" ? "?ask=1" : ""),
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return { start, busy, error };
}
function TutorCards({ selected, onSelect }) {
  const { catalog } = useApp();
  return (
    <div className="tutor-cards">
      {catalog.tutors.map((t) => (
        <button
          key={t.id}
          onClick={() => onSelect(t.id)}
          className={"tutor-card " + (selected === t.id ? "selected" : "")}
          style={{ background: t.color }}
        >
          <SubjectGlyph subject={t.subject} />
          {selected === t.id && (
            <span className="selected-check">
              <Check size={13} />
            </span>
          )}
          <span className="tutor-label">
            <strong>{t.subject}</strong>
            <small>{t.name}</small>
          </span>
        </button>
      ))}
    </div>
  );
}
export function ChapterPicker({ books, book, chapter, onBook, onChapter }) {
  return (
    <div className="curriculum-picker">
      <Select
        label="Textbook"
        value={book?.id || ""}
        onChange={(e) => onBook(e.target.value)}
      >
        {!books.length && <option value="">No indexed books available</option>}
        {books.map((b) => (
          <option key={b.id} value={b.id}>
            {b.title}
            {b.languageCourse ? " · Language course" : ""}
          </option>
        ))}
      </Select>
      <Select
        label="Chapter"
        value={chapter}
        onChange={(e) => onChapter(Number(e.target.value))}
      >
        {book?.chapters.map((title, i) => (
          <option key={i} value={i}>
            {i + 1}. {title}
            {book.chapterDetails?.[i]?.ready === false ? " · PDF only" : ""}
          </option>
        ))}
      </Select>
    </div>
  );
}
function StartBox({ tutor, initial = "" }) {
  const { catalog, experience } = useApp();
  const books = catalog.books.filter(
    (b) =>
      (b.subject === tutor.subject || b.tutorId === tutor.id) &&
      b.document.indexed,
  );
  const [bookId, setBookId] = useState(""),
    [chapter, setChapter] = useState(0),
    [topic, setTopic] = useState(initial),
    [languageChoice, setLanguage] = useState(null);
  const book = books.find((b) => b.id === bookId) || books[0];
  const language =
    languageChoice ??
    experience?.subjectLanguages[book?.subject || tutor.subject] ??
    defaultTeachingLanguage(book?.subject || tutor.subject);
  const { start, busy, error } = useStartClass();
  useEffect(() => {
    setChapter(0);
    setTopic("");
    setLanguage(null);
  }, [tutor.id, book?.id]);
  return (
    <div className="chapter-start">
      <p className="curriculum-label">
        Maharashtra State Board · Class 9 · English medium
      </p>
      <ChapterPicker
        books={books}
        book={book}
        chapter={chapter}
        onBook={setBookId}
        onChapter={(i) => {
          setChapter(i);
          setTopic("");
        }}
      />
      <form
        className="ask-box"
        onSubmit={(e) => {
          e.preventDefault();
          start(topic.trim() || book?.chapters[chapter], tutor.id, {
            bookId: book.id,
            chapterIndex: chapter,
            language,
          });
        }}
      >
        <BookOpen size={23} />
        <input
          aria-label="Ask your tutor"
          placeholder="Any question from this chapter (optional)"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          maxLength={500}
        />
        <button
          className="primary"
          disabled={
            busy || !book || book.chapterDetails?.[chapter]?.ready === false
          }
        >
          <MonitorPlay size={17} />
          {busy ? "Starting…" : "Start Live class"}
        </button>
      </form>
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
    </div>
  );
}
export function Home() {
  const { catalog } = useApp();
  const [selected, setSelected] = useState(catalog.tutors[0].id);
  const tutor = catalog.tutors.find((t) => t.id === selected);
  const book = catalog.books.find((b) => b.subject === tutor.subject);
  const { data } = useLoad(() => api("/dashboard"));
  return (
    <>
      <Section
        title="Choose your AI Tutor"
        action={
          <Link className="quiet-link" to="/learn/ai-tutor">
            View All Tutors <ChevronRight size={16} />
          </Link>
        }
      >
        <TutorCards selected={selected} onSelect={setSelected} />
      </Section>
      <StartBox tutor={tutor} />
      <RecordingShelf />
      {data?.lessons.some((l) => l.status === "active" && l.source_book) && (
        <Section title="Pick up where you left off">
          <div className="resume-list">
            {data.lessons
              .filter((l) => l.status === "active" && l.source_book)
              .slice(0, 2)
              .map((l) => (
                <Link
                  className="resume-card"
                  to={"/live-class/" + l.id}
                  key={l.id}
                >
                  <MonitorPlay />
                  <div>
                    <strong>{l.topic}</strong>
                    <small>{l.subject} · Continue class</small>
                  </div>
                  <ChevronRight />
                </Link>
              ))}
          </div>
        </Section>
      )}
      <Section
        title={tutor.subject + " Chapters"}
        subtitle="Learn chapters in live class"
        action={
          <Link
            className="quiet-link"
            to={"/learn/ai-tutor?subject=" + tutor.subject}
          >
            View all <ChevronRight size={16} />
          </Link>
        }
      >
        <div className="chapter-cards">
          {(book?.chapters || []).slice(0, 3).map((c, i) => (
            <div className="chapter-card" key={c}>
              <h3>
                Ch {i + 1} · {c}
              </h3>
              <p>Explore concepts, examples and practice</p>
              <div className="progress-track">
                <span style={{ width: 0 }} />
              </div>
              <Link
                className="outline-button"
                to={
                  "/learn/ai-tutor?subject=" +
                  tutor.subject +
                  "&topic=" +
                  encodeURIComponent(c) +
                  "&book=" +
                  book.id
                }
              >
                Start Learning with {tutor.name.split(" ")[0]}
              </Link>
            </div>
          ))}
        </div>
      </Section>
      <Section
        title="Study tools"
        subtitle="Study smarter with AI-powered tools."
      >
        <div className="tool-grid">
          {[
            "concept",
            "flashcards",
            "formula-sheet",
            "quiz",
            "rapid-fire",
            "explain-back",
          ].map((k) => (
            <ToolCard key={k} tool={toolList.find((t) => t[0] === k)} />
          ))}
          <Link className="tool-card" to="/tools">
            <span className="tool-emoji">▦</span>
            <h3>View All Tools</h3>
            <p>Everything your tutor can make</p>
          </Link>
        </div>
      </Section>
      <Section
        title="My Books"
        subtitle="Read, learn, practice, ask"
        action={
          <Link className="quiet-link" to="/learn/books">
            View all <ChevronRight size={16} />
          </Link>
        }
      >
        <div className="book-row">{book && <BookCard book={book} />}</div>
      </Section>
      <Section
        title="Quick revision"
        subtitle="Understand a concept in under 60 seconds"
        action={
          <Link className="quiet-link" to="/shorts">
            View all <ChevronRight size={16} />
          </Link>
        }
      >
        <div className="short-grid">
          {catalog.books.slice(0, 3).map((s) => (
            <Link
              to={"/shorts?selected=" + s.id}
              className="short-card"
              key={s.id}
            >
              <div style={{ background: s.color }}>
                <span>{s.icon}</span>
                <Play size={21} />
              </div>
              <small>{s.subject}</small>
              <h3>{s.title}</h3>
            </Link>
          ))}
        </div>
      </Section>
    </>
  );
}
function ToolCard({ tool }) {
  return (
    <Link className="tool-card" to={"/tools?tool=" + tool[0]}>
      <span className="tool-emoji">{tool[3]}</span>
      <h3>{tool[1]}</h3>
      <p>{tool[2]}</p>
    </Link>
  );
}
export function Tutors() {
  const { catalog } = useApp();
  const [params, setParams] = useSearchParams();
  const subject = params.get("subject") || "English";
  const tutor =
    catalog.tutors.find((t) => t.subject === subject) || catalog.tutors[0];
  const [selectedBook, setSelectedBook] = useState(params.get("book") || "");
  const matchingBooks = catalog.books.filter(
    (b) =>
      (b.subject === tutor.subject || b.tutorId === tutor.id) &&
      b.document.indexed,
  );
  const book =
    matchingBooks.find((b) => b.id === selectedBook) || matchingBooks[0];
  const [query, setQuery] = useState(""),
    [expanded, setExpanded] = useState(params.get("topic") || "");
  const { start, busy, error } = useStartClass();
  if (!book)
    return (
      <Empty
        title="Textbooks are being prepared"
        description="Choose My Books to read available official PDFs."
      />
    );
  const contextFor = (c) => ({
    bookId: book.id,
    chapterIndex: Math.max(0, book.chapters.indexOf(c)),
  });
  return (
    <>
      <h1>AI Tutor</h1>
      <div className="subject-tabs">
        {catalog.tutors.map((t) => (
          <button
            className={t.id === tutor.id ? "active" : ""}
            key={t.id}
            onClick={() => {
              setParams({ subject: t.subject });
              setExpanded("");
            }}
          >
            {t.subject}
          </button>
        ))}
      </div>
      <p className="curriculum-label">
        Maharashtra State Board · Class 9 · English medium
      </p>
      <Select
        label="Textbook"
        value={book.id}
        onChange={(e) => {
          setSelectedBook(e.target.value);
          setExpanded("");
        }}
      >
        {matchingBooks.map((b) => (
          <option key={b.id} value={b.id}>
            {b.title}
          </option>
        ))}
      </Select>
      <div className="tutor-feature">
        <div>
          <span className="eyebrow">YOUR NEXT DISCOVERY</span>
          <h2>{expanded || book.chapters[0]}</h2>
          <p>{tutor.description}</p>
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              start(
                expanded || book.chapters[0],
                tutor.id,
                contextFor(expanded || book.chapters[0]),
              )
            }
          >
            <Play size={17} />
            Start first lesson
          </button>
        </div>
        <Avatar tutor={tutor} size="large" />
      </div>
      <ErrorBox error={error} />
      <Section
        title="Chapters"
        action={
          <label className="search-field">
            <Search size={18} />
            <input
              aria-label="Search chapters"
              placeholder="Search your chapter"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        }
      >
        <div className="chapter-list">
          {book.chapters
            .filter((c) => c.toLowerCase().includes(query.toLowerCase()))
            .map((c) => (
              <div key={c} className="chapter-list-item">
                <button
                  className="chapter-toggle"
                  onClick={() => setExpanded(expanded === c ? "" : c)}
                >
                  <span className="chapter-number">
                    {book.chapters.indexOf(c) + 1}
                  </span>
                  <div>
                    <h3>{c}</h3>
                    <p>Concepts · Worked examples · Check your understanding</p>
                  </div>
                  <ChevronRight className={expanded === c ? "rotated" : ""} />
                </button>
                {expanded === c && (
                  <div className="chapter-topics">
                    {[
                      "Introduction",
                      "Core concepts",
                      "Worked examples",
                      "Practice and recap",
                    ].map((part) => (
                      <div key={part}>
                        <span>{part}</span>
                        <button
                          className="small-button"
                          disabled={busy}
                          onClick={() =>
                            start(c + ": " + part, tutor.id, contextFor(c))
                          }
                        >
                          <MonitorPlay size={16} />
                          Live class
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
        </div>
      </Section>
      <StartBox tutor={tutor} />
    </>
  );
}
function BookCard({ book }) {
  return (
    <Link to={"/learn/books/" + book.id} className="book-card">
      <div className="book-cover" style={{ background: book.color }}>
        <small>LEARN & DISCOVER</small>
        <SubjectGlyph subject={book.subject} large />
        <strong>{book.title}</strong>
        <small>CLASS {book.grade}</small>
      </div>
      <div>
        <h3>{book.title}</h3>
        <p>
          {book.chapters.length} chapters
          {book.languageCourse ? " · Language course" : ""}
        </p>
        {book.document && (
          <small className="book-document-tag">
            PDF textbook · {book.document.pageCount} pages
          </small>
        )}
        <span className="quiet-link">
          Open book <ChevronRight size={16} />
        </span>
      </div>
    </Link>
  );
}
export function Books() {
  const { catalog } = useApp();
  return (
    <>
      <h1>Textbook library</h1>
      <p className="muted">
        Maharashtra State Board · Class 9 · English medium. Official eBalbharati
        textbooks with multilingual explanations.
      </p>
      <div className="books-grid">
        {catalog.books
          .filter((b) => !b.category)
          .map((b) => (
            <BookCard book={b} key={b.id} />
          ))}
      </div>
      <h2>Additional subjects</h2>
      <p className="muted">
        Choose these according to your school’s subject requirements.
      </p>
      <div className="books-grid">
        {catalog.books
          .filter((b) => b.category)
          .map((b) => (
            <BookCard book={b} key={b.id} />
          ))}
      </div>
    </>
  );
}
export function BookDetail() {
  const { id } = useParams();
  const { catalog } = useApp();
  const book = catalog.books.find((b) => b.id === id);
  const [params, setParams] = useSearchParams();
  const { start, busy, error } = useStartClass();
  const nav = useNavigate();
  if (!book) return <Empty title="Book not found" />;
  const chapter = Math.max(
    0,
    Math.min(
      book.chapters.length - 1,
      Math.trunc(Number(params.get("chapter"))) || 0,
    ),
  );
  const source = book.document
    ? { bookId: book.id, chapterIndex: chapter }
    : {};
  const sourceQuery = book.document
    ? `&book=${encodeURIComponent(book.id)}&chapter=${chapter}`
    : "";
  const documentUrl = book.document
    ? book.document.url + "#page=" + book.document.chapterPages[chapter]
    : "";
  const tutor = catalog.tutors.find((t) =>
    book.tutorId ? t.id === book.tutorId : t.subject === book.subject,
  );
  return (
    <>
      <Link className="back-link" to="/learn/books">
        <ArrowLeft size={16} />
        All books
      </Link>
      <div className="book-detail">
        <div className="book-cover" style={{ background: book.color }}>
          <span>{book.icon}</span>
          <h1>{book.title}</h1>
          <p>Class {book.grade}</p>
        </div>
        <div>
          <span className="eyebrow">
            {book.document ? "YOUR TEXTBOOK" : "YOUR INTERACTIVE STUDY GUIDE"}
          </span>
          <h1>{book.title}</h1>
          <p>
            {book.chapters.length} chapters · Learn with {tutor.name}
          </p>
          {book.board && (
            <p>
              {book.board} · {book.document?.pageCount} PDF pages
            </p>
          )}
          <p className="muted">
            Choose a chapter to start a live explanation, make revision notes,
            or test your understanding.
          </p>
        </div>
      </div>
      <div className="book-layout">
        <div className="book-chapters">
          {book.chapters.map((c, i) => (
            <button
              className={chapter === i ? "active" : ""}
              key={c}
              onClick={() => setParams({ chapter: String(i) })}
            >
              {i + 1}. {c}
            </button>
          ))}
        </div>
        <div className="chapter-detail">
          <span className="eyebrow">CHAPTER {chapter + 1}</span>
          <h2>{book.chapters[chapter]}</h2>
          <p>
            Build understanding step by step with examples, a whiteboard, and
            answers to your questions.
          </p>
          <div className="action-row">
            <button
              className="primary"
              disabled={
                busy ||
                !book.document.indexed ||
                book.chapterDetails[chapter]?.ready === false
              }
              onClick={() => start(book.chapters[chapter], tutor.id, source)}
            >
              <MonitorPlay size={18} />
              Live class
            </button>
            <button
              className="secondary"
              onClick={() =>
                nav(
                  "/tools?tool=notes&topic=" +
                    encodeURIComponent(book.chapters[chapter]) +
                    sourceQuery,
                )
              }
            >
              Create reading notes
            </button>
            <button
              className="secondary"
              onClick={() =>
                nav(
                  "/tools?tool=quiz&topic=" +
                    encodeURIComponent(book.chapters[chapter]) +
                    sourceQuery,
                )
              }
            >
              Practice
            </button>
          </div>
          <ErrorBox error={error} />
          {book.document && (
            <div className="book-reader">
              <div className="reader-toolbar">
                <span>
                  Read chapter · PDF page {book.document.chapterPages[chapter]}
                </span>
                <a
                  className="quiet-link"
                  href={documentUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open PDF
                </a>
              </div>
              <iframe
                key={documentUrl}
                title={book.title + " PDF reader"}
                src={documentUrl}
              />
              <p className="muted">
                If the embedded reader is unavailable in your browser, choose
                Open PDF.
              </p>
              {!book.document.indexed && (
                <p className="notice">
                  The PDF is ready to read. AI lessons from its text need a
                  server text index; see the project setup guide.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
export function Tools() {
  const [params, setParams] = useSearchParams();
  const tool = toolList.find((t) => t[0] === params.get("tool"));
  return (
    <>
      <h1>Study Tools</h1>
      <p className="muted">
        Choose a textbook chapter for every resource. Your notes can be checked
        against that chapter.
      </p>
      {[...new Set(toolList.map((t) => t[4]))].map((group) => (
        <Section title={group} key={group}>
          <div className="tool-grid">
            {toolList
              .filter((t) => t[4] === group)
              .map((t) => (
                <ToolCard tool={t} key={t[0]} />
              ))}
          </div>
        </Section>
      ))}
      {tool && (
        <ResourceForm
          tool={tool}
          initial={params.get("topic") || ""}
          bookId={params.get("book") || undefined}
          chapterIndex={
            params.has("chapter") ? Number(params.get("chapter")) : undefined
          }
          onClose={() => setParams({})}
        />
      )}
    </>
  );
}
export function ResourceForm({
  tool,
  initial = "",
  onClose,
  bookId,
  chapterIndex,
}) {
  const { catalog } = useApp();
  const [topic, setTopic] = useState(initial),
    [source, setSource] = useState(""),
    [selectedBook, setSelectedBook] = useState(bookId || ""),
    [selectedChapter, setSelectedChapter] = useState(chapterIndex ?? 0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const nav = useNavigate();
  const availableBooks = catalog.books.filter((b) => b.document.indexed);
  const selected =
    availableBooks.find((b) => b.id === selectedBook) || availableBooks[0];
  const chapter = Math.min(
    selectedChapter,
    Math.max(0, (selected?.chapters.length || 1) - 1),
  );
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await post("/resources", {
        kind: tool[0],
        topic: topic.trim() || selected.chapters[chapter],
        source,
        bookId: selected.id,
        chapterIndex: chapter,
      });
      nav("/resources/" + r.id);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function upload(e) {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 30000) {
      setError("Choose a text file smaller than 30 KB.");
      return;
    }
    setSource(await file.text());
    if (!topic) setTopic(file.name.replace(/\.[^.]+$/, ""));
  }
  return (
    <Modal title={tool[1]} onClose={onClose}>
      <form onSubmit={submit}>
        <p className="muted">{tool[2]}</p>
        <ChapterPicker
          books={availableBooks}
          book={selected}
          chapter={chapter}
          onBook={(id) => {
            setSelectedBook(id);
            setSelectedChapter(0);
            setTopic("");
          }}
          onChapter={(i) => {
            setSelectedChapter(i);
            setTopic("");
          }}
        />
        <p className="notice">
          References only this textbook chapter. Added notes are student input
          to check, rather than additional sources.
        </p>
        <label className="field">
          Topic or chapter
          <input
            autoFocus
            placeholder={selected?.chapters[chapter] || "Choose a chapter"}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            minLength={2}
            maxLength={500}
            list="chapters"
          />
        </label>
        <datalist id="chapters">
          {catalog.books
            .flatMap((b) => b.chapters)
            .map((c) => (
              <option key={c} value={c} />
            ))}
        </datalist>
        <label className="field">
          {tool[0] === "explain-back"
            ? "Your explanation"
            : "Your explanation or notes to check (optional)"}
          <textarea
            rows={6}
            value={source}
            maxLength={30000}
            onChange={(e) => setSource(e.target.value)}
            required={["explain-back", "video-notes"].includes(tool[0])}
            placeholder={
              tool[0] === "video-notes"
                ? "Paste a transcript you have access to. A video link alone does not provide its contents."
                : "Paste your own notes or study material…"
            }
          />
        </label>
        <label className="upload-label">
          <Upload size={17} />
          Import a .txt or .md file
          <input
            type="file"
            accept=".txt,.md,text/plain,text/markdown"
            onChange={upload}
          />
        </label>
        <ErrorBox error={error} />
        <button
          className="primary full"
          disabled={
            busy ||
            !selected ||
            selected.chapterDetails?.[chapter]?.ready === false
          }
        >
          {busy ? "Creating your resource…" : "Create " + tool[1]}
        </button>
      </form>
    </Modal>
  );
}
export function ResourcePage() {
  const { id } = useParams();
  const { data, setData, error } = useLoad(() => api("/resources/" + id), [id]);
  const [flipped, setFlipped] = useState(false),
    [card, setCard] = useState(0),
    [answers, setAnswers] = useState({}),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState(""),
    [remaining, setRemaining] = useState(60),
    [started, setStarted] = useState(false);
  const { notify } = useApp();
  const submitting = useRef(false);
  useEffect(() => {
    setFlipped(false);
    setCard(0);
    setAnswers({});
    setFailure("");
    setRemaining(60);
    setStarted(false);
  }, [id]);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);
  useEffect(() => {
    if (!started || data?.attempt) return;
    const timer = setInterval(
      () => setRemaining((t) => Math.max(0, t - 1)),
      1000,
    );
    return () => clearInterval(timer);
  }, [started, data?.attempt]);
  useEffect(() => {
    if (started && remaining === 0 && !data?.attempt && !submitting.current)
      submit();
  }, [remaining, started]);
  async function submit() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setFailure("");
    try {
      const qs = data.artifact.content.questions;
      await post("/resources/" + id + "/submit", {
        answers: qs.map((_, i) => answers[i] ?? -1),
      });
      setData(await api("/resources/" + id));
      setStarted(false);
    } catch (e) {
      setFailure(e.message);
      setStarted(false);
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  }
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  const { artifact: a, attempt } = data;
  const c = a.content;
  const quiz = ["quiz", "rapid-fire"].includes(a.kind),
    rapid = a.kind === "rapid-fire";
  const exportText = [
    c.title,
    c.summary,
    ...c.sections.map((s) => s.heading + "\n" + s.body),
    ...c.cards.map((s) => s.front + "\n" + s.back),
    ...c.questions.map(
      (q) =>
        q.question +
        "\n" +
        q.choices.join("\n") +
        (q.explanation ? "\n" + q.explanation : ""),
    ),
  ].join("\n\n");
  return (
    <>
      <Link to="/library" className="back-link">
        <ArrowLeft size={16} />
        My Library
      </Link>
      <div className="section-head">
        <div>
          <span className="eyebrow">{a.kind.replaceAll("-", " ")}</span>
          <h1>{a.title}</h1>
        </div>
        <button
          className="secondary"
          onClick={() => downloadText(a.title + ".txt", exportText)}
        >
          <Download size={17} />
          Export
        </button>
      </div>
      <p className="resource-summary">{c.summary}</p>
      {c.practice && (
        <p className="curriculum-label">
          AI-generated practice based on your textbook chapter
        </p>
      )}
      {c.source && (
        <p className="notice">
          Based on {c.source.title}, “{c.source.chapter}” · PDF pages{" "}
          {c.source.pageNumbers.map((page, i) => (
            <React.Fragment key={page}>
              {i > 0 ? ", " : ""}
              <a
                href={
                  (c.source.documentUrl ||
                    `/api/books/${c.source.bookId}/document`) +
                  "#page=" +
                  page
                }
                target="_blank"
                rel="noreferrer"
              >
                {page}
              </a>
            </React.Fragment>
          ))}
          .{" "}
          <Link
            to={`/learn/books/${c.source.bookId}?chapter=${c.source.chapterIndex}`}
          >
            Read chapter
          </Link>
        </p>
      )}
      {a.kind === "podcast" && (
        <button
          className="primary"
          onClick={() => {
            if (!window.speechSynthesis) {
              notify("Speech playback is unavailable in this browser.");
              return;
            }
            speechSynthesis.cancel();
            const u = new SpeechSynthesisUtterance(exportText);
            speechSynthesis.speak(u);
          }}
        >
          <Volume2 size={18} />
          Listen to AI-generated explanation
        </button>
      )}
      {["mindmap", "visualizer"].includes(a.kind) ? (
        <div className="mindmap">
          <div className="mindmap-center">{c.title}</div>
          <div>
            {c.sections.map((s) => (
              <article key={s.heading}>
                <h3>{s.heading}</h3>
                <p>{s.body}</p>
              </article>
            ))}
          </div>
        </div>
      ) : (
        <div
          className={
            "resource-sections " +
            (["infographic", "story"].includes(a.kind) ? "visual-sections" : "")
          }
        >
          {c.sections.map((s, i) => (
            <article key={i}>
              <h2>{s.heading}</h2>
              <p>{s.body}</p>
            </article>
          ))}
        </div>
      )}
      {c.cards.length > 0 && (
        <div className="flashcards">
          <p>
            {card + 1} of {c.cards.length}
          </p>
          <button
            className={"flashcard " + (flipped ? "flipped" : "")}
            onClick={() => setFlipped(!flipped)}
            aria-label="Flip flashcard"
          >
            <small>{flipped ? "ANSWER" : "QUESTION"}</small>
            <h2>{flipped ? c.cards[card].back : c.cards[card].front}</h2>
            <span>Click to flip</span>
          </button>
          <div className="action-row">
            <button
              className="secondary"
              disabled={card === 0}
              onClick={() => {
                setCard(card - 1);
                setFlipped(false);
              }}
            >
              Previous
            </button>
            <button
              className="secondary"
              disabled={card === c.cards.length - 1}
              onClick={() => {
                setCard(card + 1);
                setFlipped(false);
              }}
            >
              Next card
            </button>
          </div>
        </div>
      )}
      {quiz && (
        <>
          <div className="quiz-status">
            {attempt ? (
              <h2>
                You scored {attempt.score} / {attempt.total}
              </h2>
            ) : rapid ? (
              <>
                {!started ? (
                  <button
                    className="primary"
                    onClick={() => {
                      setRemaining(60);
                      setStarted(true);
                    }}
                  >
                    Start 60-second challenge
                  </button>
                ) : (
                  <span>
                    Time remaining: <strong>{remaining}s</strong>
                  </span>
                )}
              </>
            ) : (
              <h2>Check your understanding</h2>
            )}
          </div>
          {(!rapid || started || attempt) &&
            c.questions.map((q, i) => (
              <fieldset className="question-card" key={i}>
                <legend>
                  {i + 1}. {q.question}
                </legend>
                {q.choices.map((option, j) => (
                  <label
                    key={j}
                    className={
                      "answer-option " +
                      (attempt && j === q.answer ? "correct" : "") +
                      (attempt && attempt.answers[i] === j && j !== q.answer
                        ? " incorrect"
                        : "")
                    }
                  >
                    <input
                      type="radio"
                      name={"q" + i}
                      checked={
                        attempt ? attempt.answers[i] === j : answers[i] === j
                      }
                      disabled={!!attempt || busy}
                      onChange={() => setAnswers({ ...answers, [i]: j })}
                    />
                    {option}
                  </label>
                ))}
                {attempt && (
                  <p className="answer-explanation">{q.explanation}</p>
                )}
              </fieldset>
            ))}
          {!attempt && (!rapid || started) && (
            <button
              className="primary"
              disabled={
                busy ||
                (!rapid && Object.keys(answers).length !== c.questions.length)
              }
              onClick={submit}
            >
              {busy ? "Checking…" : "Submit answers"}
            </button>
          )}
          <ErrorBox error={failure} />
        </>
      )}
    </>
  );
}
export function Practice() {
  const { catalog } = useApp();
  const [tool, setTool] = useState(null),
    [topic, setTopic] = useState(""),
    [practiceBook, setPracticeBook] = useState(undefined);
  return (
    <>
      <h1>Practice</h1>
      <p className="muted">
        Daily practice, chapter tests, and questions that help things click.
      </p>
      <div className="practice-resource-links">
        <Link className="outline-button" to="/tools">
          <BookOpen size={17} />
          Study tools
        </Link>
        <Link className="outline-button" to="/shorts">
          <Play size={17} />
          Quick revision
        </Link>
      </div>
      <Section
        title="Today’s practice"
        subtitle={new Intl.DateTimeFormat("en-IN", {
          weekday: "long",
          day: "numeric",
          month: "short",
        }).format(new Date())}
      >
        <div className="practice-grid">
          {catalog.tutors.map((t) => (
            <button
              className="practice-card"
              key={t.id}
              onClick={() => {
                const book = catalog.books.find((b) => b.subject === t.subject);
                setPracticeBook(book?.id);
                setTopic(book?.chapters[0] || "");
                setTool("quiz");
              }}
            >
              <Avatar tutor={t} />
              <h3>{t.subject}</h3>
              <p>Choose a chapter to practise</p>
              <span className="quiet-link">
                Start practice <Play size={15} />
              </span>
            </button>
          ))}
        </div>
      </Section>
      <Section title="Test & Explore">
        <div className="practice-grid">
          {[
            [
              "Chapter Test",
              "One chapter at a time. Short and focused.",
              "quiz",
            ],
            ["Revision Quiz", "Revise a selected textbook chapter.", "quiz"],
            [
              "Rapid Fire",
              "60 seconds. How much can you recall?",
              "rapid-fire",
            ],
          ].map(([name, desc, k]) => (
            <button
              key={name}
              className="practice-card"
              onClick={() => {
                setTopic("");
                setPracticeBook(undefined);
                setTool(k);
              }}
            >
              <span className="tool-emoji">
                {k === "rapid-fire" ? "⚡" : "📝"}
              </span>
              <h2>{name}</h2>
              <p>{desc}</p>
            </button>
          ))}
        </div>
      </Section>
      {tool && (
        <ResourceForm
          tool={toolList.find((t) => t[0] === tool)}
          initial={topic}
          bookId={practiceBook}
          chapterIndex={0}
          onClose={() => setTool(null)}
        />
      )}
    </>
  );
}
export function Library() {
  const { data, setData, error } = useLoad(() => api("/library"));
  const [filter, setFilter] = useState("all");
  const { notify } = useApp();
  async function remove(id) {
    try {
      await api("/bookmarks/" + id, { method: "DELETE" });
      setData({
        ...data,
        bookmarks: data.bookmarks.filter((b) => b.id !== id),
      });
      notify("Note removed");
    } catch (e) {
      notify(e.message);
    }
  }
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  return (
    <>
      <h1>Notebook</h1>
      <p className="muted">
        Your study resources, saved ideas and sticky notes, in one place.
      </p>
      <div className="subject-tabs">
        {[
          "all",
          "resources",
          "remember",
          "confused",
          "mistake",
          "bookmark",
        ].map((f) => (
          <button
            className={filter === f ? "active" : ""}
            key={f}
            onClick={() => setFilter(f)}
          >
            {f === "all" ? "All" : f[0].toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>
      {!data.artifacts.length && !data.bookmarks.length ? (
        <Empty
          title="Your library is empty"
          description="Create a resource or save a class note and it will show up here."
        >
          <Link className="primary" to="/tools">
            Explore study tools
          </Link>
        </Empty>
      ) : (
        <div className="library-grid">
          {["all", "resources"].includes(filter) &&
            data.artifacts.map((a) => (
              <Link
                key={a.id}
                to={"/resources/" + a.id}
                className="library-card"
              >
                <FileText />
                <small>{a.kind.replaceAll("-", " ")}</small>
                <h3>{a.title}</h3>
                <p>{new Date(a.created_at + "Z").toLocaleDateString()}</p>
              </Link>
            ))}
          {data.bookmarks
            .filter((b) => filter === "all" || b.kind === filter)
            .map((b) => (
              <article className={"sticky " + b.kind} key={b.id}>
                <button
                  className="icon-button"
                  aria-label={"Delete " + b.title}
                  onClick={() => remove(b.id)}
                >
                  <Trash2 size={16} />
                </button>
                <small>{b.kind}</small>
                <h3>{b.title}</h3>
                <p>{b.content}</p>
              </article>
            ))}
        </div>
      )}
    </>
  );
}
export function Activity() {
  const { data, error } = useLoad(() => api("/dashboard"));
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  const days = new Set(data.events.map((e) => e.created_at.slice(0, 10)));
  return (
    <>
      <h1>Progress</h1>
      <p className="muted">
        Track your learning and revisit what you have done.
      </p>
      <div className="stat-grid">
        {[
          [data.xp, "XP earned", "⚡"],
          [data.completed, "Classes completed", "🎓"],
          [data.quizzes, "Quizzes attempted", "📝"],
          [days.size, "Active study days", "🔥"],
        ].map(([n, label, emoji]) => (
          <div className="stat" key={label}>
            <span>{emoji}</span>
            <strong>{n}</strong>
            <p>{label}</p>
          </div>
        ))}
      </div>
      <Section title="Your classes">
        <div className="resume-list">
          {data.lessons.map((l) => (
            <Link key={l.id} className="resume-card" to={"/live-class/" + l.id}>
              <MonitorPlay />
              <div>
                <strong>{l.topic}</strong>
                <small>
                  {l.subject} ·{" "}
                  {!l.source_book ? "Earlier class · Read-only" : l.status}
                </small>
              </div>
              <ChevronRight />
            </Link>
          ))}
        </div>
        {!data.lessons.length && (
          <p className="muted">
            Start a live class to begin your learning history.
          </p>
        )}
      </Section>
      <Section title="Learning timeline">
        <div className="timeline">
          {data.events.map((e) => (
            <div key={e.id}>
              <span className="timeline-icon">
                {e.kind === "quiz" ? "📝" : e.kind === "resource" ? "📚" : "🎓"}
              </span>
              <div>
                <strong>{e.title}</strong>
                <small>{new Date(e.created_at + "Z").toLocaleString()}</small>
              </div>
              {e.xp > 0 && <span className="pill xp">+{e.xp} XP</span>}
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}
export function Shorts() {
  const { catalog } = useApp();
  const [selected, setSelected] = useState(null);
  return (
    <>
      <h1>Quick revision</h1>
      <p className="muted">
        Create a short chapter recap from your official textbook.
      </p>
      <div className="short-grid">
        {catalog.books
          .filter((b) => b.document.indexed)
          .map((book) => (
            <button
              className="short-card"
              key={book.id}
              onClick={() => setSelected(book)}
            >
              <div style={{ background: book.color }}>
                <span>{book.icon}</span>
                <Play size={21} />
              </div>
              <small>{book.subject}</small>
              <h3>{book.title}</h3>
              <p>Choose a chapter for a quick recap</p>
            </button>
          ))}
      </div>
      {selected && (
        <ResourceForm
          tool={toolList.find((t) => t[0] === "concept")}
          bookId={selected.id}
          chapterIndex={0}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}
export function Profile() {
  const { user, setUser, config, notify } = useApp();
  const [form, setForm] = useState({
      name: user.name,
      board: "Maharashtra State Board",
      grade: 9,
      medium: "English",
      language: user.language,
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api("/me", { method: "PATCH", body: form });
      setUser(r.user);
      notify("Profile updated");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h1>Account</h1>
      <p className="muted">Your profile and learning preferences.</p>
      <div className="profile-grid">
        <form className="profile-card" onSubmit={save}>
          <div className="profile-avatar">
            {user.name.slice(0, 2).toUpperCase()}
          </div>
          <label className="field">
            Name
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
              maxLength={80}
            />
          </label>
          <label className="field">
            Email
            <input value={user.email} readOnly />
          </label>
          <div className="form-row">
            <Select
              label="Board"
              value={form.board}
              onChange={(e) => setForm({ ...form, board: e.target.value })}
            >
              {["Maharashtra State Board"].map((b) => (
                <option key={b}>{b}</option>
              ))}
            </Select>
            <Select
              label="Class"
              value={form.grade}
              onChange={(e) =>
                setForm({ ...form, grade: Number(e.target.value) })
              }
            >
              {[9].map((g) => (
                <option key={g} value={g}>
                  Class {g}
                </option>
              ))}
            </Select>
          </div>
          <Select
            label="Explanation language"
            value={form.language}
            onChange={(e) => setForm({ ...form, language: e.target.value })}
          >
            {["English", "Hindi", "Hinglish", "Marathi"].map((l) => (
              <option key={l}>{l}</option>
            ))}
          </Select>
          <ErrorBox error={error} />
          <button className="primary" disabled={busy}>
            {busy ? "Saving…" : "Save profile"}
          </button>
          <button
            className="text-button"
            type="button"
            onClick={async () => {
              try {
                await post("/auth/logout", {});
                setUser(null);
              } catch (e) {
                setError(e.message);
              }
            }}
          >
            Sign out
          </button>
        </form>
        <div>
          <ExperiencePreferences />
          <div className="profile-card">
            <h2>Your learning services</h2>
            <div className="service-line">
              <span>AI tutoring</span>
              <span className={"status " + (config.ai ? "ready" : "")}>
                {config.ai ? "Available" : "Temporarily unavailable"}
              </span>
            </div>
            <div className="service-line">
              <span>Email delivery</span>
              <span className={"status " + (config.email ? "ready" : "")}>
                {config.email ? "Connected" : "Local terminal"}
              </span>
            </div>
            {config.development && !config.ai && (
              <p className="notice">
                Your AI teacher is temporarily unavailable. You can still read
                your textbooks and return to saved notes.
              </p>
            )}
            <p className="muted">
              Maharashtra State Board · Class 9 · English medium. Explanations
              and practice follow your selected official textbook chapter.
              Classes 5–10 are planned; Class 9 is available now.
            </p>
          </div>
          <div className="profile-card">
            <h2>About AntraAI</h2>
            <p>
              An independent learning application. Your lessons and saved
              resources are stored in this app’s database.
            </p>
            <p className="muted">
              Return to any saved class from Progress, or find your notes in
              Notebook.
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
