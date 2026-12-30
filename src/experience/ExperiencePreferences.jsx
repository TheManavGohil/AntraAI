import React, { useState } from "react";
import { useApp } from "../App";
import { Select, ErrorBox } from "../components";
import { defaultTeachingLanguage } from "../../shared/teaching-language.mjs";
export default function ExperiencePreferences() {
  const { experience, experienceState, catalog, t, notify } = useApp(),
    [locale, setLocale] = useState(experience.locale),
    [prefs, setPrefs] = useState(experience.subjectLanguages),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await experienceState.save({ locale, subjectLanguages: prefs });
      notify("Learning preferences saved");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="profile-card" onSubmit={save}>
      <h2>Your languages</h2>
      <Select
        label={t("uiLanguage")}
        value={locale}
        onChange={(e) => setLocale(e.target.value)}
      >
        <option value="en">English</option>
        <option value="hi">हिन्दी</option>
        <option value="mr">मराठी</option>
      </Select>
      <p className="muted">
        App language changes navigation and setup. Each lesson keeps its
        selected explanation language.
      </p>
      {[...new Set(catalog.books.map((b) => b.subject))].map((s) => (
        <Select
          key={s}
          label={`${s} explanations`}
          value={prefs[s] || ""}
          onChange={(e) =>
            setPrefs((p) => {
              const next = { ...p };
              if (e.target.value) next[s] = e.target.value;
              else delete next[s];
              return next;
            })
          }
        >
          <option value="">
            Subject default · {defaultTeachingLanguage(s)}
          </option>
          {catalog.curriculum.languages.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </Select>
      ))}
      <ErrorBox error={error} />
      <button className="primary" disabled={busy}>
        {busy ? "Saving…" : "Save language preferences"}
      </button>
    </form>
  );
}
