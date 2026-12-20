import type { LanguageModel, ToolSet } from "ai";

export type ProviderId = "google" | "groq";

/** A model as declared by a provider adapter. */
export interface ModelSpec {
  /** Provider-native id, exactly what the provider's API expects. */
  model: string;
  name: string;
  description: string;
  /** Context window in tokens. */
  contextWindow: number;
  /** "Thinking" model: slower to first token, stronger on hard prompts. */
  reasoning?: boolean;
  /** Provider marks it preview; may be withdrawn without notice. */
  preview?: boolean;
  /** Shown under the Favorites tab in the UI. */
  favorite?: boolean;
  /** The provider can ground this model's answers with live web search. */
  webSearch?: boolean;
}

/**
 * A provider adapter. It is static: it knows its models and how to build a
 * client, but holds no key. The registry instantiates it only when the key
 * named by `envVar` is present, so adding a provider is one file plus one
 * line in the registry.
 */
export interface ProviderDefinition {
  id: ProviderId;
  name: string;
  /** Environment variable holding this provider's API key. */
  envVar: string;
  /** Where to get a key. Surfaced in logs and the UI. */
  keyUrl: string;
  models: ModelSpec[];
  /** Build a model factory bound to an API key. */
  create(apiKey: string): (model: string) => LanguageModel;
  /** Tools that switch on the provider's built-in web search, for models flagged `webSearch`. */
  webSearchTools?(apiKey: string): ToolSet;
}

/** A model as exposed to clients by GET /api/models. */
export interface ModelInfo extends ModelSpec {
  /** Globally unique reference in the form "<provider>:<model>". */
  id: string;
  provider: ProviderId;
  providerName: string;
  /** False when the provider's API key is not configured. */
  available: boolean;
}

export interface ProviderInfo {
  id: ProviderId;
  name: string;
  envVar: string;
  keyUrl: string;
  configured: boolean;
  modelCount: number;
}
