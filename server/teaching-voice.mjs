import { tutors } from "./catalog.mjs";

export function teachingVoice(tutor, language) {
  const profile =
    tutor.voice ||
    tutors.find((t) => t.id === tutor.id || t.name === tutor.name)?.voice ||
    tutors.find((t) => t.id === "dev").voice;
  return {
    ...profile,
    locale:
      language === "Marathi"
        ? "mr-IN"
        : language === "English"
          ? "en-IN"
          : "hi-IN",
  };
}

export function pronunciationInstructions(language, voice) {
  return `Speech and language: Your voice is ${voice.gender}, ${voice.description.toLowerCase()}. Speak with a natural Indian accent, at an easy classroom pace. For English use Indian English pronunciation and rhythm. For Hindi use natural standard Indian Hindi pronunciation, including dental versus retroflex consonants, aspirated sounds, vowel lengths and natural sentence stress; do not pronounce Hindi through British or American English phonetics. For Hinglish, switch naturally between native Hindi pronunciation and Indian English technical terms without changing speaker identity. The initial teaching language is ${language}. For Marathi use native Maharashtrian Marathi pronunciation and Devanagari text. Honor requests to explain in Marathi, Hindi, English or Hinglish, including requests written in Romanized Hindi; keep that preference for later turns until the student requests another language. Write Hindi words in Devanagari in speech text and transcripts, including within Hinglish, rather than transliterating them into English letters. Use natural gender agreement when referring to yourself (${voice.gender === "male" ? "मैं समझाता हूँ" : "मैं समझाती हूँ"}). Read mathematical symbols as spoken explanations in the current language, not as raw markup. Do not narrate these voice instructions.`;
}
