import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { createAI, Board } from "../server/ai.mjs";
import { createProviders } from "../server/providers/index.mjs";
import { createGeminiProvider } from "../server/providers/gemini.mjs";
import { tutors } from "../server/catalog.mjs";

const env = { GEMINI_API_KEY: "test-only-key", GEMINI_MODEL: "test-model" };
test("provider selection is explicit, detects Gemini, and permits independent voice providers", () => {
  assert.equal(createProviders(env).text.name, "gemini");
  const configured = createProviders({
    ...env,
    AI_PROVIDER: "gemini",
    VOICE_PROVIDER: "openai",
  });
  assert.equal(configured.text.available, true);
  assert.equal(configured.voice.name, "openai");
  assert.equal(configured.voice.available, false);
  assert.equal(
    createProviders({ AI_PROVIDER: "openai", ...env }).text.available,
    false,
  );
  assert.throws(() => createProviders({ AI_PROVIDER: "unknown" }), /must be/);
});
test("Gemini sends schema and roles correctly and validates the returned JSON", async () => {
  let sent;
  const provider = createGeminiProvider(env, {
    fetchImpl: async (url, options) => {
      sent = { url, ...options, body: JSON.parse(options.body) };
      return Response.json({
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [
                { thought: true, text: "ignored test metadata" },
                { text: '{"status":"ok"}' },
              ],
            },
          },
        ],
      });
    },
  });
  const result = await provider.generate({
    schema: z.object({ status: z.literal("ok") }),
    instructions: "Teach clearly",
    input: [
      { role: "user", content: "Question" },
      { role: "assistant", content: "Previous answer" },
      { role: "user", content: "Follow up" },
    ],
  });
  assert.equal(result.status, "ok");
  assert.match(sent.url, /test-model:generateContent$/);
  assert.equal(sent.headers["x-goog-api-key"], env.GEMINI_API_KEY);
  assert.deepEqual(
    sent.body.contents.map((c) => c.role),
    ["user", "model", "user"],
  );
  assert.equal(sent.body.systemInstruction.parts[0].text, "Teach clearly");
  assert.equal(sent.body.generationConfig.responseMimeType, "application/json");
  assert.equal(sent.body.generationConfig.responseJsonSchema.type, "object");
  assert.ok(
    !Object.hasOwn(sent.body.generationConfig.responseJsonSchema, "$schema"),
  );
});
test("Gemini quota failures are actionable, safe, and are not automatically retried", async () => {
  let calls = 0;
  const provider = createGeminiProvider(env, {
    fetchImpl: async () => {
      calls++;
      return Response.json(
        {
          error: {
            message: "private provider detail with " + env.GEMINI_API_KEY,
          },
        },
        { status: 429, headers: { "Retry-After": "20" } },
      );
    },
  });
  await assert.rejects(
    () =>
      provider.generate({
        schema: z.object({ status: z.string() }),
        instructions: "",
        input: "hello",
      }),
    (error) => {
      assert.equal(error.status, 429);
      assert.equal(error.retryAfter, 20);
      assert.equal(error.expose, true);
      assert.ok(!error.message.includes(env.GEMINI_API_KEY));
      return /quota/.test(error.message);
    },
  );
  assert.equal(calls, 1);
});
test("Gemini's compact grammar retains server validation of nested output bounds", async () => {
  let sent;
  const provider = createGeminiProvider(env, {
    fetchImpl: async (_url, options) => {
      sent = JSON.parse(options.body);
      return Response.json({
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    items: ["too long", "second", "third"],
                  }),
                },
              ],
            },
          },
        ],
      });
    },
  });
  await assert.rejects(
    () =>
      provider.generate({
        schema: z.object({ items: z.array(z.string().max(4)).max(2) }),
        instructions: "",
        input: "test",
      }),
    /invalid lesson format/,
  );
  const schema = sent.generationConfig.responseJsonSchema.properties.items;
  assert.equal(schema.maxItems, undefined);
  assert.equal(schema.items.maxLength, undefined);
  assert.equal(schema.items.type, "string");
});
test("Gemini rejects truncated and invalid teaching data instead of saving it", async () => {
  for (const candidate of [
    {
      finishReason: "MAX_TOKENS",
      content: { parts: [{ text: '{"status":' }] },
    },
    {
      finishReason: "STOP",
      content: { parts: [{ text: '{"wrong":"shape"}' }] },
    },
  ]) {
    const provider = createGeminiProvider(env, {
      fetchImpl: async () => Response.json({ candidates: [candidate] }),
    });
    await assert.rejects(
      () =>
        provider.generate({
          schema: z.object({ status: z.string() }),
          instructions: "",
          input: "hello",
        }),
      (error) => error.status === 502,
    );
  }
});
test("Gemini voice token locks model, tutor instructions, and whiteboard tool without exposing the permanent key", async () => {
  let body;
  const ai = createAI({
    env,
    fetchImpl: async (_url, options) => {
      body = JSON.parse(options.body);
      return Response.json({ name: "auth_tokens/test-only" });
    },
  });
  const session = await ai.realtime(
    { subject: "Science", topic: "Motion", language: "English" },
    { board: "CBSE", grade: 9 },
    { name: "Pooja", style: "Curious" },
  );
  assert.equal(session.provider, "gemini");
  assert.equal(session.value, "auth_tokens/test-only");
  assert.equal(body.uses, 1);
  assert.match(
    body.bidiGenerateContentSetup.systemInstruction.parts[0].text,
    /Motion/,
  );
  const tool = body.bidiGenerateContentSetup.tools[0].functionDeclarations[0];
  assert.equal(tool.name, "update_whiteboard");
  assert.deepEqual(
    tool.parametersJsonSchema.required,
    z.toJSONSchema(Board).required,
  );
  assert.ok(!JSON.stringify(session).includes(env.GEMINI_API_KEY));
});

test("each teacher has a distinct locked Indian voice, including male Dev, in every teaching language", async () => {
  const voices = new Set();
  for (const tutor of tutors) {
    voices.add(tutor.voice.gemini);
    for (const language of ["English", "Hindi", "Hinglish"]) {
      let body;
      const ai = createAI({
        env,
        fetchImpl: async (_url, options) => {
          body = JSON.parse(options.body);
          return Response.json({ name: "auth_tokens/test-only" });
        },
      });
      const session = await ai.realtime(
        { subject: tutor.subject, topic: "Revision", language },
        { board: "CBSE", grade: 9 },
        tutor,
      );
      const setup = body.bidiGenerateContentSetup;
      assert.deepEqual(session.setup, setup);
      const speech = setup.generationConfig.speechConfig;
      assert.equal(
        speech.voiceConfig.prebuiltVoiceConfig.voiceName,
        tutor.voice.gemini,
      );
      assert.equal(
        speech.languageCode,
        language === "English" ? "en-IN" : "hi-IN",
      );
      const prompt = setup.systemInstruction.parts[0].text;
      assert.match(prompt, /Devanagari/);
      assert.match(prompt, /keep that preference for later turns/);
      assert.match(prompt, /natural standard Indian Hindi/);
      assert.ok(prompt.includes(tutor.voice.gender));
    }
  }
  assert.equal(voices.size, tutors.length);
  assert.equal(tutors.find((t) => t.id === "dev").voice.gender, "male");
});

test("older Gemini Live models keep distinct compatible presets and omit unsupported locale fields", async () => {
  for (const model of [
    "gemini-3.8-live",
    "gemini-2.5-flash-native-audio-preview-12-2025",
  ]) {
    const ai = createAI({
      env: { ...env, GEMINI_LIVE_MODEL: model },
      fetchImpl: async () => Response.json({ name: "auth_tokens/test-only" }),
    });
    const session = await ai.realtime(
      { subject: "Mathematics", topic: "Revision", language: "Hindi" },
      { board: "CBSE", grade: 9 },
      tutors.find((t) => t.id === "dev"),
    );
    const speech = session.setup.generationConfig.speechConfig;
    assert.equal(speech.voiceConfig.prebuiltVoiceConfig.voiceName, "Charon");
    assert.equal(
      speech.languageCode,
      model.startsWith("gemini-2.5") ? undefined : "hi-IN",
    );
  }
});
