/**
 * Writes a complete copy of the database to one file, safely while the site is running.
 *   node scripts/backup-db.mjs /data/backups/zetheon-2027-01-01.db
 */
import { existsSync } from "node:fs";
import { createClient } from "@libsql/client";

const target = process.argv[2];
if (!target || existsSync(target)) {
  console.error("Give a path for the copy that doesn't exist yet.");
  process.exit(1);
}
const url = process.env.DATABASE_URL || "file:./data/zetheon.db";
const db = createClient({ url });
// VACUUM INTO makes a consistent, compacted copy without stopping anyone writing.
await db.execute(`VACUUM INTO '${target.replaceAll("'", "''")}'`);
db.close();
console.log(`Database copied to ${target}`);
