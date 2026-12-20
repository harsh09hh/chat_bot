import { createGroq } from "@ai-sdk/groq";
import type { ProviderDefinition } from "./types";

/**
 * Groq: very fast inference for open-weight models. Free tier, no card required.
 *
 * Model ids are from https://console.groq.com/docs/models as of 2026-09-08.
 * Groq retires models on short notice; if one returns 404, check that page.
 */
export const groqProvider: ProviderDefinition = {
  id: "groq",
  name: "Groq",
  envVar: "GROQ_API_KEY",
  keyUrl: "https://console.groq.com/keys",
  models: [
    {
      model: "llama-3.3-70b-versatile",
      name: "Llama 3.3 70B",
      description: "Meta. Strongest general-purpose open model on Groq.",
      contextWindow: 131_072,
      favorite: true,
    },
    {
      model: "llama-3.1-8b-instant",
      name: "Llama 3.1 8B Instant",
      description: "Meta. Very fast, good for short factual replies.",
      contextWindow: 131_072,
      favorite: true,
    },
    {
      model: "openai/gpt-oss-120b",
      name: "GPT-OSS 120B",
      description: "OpenAI open-weight reasoning model.",
      contextWindow: 131_072,
      reasoning: true,
      webSearch: true,
    },
    {
      model: "openai/gpt-oss-20b",
      name: "GPT-OSS 20B",
      description: "OpenAI open-weight, smaller and faster.",
      contextWindow: 131_072,
      reasoning: true,
      webSearch: true,
    },
    {
      model: "qwen/qwen3.8-27b",
      name: "Qwen 3.8 27B",
      description: "Alibaba. Preview on Groq, may be withdrawn.",
      contextWindow: 131_072,
      preview: true,
    },
  ],
  create(apiKey) {
    const groq = createGroq({ apiKey });
    return (model) => groq(model);
  },
  // Groq's browser search is offered on the gpt-oss models only.
  webSearchTools(apiKey) {
    const groq = createGroq({ apiKey });
    return { browser_search: groq.tools.browserSearch({}) };
  },
};
