import React, { useState } from "react";
import { ArrowRight, ArrowLeft, Check, BookOpen } from "lucide-react";
import Brand from "../brand/Brand";
import SubjectGlyph from "../brand/SubjectGlyph";
import { defaultTeachingLanguage } from "../../shared/teaching-language.mjs";
import { Select, ErrorBox } from "../components";
import { translate } from "./i18n";

export default function Onboarding({ user, catalog, experience, save }) {
  const [step, setStep] = useState(experience.setup_step || 0),
    [name, setName] = useState(user.name),
    [locale, setLocale] = useState(experience.locale),
    [preferences, setPreferences] = useState(experience.subjectLanguages),
    [book, setBook] = useState(experience.preferred_book || ""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const t = (key) => translate(locale, key);
  const subjects = [
    ...new Map(
      catalog.books.filter((b) => !b.category).map((b) => [b.subject, b]),
    ).values(),
  ];
  async function move(next, complete = false, chosen = book) {
    setBusy(true);
    setError("");
    try {
      await save({
        name: name.trim() || user.name,
        locale,
        subjectLanguages: preferences,
        preferred_book: chosen,
        setup_step: Math.min(next, 2),
        setup_status: complete ? "completed" : "in_progress",
        grade: 9,
      });
      setStep(next);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="setup-page">
      <header>
        <Brand />
        <span>Maharashtra Board · Standard 9</span>
      </header>
      <div className="setup-layout">
        <aside className="setup-intro">
          <span className="eyebrow">{t("yourSpace")}</span>
          <h1>{t("setupTitle")}</h1>
          <p>{t("setupHint")}</p>
          <ol className="setup-steps">
            {["Your study space", "Your languages", "Your first subject"].map(
              (label, i) => (
                <li
                  key={label}
                  className={step === i ? "current" : step > i ? "done" : ""}
                >
                  <span>{step > i ? <Check size={16} /> : i + 1}</span>
                  {label}
                </li>
              ),
            )}
          </ol>
          <p className="setup-footnote">
            Built for Standards 5–10.
            <br />
            Standard 9 is available today.
          </p>
        </aside>
        <section className="setup-card" aria-labelledby="setup-title">
          <span className="eyebrow">{step + 1} / 3</span>
          {step === 0 && (
            <>
              <h2 id="setup-title">{t("name")}</h2>
              <label className="field">
                Preferred name
                <input
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={80}
                  autoComplete="given-name"
                />
              </label>
              <div className="curriculum-confirm">
                <BookOpen />
                <div>
                  <strong>{t("board")}</strong>
                  <p>{t("englishMedium")}</p>
                </div>
                <span className="tag">{t("standard")}</span>
              </div>
              <p className="muted">
                Standards 5–8 and 10 are coming later. Your lessons use the
                official Standard 9 textbooks.
              </p>
            </>
          )}
          {step === 1 && (
            <>
              <h2 id="setup-title">{t("languageTitle")}</h2>
              <Select
                label={t("uiLanguage")}
                value={locale}
                onChange={(e) => setLocale(e.target.value)}
              >
                <option value="en">English</option>
                <option value="hi">हिन्दी</option>
                <option value="mr">मराठी</option>
              </Select>
              <p className="muted">{t("languageHint")}</p>
              <div className="setup-language-list">
                {subjects.map((b) => (
                  <Select
                    key={b.subject}
                    label={b.subject}
                    value={preferences[b.subject] || ""}
                    onChange={(e) =>
                      setPreferences((p) => {
                        const next = { ...p };
                        if (e.target.value) next[b.subject] = e.target.value;
                        else delete next[b.subject];
                        return next;
                      })
                    }
                  >
                    <option value="">
                      {t("default")} · {defaultTeachingLanguage(b.subject)}
                    </option>
                    {catalog.curriculum.languages.map((l) => (
                      <option key={l}>{l}</option>
                    ))}
                  </Select>
                ))}
              </div>
            </>
          )}
          {step === 2 && (
            <>
              <h2 id="setup-title">{t("firstSubject")}</h2>
              <p className="muted">{t("firstHint")}</p>
              <div className="setup-subjects">
                {subjects.map((b) => (
                  <button
                    key={b.id}
                    className={book === b.id ? "selected" : ""}
                    onClick={() => setBook(b.id)}
                    aria-pressed={book === b.id}
                  >
                    <SubjectGlyph subject={b.subject} />
                    <strong>{b.subject}</strong>
                    {book === b.id && <Check size={17} />}
                  </button>
                ))}
              </div>
            </>
          )}
          <ErrorBox error={error} />
          <div className="setup-actions">
            {step > 0 ? (
              <button
                className="text-button"
                disabled={busy}
                onClick={() => move(step - 1)}
              >
                <ArrowLeft size={16} />
                {t("back")}
              </button>
            ) : (
              <span />
            )}
            <button
              className="primary"
              disabled={busy || !name.trim()}
              onClick={() => move(step + 1, step === 2)}
            >
              {busy ? t("saving") : step === 2 ? t("enter") : t("next")}
              <ArrowRight size={17} />
            </button>
          </div>
          {step > 0 && (
            <button
              className="text-button setup-skip"
              disabled={busy}
              onClick={() => (step === 1 ? move(2) : move(2, true, ""))}
            >
              {t("skip")}
            </button>
          )}
        </section>
      </div>
    </main>
  );
}
