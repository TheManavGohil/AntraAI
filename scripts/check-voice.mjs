// Explicit provider check. Uses the same speech/transcription adapters as the classroom.
import assert from "node:assert/strict";
import { createAI } from "../server/ai.mjs";
import { tutors } from "../server/catalog.mjs";
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")),
);
const tutor = tutors.find((t) => t.id === (args.tutor || "dev"));
if (!tutor) throw new Error("Choose a valid --tutor id.");
const language = args["speak-language"] || args.language || "Hindi";
const text =
  language === "Marathi"
    ? "नमस्कार. आज आपण गती आणि बल यांचा अभ्यास करूया."
    : language === "English"
      ? "Hello. Today we will study motion and force together."
      : "नमस्ते। आज हम गति और बल के बारे में पढ़ेंगे।";
const ai = createAI();
try {
  const audio = await ai.speech({ text, language, tutor });
  const bytes = Buffer.from(audio.data, "base64");
  assert.ok(bytes.length > 1000, "The provider returned no usable audio.");
  const transcript = await ai.transcribe({
    data: audio.data,
    mimeType: audio.mimeType,
    language,
  });
  assert.ok(transcript.length > 5, "The speech could not be transcribed.");
  if (language !== "English") assert.match(transcript, /[\u0900-\u097f]/u);
  console.log(
    JSON.stringify(
      {
        passed: true,
        provider: ai.voiceProvider,
        tutor: tutor.name,
        language,
        mimeType: audio.mimeType,
        bytes: bytes.length,
        transcript,
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error("Voice check failed:", error.message);
  process.exitCode = 1;
}
