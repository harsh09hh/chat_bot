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

function requireEnv(name: string): string {
  const value = readEnvKey(name);
  if (!value) throw new Error(`Missing ${name} in server/.env (see server/.env.example)`);
  return value;
}

/**
 * MongoDB connection string. MONGO_URI wins if set; otherwise it is built from
 * MONGO_USERNAME + PASSWORD + MONGO_HOST (an Atlas SRV host such as
 * "cluster0.abcde.mongodb.net"), with the credentials percent-encoded.
 */
function buildMongoUri(): string {
  const direct = readEnvKey("MONGO_URI");
  if (direct) return direct;

  const host = readEnvKey("MONGO_HOST");
  if (!host) throw new Error("Set MONGO_HOST (e.g. cluster0.abcde.mongodb.net) or MONGO_URI in server/.env");
  const user = encodeURIComponent(requireEnv("MONGO_USERNAME"));
  const password = encodeURIComponent(readEnvKey("MONGO_PASSWORD") ?? requireEnv("PASSWORD"));
  return `mongodb+srv://${user}:${password}@${host}/?retryWrites=true&w=majority`;
}

export const config = {
  port: Number(process.env.PORT) || 3001,
  systemPrompt:
    process.env.SYSTEM_PROMPT ??
    "You are a helpful assistant. Use the conversation history to maintain context.",
  /** Origins allowed to call the API with credentials (the refresh-token cookie). */
  clientOrigins: (readEnvKey("CLIENT_ORIGIN") ?? "http://localhost:5173")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean),
  isProduction: process.env.NODE_ENV === "production",
  limits: {
    /** Saved chats per user. Creating another is refused until one is deleted. */
    maxChats: Number(process.env.MAX_CHATS_PER_USER) || 4,
    /** User messages per chat. */
    maxMessagesPerChat: Number(process.env.MAX_MESSAGES_PER_CHAT) || 20,
    /** Longest single user message, in characters. */
    maxMessageChars: 8000,
  },
  memory: {
    /** Pinecone key, held in the PINECONE variable. Memory is switched off when unset. */
    apiKey: readEnvKey("PINECONE"),
    indexName: readEnvKey("PINECONE_INDEX") ?? "chat-memory",
    /** Past exchanges retrieved per question. */
    topK: 4,
    /** Matches scoring below this (cosine similarity) are treated as noise. */
    minScore: Number(process.env.MEMORY_MIN_SCORE) || 0.3,
  },
};

/** Throws at startup if a secret is missing, so a misconfigured server never runs half-secured. */
export function loadAuthConfig() {
  return {
    accessSecret: requireEnv("JWT_ACCESS_SECRET"),
    refreshSecret: requireEnv("JWT_REFRESH_SECRET"),
    accessTtlSeconds: Number(process.env.ACCESS_TOKEN_TTL_SECONDS) || 15 * 60,
    refreshTtlSeconds: (Number(process.env.REFRESH_TOKEN_TTL_DAYS) || 7) * 24 * 60 * 60,
  };
}

export function loadMongoConfig() {
  return {
    uri: buildMongoUri(),
    dbName: readEnvKey("MONGO_DB") ?? "chat_bot",
  };
}
