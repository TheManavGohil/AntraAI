import React from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Play,
  Bookmark,
  BookOpen,
  Headphones,
  PencilLine,
} from "lucide-react";
import { useApp } from "../App";
import { api } from "../api";
import { ErrorBox, Spinner, useLoad } from "../components";
import SubjectGlyph from "../brand/SubjectGlyph";
export const coreOrder = [
  "Mathematics",
  "Science",
  "Social Science",
  "English",
  "Hindi",
  "Marathi",
];
export function groupedSubjects(books) {
  return coreOrder
    .map((subject) => ({
      subject,
      books: books.filter((b) => b.subject === subject && !b.category),
    }))
    .filter((g) => g.books.length);
}
export function SubjectTile({ group, compact = false }) {
  const { t } = useApp();
  return (
    <Link
      className={`subject-tile ${compact ? "compact" : ""}`}
      to={`/subjects?subject=${encodeURIComponent(group.subject)}`}
    >
      <SubjectGlyph subject={group.subject} />
      <div>
        <h3>{group.subject}</h3>
        <span>
          {group.books.reduce((n, b) => n + b.chapters.length, 0)}{" "}
          {t("chapters")}
          <i>·</i>
          {group.books.length > 1
            ? `${group.books.length} textbooks`
            : group.books[0].title}
        </span>
      </div>
      <ArrowRight size={18} />
    </Link>
  );
}
export default function StudyHome() {
  const { user, catalog, t, experience } = useApp();
  const { data, error } = useLoad(() => api("/dashboard"));
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  const latest = data.lessons.find(
      (l) => l.status === "active" && l.source_book,
    ),
    book = catalog.books.find(
      (b) => b.id === (latest?.source_book || experience.preferred_book),
    ),
    groups = groupedSubjects(catalog.books);
  if (book)
    groups.sort(
      (a, b) =>
        Number(b.subject === book.subject) - Number(a.subject === book.subject),
    );
  const date = new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Kolkata",
  }).format(new Date());
  return (
    <>
      <div className="study-page-heading">
        <div>
          <span className="eyebrow">
            {t("greeting")}, {user.name.split(" ")[0]}
          </span>
          <h1>{t("welcome")}</h1>
          <p>{t("homeHint")}</p>
        </div>
        <time className="study-date">{date}</time>
      </div>
      <div className="home-layout">
        <div className="home-main">
          <section
            className="study-focus"
            data-tour="continue"
            aria-label={t("continue")}
          >
            <div className="focus-copy">
              <span className="focus-label">
                <span /> {latest ? t("continue") : t("available")}
              </span>
              <span className="focus-subject">
                {latest?.subject || book?.subject || t("board")}
              </span>
              <h2>{latest?.topic || "A little clearer. A little further."}</h2>
              <p>
                {latest
                  ? `${latest.current_topic || "Your chapter lesson"} · ${latest.language} explanation`
                  : "Understand your chapter with an AI teacher who takes it one step at a time."}
              </p>
              <Link
                className="primary"
                to={
                  latest
                    ? `/live-class/${latest.id}`
                    : book
                      ? `/subjects?subject=${encodeURIComponent(book.subject)}`
                      : "/subjects"
                }
              >
                {latest ? <Play size={17} /> : <BookOpen size={17} />}{" "}
                {latest ? t("resume") : t("start")}
                <ArrowRight size={17} />
              </Link>
            </div>
            <div className="focus-illustration" aria-hidden="true">
              <svg viewBox="0 0 240 220">
                <path
                  d="M36 175 119 28l85 147Z"
                  fill="#f5edcf"
                  stroke="#1e3875"
                  strokeWidth="2.5"
                />
                <path
                  d="m36 175 83-64 85 64M119 28v147"
                  fill="none"
                  stroke="#1e3875"
                  strokeWidth="1.6"
                  strokeDasharray="5 6"
                />
                <circle
                  cx="119"
                  cy="111"
                  r="8"
                  fill="#f4b544"
                  stroke="#1e3875"
                  strokeWidth="2"
                />
                <path
                  d="M105 175v-14h14"
                  fill="none"
                  stroke="#1e3875"
                  strokeWidth="2"
                />
                <text x="112" y="20">
                  A
                </text>
                <text x="20" y="194">
                  B
                </text>
                <text x="207" y="194">
                  C
                </text>
              </svg>
              <span>ONE IDEA AT A TIME</span>
            </div>
          </section>
          <section className="study-section" data-tour="subject-shelf">
            <div className="section-head">
              <div>
                <span className="eyebrow">
                  A CHAPTER IS A GOOD PLACE TO START
                </span>
                <h2>{t("yourSubjects")}</h2>
              </div>
              <Link className="quiet-link" to="/subjects">
                {t("seeAll")}
                <ArrowRight size={16} />
              </Link>
            </div>
            <div className="subject-shelf">
              {groups.map((g) => (
                <SubjectTile key={g.subject} group={g} />
              ))}
            </div>
          </section>
          <div className="home-shortcuts">
            <Link to="/recordings">
              <Headphones />
              <div>
                <strong>{t("recordings")}</strong>
                <span>Chapter playlists, at your pace</span>
              </div>
              <ArrowRight size={17} />
            </Link>
            <Link to="/practice">
              <PencilLine />
              <div>
                <strong>{t("practice")}</strong>
                <span>Give what you learned a go</span>
              </div>
              <ArrowRight size={17} />
            </Link>
          </div>
        </div>
        <aside className="home-aside">
          <div className="desk-note">
            <span className="eyebrow">YOUR LEARNING, YOUR PACE</span>
            <h2>
              Progress is made <br />
              one idea at a time.
            </h2>
            <p>
              Pause. Ask why. Try again.
              <br />
              There’s room for all of it here.
            </p>
            <div className="note-rule" />
            <Link to="/progress" className="quiet-link">
              {t("progress")}
              <ArrowRight size={16} />
            </Link>
          </div>
          <div className="notebook-preview">
            <span className="small-icon">
              <Bookmark size={19} />
            </span>
            <h3>{t("saved")}</h3>
            <p>Notes, useful explanations and things to come back to.</p>
            <Link to="/notebook" className="quiet-link">
              {t("notebook")}
              <ArrowRight size={16} />
            </Link>
          </div>
          <div className="source-note">
            <BookOpen size={19} />
            <p>
              <strong>Rooted in your textbook.</strong>
              <br />
              Official eBalbharati books.
              <br />
              Explanations in your language.
            </p>
          </div>
        </aside>
      </div>
    </>
  );
}
