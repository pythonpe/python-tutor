import { checkAccess as checkOpenRouter } from "./openRouterAccess.js";
import { streamTutor as streamOpenRouter } from "./openRouterTutor.js";

export const gemini = "gemini";
export const openRouter = "openrouter";
export const providerName = (provider) => provider === gemini ? "Gemini" : "OpenRouter";

export async function checkTutorAccess(provider, key, signal) {
  if (provider !== gemini) return checkOpenRouter(key, signal);
  const { checkGeminiAccess } = await import("./geminiTutor.js");
  return checkGeminiAccess(key, signal);
}

export async function streamTutor(options) {
  if (options.config.provider !== gemini) return streamOpenRouter(options);
  const { streamGeminiTutor } = await import("./geminiTutor.js");
  return streamGeminiTutor(options);
}
