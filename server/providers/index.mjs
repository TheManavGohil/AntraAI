import { createGeminiProvider } from "./gemini.mjs";
import { createOpenAIProvider } from "./openai.mjs";

export function createProviders(env = process.env, deps = {}) {
  const name = env.AI_PROVIDER || (env.GEMINI_API_KEY ? "gemini" : "openai");
  const voiceName = env.VOICE_PROVIDER || name;
  const factories = {
    gemini: () => createGeminiProvider(env, deps),
    openai: () => createOpenAIProvider(env),
  };
  if (!factories[name] || !factories[voiceName])
    throw new Error("AI_PROVIDER and VOICE_PROVIDER must be gemini or openai.");
  return {
    text: factories[name](),
    voice: voiceName === name ? null : factories[voiceName](),
  };
}
