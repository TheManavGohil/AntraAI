import OpenAI, { toFile } from "openai";
import { zodTextFormat } from "openai/helpers/zod";

export function createOpenAIProvider(env = process.env) {
  const client = env.OPENAI_API_KEY
    ? new OpenAI({ apiKey: env.OPENAI_API_KEY, timeout: 90000, maxRetries: 1 })
    : null;
  return {
    name: "openai",
    model: env.OPENAI_MODEL || "gpt-4.1-mini",
    available: !!client,
    async speech({ text, voice }) {
      const result = await client.audio.speech.create({
        model: env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts",
        voice: voice?.openai || "ash",
        input: text,
        instructions:
          "Speak with a natural Indian accent. Use native Hindi or Marathi pronunciation where present. Read the supplied text verbatim at a calm teaching pace.",
        response_format: "mp3",
      });
      return {
        data: Buffer.from(await result.arrayBuffer()).toString("base64"),
        mimeType: "audio/mpeg",
      };
    },
    async transcribe({ data, mimeType, language }) {
      const extension = mimeType.includes("mp4")
        ? "m4a"
        : mimeType.includes("ogg")
          ? "ogg"
          : "webm";
      const result = await client.audio.transcriptions.create({
        model: env.OPENAI_TRANSCRIBE_MODEL || "gpt-4o-mini-transcribe",
        file: await toFile(
          Buffer.from(data, "base64"),
          "question." + extension,
          { type: mimeType },
        ),
        ...(language !== "Hinglish" && {
          language:
            language === "Marathi" ? "mr" : language === "Hindi" ? "hi" : "en",
        }),
      });
      return result.text.trim().slice(0, 4000);
    },
    async generate({ schema, name, instructions, input }) {
      const response = await client.responses.parse({
        model: this.model,
        instructions,
        input,
        store: false,
        text: { format: zodTextFormat(schema, name) },
      });
      if (response.status !== "completed" || !response.output_parsed)
        throw Object.assign(
          new Error(
            "The tutor could not complete this response. Please try a different question.",
          ),
          { status: 502 },
        );
      return schema.parse(response.output_parsed);
    },
    async realtime({ instructions, boardSchema, voice }) {
      const secret = await client.realtime.clientSecrets.create({
        expires_after: { anchor: "created_at", seconds: 60 },
        session: {
          type: "realtime",
          model: env.OPENAI_REALTIME_MODEL || "gpt-realtime",
          instructions,
          audio: {
            input: { transcription: { model: "gpt-4o-mini-transcribe" } },
            output: { voice: voice?.openai || "ash" },
          },
          tools: [
            {
              type: "function",
              name: "update_whiteboard",
              description:
                "Draw the current explanation on the student whiteboard.",
              parameters: boardSchema,
            },
          ],
        },
      });
      return {
        provider: "openai",
        value: secret.value,
        expiresAt: secret.expires_at,
      };
    },
  };
}
