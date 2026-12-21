import { mkdirSync } from "node:fs";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

/** A local SQLite file by default. Point DATABASE_URL at a hosted libSQL database to deploy. */
export function connect() {
  const url = process.env.DATABASE_URL || "file:./data/zetheon.db";
  if (url.startsWith("file:")) {
    mkdirSync(path.dirname(url.slice("file:".length)), { recursive: true });
  }
  const client = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN || undefined });
  return drizzle(client, { schema });
}

export type Database = ReturnType<typeof connect>;
