import dotenv from "dotenv";

dotenv.config();

/**
 * Read a secret from the environment.
 * Tolerates the quoted / semicolon-terminated style some .env files use ("key";)
 * and treats blank values as unset.
 */
export function readEnvKey(name: string): string | undefined {
  const raw = process.env[name];
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/^["']+|["';]+$/g, "").trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

export const config = {
  port: Number(process.env.PORT) || 3001,
  systemPrompt:
    process.env.SYSTEM_PROMPT ??
    "You are a helpful assistant. Use the conversation history to maintain context.",
};
