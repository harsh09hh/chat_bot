import type { LanguageModel, ToolSet } from "ai";
import { googleProvider } from "./google";
import { groqProvider } from "./groq";
import type {
  ModelInfo,
  ModelSpec,
  ProviderDefinition,
  ProviderId,
  ProviderInfo,
} from "./types";

export type RegistryErrorCode = "unknown_model" | "provider_not_configured";

export class RegistryError extends Error {
  constructor(
    public readonly code: RegistryErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "RegistryError";
  }
}

export interface ResolvedModel {
  info: ModelInfo;
  model: LanguageModel;
  /** Present when this model supports web search; pass to streamText to enable it. */
  webSearchTools?: ToolSet;
}

interface Entry {
  def: ProviderDefinition;
  /** Present only when the provider's API key is configured. */
  factory?: (model: string) => LanguageModel;
  webSearchTools?: ToolSet;
}

export function modelRef(provider: ProviderId, model: string): string {
  return `${provider}:${model}`;
}

/** Split "<provider>:<model>". Model ids may contain "/" but never ":". */
export function parseModelRef(ref: string): { provider: string; model: string } | null {
  const i = ref.indexOf(":");
  if (i <= 0 || i === ref.length - 1) return null;
  return { provider: ref.slice(0, i), model: ref.slice(i + 1) };
}

export class ProviderRegistry {
  private readonly entries = new Map<ProviderId, Entry>();

  constructor(
    definitions: ProviderDefinition[],
    getKey: (envVar: string) => string | undefined,
  ) {
    for (const def of definitions) {
      const key = getKey(def.envVar);
      this.entries.set(def.id, {
        def,
        factory: key ? def.create(key) : undefined,
        webSearchTools: key ? def.webSearchTools?.(key) : undefined,
      });
    }
  }

  providers(): ProviderInfo[] {
    return [...this.entries.values()].map(({ def, factory }) => ({
      id: def.id,
      name: def.name,
      envVar: def.envVar,
      keyUrl: def.keyUrl,
      configured: factory !== undefined,
      modelCount: def.models.length,
    }));
  }

  listModels(): ModelInfo[] {
    return [...this.entries.values()].flatMap((entry) =>
      entry.def.models.map((spec) => this.toInfo(entry, spec)),
    );
  }

  resolve(ref: string): ResolvedModel {
    const parsed = parseModelRef(ref);
    const entry = parsed ? this.entries.get(parsed.provider as ProviderId) : undefined;
    const spec = entry?.def.models.find((m) => m.model === parsed?.model);

    if (!parsed || !entry || !spec) {
      const known = this.listModels()
        .map((m) => m.id)
        .join(", ");
      throw new RegistryError("unknown_model", `Unknown model "${ref}". Known models: ${known}`);
    }
    if (!entry.factory) {
      throw new RegistryError(
        "provider_not_configured",
        `${entry.def.name} is not configured. Set ${entry.def.envVar} in server/.env (get a key at ${entry.def.keyUrl}).`,
      );
    }
    return {
      info: this.toInfo(entry, spec),
      model: entry.factory(spec.model),
      webSearchTools: spec.webSearch ? entry.webSearchTools : undefined,
    };
  }

  private toInfo(entry: Entry, spec: ModelSpec): ModelInfo {
    return {
      ...spec,
      id: modelRef(entry.def.id, spec.model),
      provider: entry.def.id,
      providerName: entry.def.name,
      available: entry.factory !== undefined,
    };
  }
}

/** Every provider this server knows about. Add new adapters here. */
export const PROVIDERS: ProviderDefinition[] = [googleProvider, groqProvider];

export function buildRegistry(getKey: (envVar: string) => string | undefined): ProviderRegistry {
  return new ProviderRegistry(PROVIDERS, getKey);
}
