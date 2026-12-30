import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  Search,
  ChevronLeft,
  BookOpen,
  Headphones,
} from "lucide-react";
import { useApp } from "../App";
import { Select } from "../components";
import SubjectGlyph from "../brand/SubjectGlyph";
import { groupedSubjects, SubjectTile } from "./StudyHome";
export default function Subjects() {
  const { catalog, t } = useApp(),
    [params, setParams] = useSearchParams();
  const subject = params.get("subject");
  const groups = groupedSubjects(catalog.books);
  const books = catalog.books.filter((b) => b.subject === subject);
  const book = books.find((b) => b.id === params.get("book")) || books[0];
  const query = params.get("q") || "";
  function search(q) {
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (q) n.set("q", q);
        else n.delete("q");
        return n;
      },
      { replace: true },
    );
  }
  if (!subject || !book)
    return (
      <>
        <div className="study-page-heading">
          <div>
            <span className="eyebrow">
              {t("standard")} · {t("englishMedium")}
            </span>
            <h1>{t("subjects")}</h1>
            <p>{t("subjectHint")}</p>
          </div>
          <Link className="outline-button" to="/recordings">
            <Headphones size={17} />
            {t("recordings")}
          </Link>
        </div>
        <section className="study-section" data-tour="subjects">
          <h2>{t("mainSubjects")}</h2>
          <div className="subject-shelf subject-shelf-large">
            {groups.map((g) => (
              <SubjectTile group={g} key={g.subject} />
            ))}
          </div>
        </section>
        <section className="study-section">
          <h2>{t("additional")}</h2>
          <div className="additional-subjects">
            {catalog.books
              .filter((b) => b.category)
              .map((b) => (
                <Link
                  key={b.id}
                  to={`/subjects?subject=${encodeURIComponent(b.subject)}`}
                >
                  <SubjectGlyph subject={b.subject} />
                  <div>
                    <h3>{b.title}</h3>
                    <p>
                      {b.chapters.length} {t("chapters")}
                    </p>
                  </div>
                  <ArrowRight size={17} />
                </Link>
              ))}
          </div>
        </section>
        <div className="textbook-directory">
          <BookOpen />
          <div>
            <h3>Prefer to start with a textbook?</h3>
            <p>Open the official PDFs, browse chapters and find your place.</p>
          </div>
          <Link className="quiet-link" to="/learn/books">
            All textbooks
            <ArrowRight size={16} />
          </Link>
        </div>
      </>
    );
  const tutor = catalog.tutors.find((t) =>
    book.tutorId ? t.id === book.tutorId : t.subject === book.subject,
  );
  return (
    <>
      <Link className="back-link" to="/subjects">
        <ChevronLeft size={17} />
        All subjects
      </Link>
      <div className="subject-title">
        <SubjectGlyph subject={subject} large />
        <div>
          <span className="eyebrow">
            {t("board")} · {t("standard")}
          </span>
          <h1>{subject}</h1>
          <p>
            {book.title} · {tutor?.name}, {t("aiTeacher")}
          </p>
        </div>
      </div>
      <div className="chapter-list-toolbar">
        {books.length > 1 && (
          <Select
            label="Textbook"
            value={book.id}
            onChange={(e) => setParams({ subject, book: e.target.value })}
          >
            {books.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title}
              </option>
            ))}
          </Select>
        )}
        <label className="search-field">
          <Search size={19} />
          <input
            aria-label="Search chapters"
            placeholder={t("search")}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <span>
          {book.chapters.length} {t("chapters")}
        </span>
      </div>
      <div className="chapter-list">
        {book.chapters
          .map((title, i) => ({ title, i }))
          .filter((c) => c.title.toLowerCase().includes(query.toLowerCase()))
          .map(({ title, i }) => (
            <Link
              className="chapter-row"
              key={i}
              to={`/subjects/${book.id}/chapters/${i}`}
            >
              <span className="chapter-number">
                {String(i + 1).padStart(2, "0")}
              </span>
              <div>
                <h2>{title}</h2>
                <span>
                  {book.chapterDetails[i]?.ready
                    ? "Learn · Read · Practise"
                    : "Read textbook · Teaching preparation needed"}
                </span>
              </div>
              <ArrowRight size={20} />
            </Link>
          ))}
      </div>
      {!book.chapters.some((c) =>
        c.toLowerCase().includes(query.toLowerCase()),
      ) && <p className="empty">{t("noMatch")}</p>}
    </>
  );
}
