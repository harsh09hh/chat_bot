import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { readEnvKey } from "../config";
import type { ProviderDefinition } from "./types";

/**
 * Grounding with Google Search is refused (429, quota 0) on free-tier keys, so it is off
 * unless GEMINI_WEB_SEARCH=true is set, which is only useful once billing is enabled.
 */
const SEARCH_ENABLED = readEnvKey("GEMINI_WEB_SEARCH") === "true";

/**
 * Google AI Studio (Gemini). Free tier, no card required.
 *
 * Model ids were verified against the live ListModels endpoint on 2026-09-08.
 * gemini-2.5-* are no longer served to new keys, and the Pro models exceed the
 * free quota, so neither is listed here.
 */
export const googleProvider: ProviderDefinition = {
  id: "google",
  name: "Google",
  envVar: "GEMINI_API_KEY",
  keyUrl: "https://aistudio.google.com/apikey",
  models: [
    {
      model: "gemini-3.5-flash-lite",
      name: "Gemini 3.5 Flash Lite",
      description: "Fastest Gemini, no thinking step. Good default for chat.",
      contextWindow: 1_048_576,
      favorite: true,
      webSearch: SEARCH_ENABLED,
    },
    {
      model: "gemini-3.6-flash",
      name: "Gemini 3.6 Flash",
      description: "Thinking model. Google's replacement for Gemini 2.5 Flash.",
      contextWindow: 1_048_576,
      reasoning: true,
      favorite: true,
      webSearch: SEARCH_ENABLED,
    },
    {
      model: "gemini-3.8-flash",
      name: "Gemini 3.8 Flash",
      description: "Newest Flash with deeper reasoning. Slower to first token.",
      contextWindow: 1_048_576,
      reasoning: true,
      webSearch: SEARCH_ENABLED,
    },
    {
      model: "gemini-3.1-flash-lite",
      name: "Gemini 3.1 Flash Lite",
      description: "Previous-generation lite model. Cheap and quick.",
      contextWindow: 1_048_576,
      webSearch: SEARCH_ENABLED,
    },
  ],
  create(apiKey) {
    const google = createGoogleGenerativeAI({ apiKey });
    return (model) => google(model);
  },
  // Grounding with Google Search: Gemini decides what to query and cites its sources.
  webSearchTools(apiKey) {
    const google = createGoogleGenerativeAI({ apiKey });
    return { google_search: google.tools.googleSearch({}) };
  },
};
