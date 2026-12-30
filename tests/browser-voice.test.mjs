import { test } from "node:test";
import assert from "node:assert/strict";
import {
  selectBrowserVoice,
  speechLocale,
  loadBrowserVoices,
} from "../src/voice/browser.mjs";
import { resumeAudio } from "../src/voice/playback.mjs";

const voice = (name, lang) => ({ name, lang, voiceURI: name });
test("Hindi replies use Hindi pronunciation even inside an English lesson", () => {
  assert.equal(
    speechLocale("चलो, अब x की value निकालते हैं।", "English"),
    "hi-IN",
  );
  assert.equal(speechLocale("यह एक संख्या है।", "Hindi"), "hi-IN");
  assert.equal(speechLocale("Let’s find x.", "English"), "en-IN");
  assert.equal(speechLocale("Let’s find x.", "Hinglish"), "hi-IN");
});

test("device voice selection prefers Indian voices and the teacher's gender without relying on list order", () => {
  const british = voice("British male", "en-GB");
  const female = voice("Microsoft Neerja", "en-IN");
  const male = voice("Microsoft Ravi", "en-IN");
  const unknown = voice("Other voice", "en-IN");
  for (const list of [
    [british, female, unknown, male],
    [male, unknown, female, british],
  ]) {
    assert.equal(selectBrowserVoice(list, "en-IN", { gender: "male" }), male);
    assert.equal(
      selectBrowserVoice(list, "en-IN", { gender: "female" }),
      female,
    );
  }
});

test("missing preferred accent or gender uses the available same-language voice instead of silence", () => {
  const english = voice("Microsoft Ravi", "en-IN");
  const hindiFemale = voice("Microsoft Kalpana", "hi-IN");
  const hindiMale = voice("Microsoft Madhur", "hi_IN");
  assert.equal(
    selectBrowserVoice([english], "hi-IN", { gender: "male" }),
    null,
  );
  const british = voice("British male", "en-GB");
  assert.equal(
    selectBrowserVoice([british], "en-IN", {
      gender: "male",
    }),
    british,
  );
  assert.equal(
    selectBrowserVoice([hindiFemale], "hi-IN", { gender: "male" }),
    hindiFemale,
  );
  assert.equal(
    selectBrowserVoice([english, hindiFemale, hindiMale], "hi-IN", {
      gender: "male",
    }),
    hindiMale,
  );
  assert.equal(
    selectBrowserVoice([voice("Hindi device voice", "hi")], "hi-IN")?.lang,
    "hi",
  );
});

test("browser speech waits for delayed voices and supports an empty voice list or cancellation", async () => {
  const synth = new EventTarget();
  let voices = [];
  synth.getVoices = () => voices;
  const pending = loadBrowserVoices(synth);
  voices = [voice("Microsoft Ravi", "en-IN")];
  synth.dispatchEvent(new Event("voiceschanged"));
  assert.deepEqual(await pending, voices);
  voices = [];
  assert.deepEqual(await loadBrowserVoices(synth, { timeoutMs: 5 }), []);
  const abort = new AbortController();
  const cancelled = loadBrowserVoices(synth, { signal: abort.signal });
  abort.abort();
  assert.deepEqual(await cancelled, []);
});

test("suspended playback resumes or reports a bounded, actionable error rather than hanging", async () => {
  const context = {
    state: "suspended",
    resume() {
      this.state = "running";
      return Promise.resolve();
    },
  };
  await resumeAudio(context);
  assert.equal(context.state, "running");
  const blocked = { state: "suspended", resume: () => new Promise(() => {}) };
  await assert.rejects(
    resumeAudio(blocked, { timeoutMs: 5 }),
    /Press Play tutor audio/,
  );
  const abort = new AbortController();
  const cancelled = resumeAudio(blocked, { signal: abort.signal });
  abort.abort();
  await assert.rejects(cancelled, (error) => error.name === "AbortError");
});
