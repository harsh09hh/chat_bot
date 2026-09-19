import mongoose from "mongoose";
import { loadMongoConfig } from "./config";

export async function connectDb(): Promise<void> {
  const { uri, dbName } = loadMongoConfig();
  mongoose.connection.on("error", (err) => console.error(`[mongo] ${err.message}`));
  mongoose.connection.on("disconnected", () => console.warn("[mongo] disconnected"));
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 10_000 });
  console.log(`[mongo] connected to database "${dbName}"`);
}
