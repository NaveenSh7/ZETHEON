import "server-only";
import { connect, type Database } from "./client";

// Reuse one connection across hot reloads in development.
const globalForDb = globalThis as unknown as { zetheonDb?: Database };

export const db = globalForDb.zetheonDb ?? connect();
if (process.env.NODE_ENV !== "production") globalForDb.zetheonDb = db;

export * as tables from "./schema";
