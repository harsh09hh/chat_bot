import mongoose from "mongoose";
import { loadMongoConfig } from "./config";

const ATTEMPTS = 5;
const RETRY_DELAY_MS = 3000;

/**
 * Connect to MongoDB, retrying a few times: Atlas occasionally drops the first TLS
 * handshake of a fresh process, and a second try goes through.
 */
export async function connectDb(): Promise<void> {
  const { uri, dbName } = loadMongoConfig();
  mongoose.connection.on("error", (err) => console.error(`[mongo] ${err.message}`));
  mongoose.connection.on("disconnected", () => console.warn("[mongo] disconnected"));

  for (let attempt = 1; ; attempt++) {
    try {
      await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 10_000 });
      console.log(`[mongo] connected to database "${dbName}"`);
      return;
    } catch (err) {
      if (attempt >= ATTEMPTS) throw err;
      console.warn(`[mongo] attempt ${attempt}/${ATTEMPTS} failed: ${(err as Error).message.split("\n")[0]}. Retrying...`);
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    }
  }
}
