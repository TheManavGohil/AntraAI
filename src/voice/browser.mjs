export function speechLocale(text, language) {
  if (language === "Marathi") return "mr-IN";
  if (/[\u0900-\u097f]/u.test(text)) return "hi-IN";
  return language === "Hindi" || language === "Hinglish" ? "hi-IN" : "en-IN";
}

function knownGender(voice) {
  // SpeechSynthesisVoice has no standard gender property. Only classify known
  // system voice names; never infer gender from the language or list order.
  if (
    /\b(heera|kalpana|swara|neerja|aditi|veena|lekha|female)\b/i.test(
      voice.name,
    )
  )
    return "female";
  if (/\b(ravi|hemant|madhur|prabhat|rishi|male)\b/i.test(voice.name))
    return "male";
  return null;
}

export function selectBrowserVoice(voices, locale, profile = {}) {
  const normalize = (lang) => lang.toLowerCase().replaceAll("_", "-");
  const wanted = normalize(locale);
  const language = wanted.split("-")[0];
  const sameLanguage = voices.filter(
    (v) => normalize(v.lang).split("-")[0] === language,
  );
  // Never let an English-only voice read Hindi. Native Hindi voices sometimes
  // advertise only "hi" rather than "hi-IN".
  const regional = sameLanguage.filter((v) => {
    const lang = normalize(v.lang);
    return lang === wanted || lang === language;
  });
  const matching = (pool) =>
    pool.filter((v) => knownGender(v) === profile.gender);
  const unknown = (pool) => pool.filter((v) => !knownGender(v));
  // Accent and gender are preferences, not a reason to suppress all speech.
  // Keep the language match, but allow other accents or gender presentations.
  const pool =
    [
      matching(regional),
      unknown(regional),
      matching(sameLanguage),
      unknown(sameLanguage),
      regional,
      sameLanguage,
    ].find((voices) => voices.length) || [];
  const candidates = [...pool].sort((a, b) =>
    (a.voiceURI || a.name).localeCompare(b.voiceURI || b.name),
  );
  if (!candidates.length) return null;
  return candidates[(profile.browserIndex || 0) % candidates.length];
}

export async function loadBrowserVoices(
  synth,
  { signal, timeoutMs = 1200 } = {},
) {
  if (signal?.aborted) return [];
  const initial = synth.getVoices();
  if (initial.length) return initial;
  return new Promise((resolve) => {
    let timer;
    const finish = () => {
      clearTimeout(timer);
      synth.removeEventListener?.("voiceschanged", changed);
      signal?.removeEventListener("abort", finish);
      resolve(signal?.aborted ? [] : synth.getVoices());
    };
    const changed = () => {
      if (synth.getVoices().length) finish();
    };
    synth.addEventListener?.("voiceschanged", changed);
    signal?.addEventListener("abort", finish, { once: true });
    timer = setTimeout(finish, timeoutMs);
    changed();
  });
}
