/**
 * Applies migrations and loads the seed data. Safe to run repeatedly: it does
 * nothing when the database is already up to date, and never touches
 * sightings, accounts or comments created in the app.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { eq, getTableColumns, isNull, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";
import { connect } from "../src/server/db/client";
import { meta, sightings, species } from "../src/server/db/schema";

// The same settings files Next.js reads, so DATABASE_URL points at the same place.
for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);

type SeedPhoto = {
  url: string;
  width: number;
  height: number;
  credit: string;
  license: string;
  sourceUrl: string;
};

type SeedSpecies = {
  slug: string;
  inatTaxonId: number;
  commonName: string;
  scientificName: string;
  group: string;
  orderName: string | null;
  familyName: string | null;
  iucn: string | null;
  sensitive: boolean;
  summary: string | null;
  appearance: string | null;
  habitat: string | null;
  behaviour: string | null;
  wikipediaUrl: string | null;
  monthlyRecords: number[];
  photo: SeedPhoto;
};

/** Written by identifier/fetch-species.mjs: the basics for every species in India. */
type BasicSpecies = {
  taxonId: number;
  commonName: string | null;
  scientificName: string;
  group: string;
  orderName: string | null;
  familyName: string | null;
  iucn: string | null;
  sensitive: boolean;
  summary: string | null;
  wikipediaUrl: string | null;
  records: number;
  photo: SeedPhoto | null;
};

type SeedSighting = {
  id: string;
  speciesSlug: string;
  observedOn: string;
  lat: number;
  lng: number;
  approximate: boolean;
  state: string;
  photoUrl: string;
  photoWidth: number;
  photoHeight: number;
  photoCredit: string;
  photoLicense: string;
  sourceUrl: string;
};

function chunks<T>(rows: T[], size: number) {
  return Array.from({ length: Math.ceil(rows.length / size) }, (_, i) =>
    rows.slice(i * size, (i + 1) * size),
  );
}

const photoColumns = (photo: SeedPhoto | null) => ({
  photoUrl: photo?.url ?? null,
  photoWidth: photo?.width ?? null,
  photoHeight: photo?.height ?? null,
  photoCredit: photo?.credit ?? null,
  photoLicense: photo?.license ?? null,
  photoSourceUrl: photo?.sourceUrl ?? null,
});

const slugify = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** The full pages, then a basic one for every other species the identifier can name. */
function speciesRowsFrom(full: SeedSpecies[], basic: BasicSpecies[]) {
  const records = new Map(basic.map((row) => [row.taxonId, row.records]));
  const rows = full.map(({ photo, inatTaxonId, ...row }) => ({
    ...row,
    taxonId: inatTaxonId,
    featured: true,
    records: records.get(inatTaxonId) ?? 0,
    ...photoColumns(photo),
  }));
  const taken = new Set(rows.map((row) => row.taxonId));
  const slugs = new Set(rows.map((row) => row.slug));
  return [
    ...rows,
    ...basic
      .filter((row) => !taken.has(row.taxonId))
      .map(({ photo, ...row }) => {
        // Scientific names change less often than common ones, so links last longer.
        let slug = slugify(row.scientificName);
        if (slugs.has(slug)) slug = `${slug}-${row.taxonId}`;
        slugs.add(slug);
        return {
          ...row,
          slug,
          commonName: row.commonName ?? row.scientificName,
          featured: false,
          appearance: null,
          habitat: null,
          behaviour: null,
          monthlyRecords: [],
          ...photoColumns(photo),
        };
      }),
  ];
}

async function main() {
  const db = connect();
  if ((process.env.DATABASE_URL || "file:").startsWith("file:")) {
    await db.run(sql`PRAGMA journal_mode = WAL`);
  }
  await migrate(db, { migrationsFolder: "./drizzle" });

  const speciesFile = readFileSync("data/seed/species.json", "utf8");
  const sightingsFile = readFileSync("data/seed/sightings.json", "utf8");
  const basicFile = readFileSync("data/seed/india-species.json.gz");
  const version = createHash("sha256")
    .update(speciesFile)
    .update(sightingsFile)
    .update(basicFile)
    .digest("hex");
  const [loaded] = await db.select().from(meta).where(eq(meta.key, "seed"));
  if (loaded?.value === version) return;

  const speciesRows = speciesRowsFrom(
    JSON.parse(speciesFile) as SeedSpecies[],
    JSON.parse(gunzipSync(basicFile).toString("utf8")) as BasicSpecies[],
  );

  await db.transaction(async (tx) => {
    const { id: _id, taxonId: _taxonId, ...updatable } = getTableColumns(species);
    void _id;
    void _taxonId;
    const set = Object.fromEntries(
      Object.entries(updatable).map(([key, column]) => [key, sql.raw(`excluded."${column.name}"`)]),
    );
    // Pages made before species had a taxon id are matched by slug, once.
    const unmatched = await tx
      .select({ slug: species.slug })
      .from(species)
      .where(isNull(species.taxonId));
    const bySlug = new Map(speciesRows.map((row) => [row.slug, row.taxonId]));
    for (const { slug } of unmatched) {
      await tx
        .update(species)
        .set({ taxonId: bySlug.get(slug) ?? null })
        .where(eq(species.slug, slug));
    }
    for (const batch of chunks(speciesRows, 500)) {
      await tx.insert(species).values(batch).onConflictDoUpdate({ target: species.taxonId, set });
    }
    const ids = new Map(
      (await tx.select({ id: species.id, slug: species.slug }).from(species)).map((row) => [
        row.slug,
        row.id,
      ]),
    );

    await tx.delete(sightings).where(eq(sightings.source, "inaturalist"));
    const sightingRows = (JSON.parse(sightingsFile) as SeedSighting[]).map((row) => ({
      id: row.id,
      source: "inaturalist" as const,
      status: "imported" as const,
      speciesId: ids.get(row.speciesSlug)!,
      observedOn: row.observedOn,
      month: Number(row.observedOn.slice(5, 7)),
      state: row.state,
      publicLat: row.lat,
      publicLng: row.lng,
      approximate: row.approximate,
      photoUrl: row.photoUrl,
      photoWidth: row.photoWidth,
      photoHeight: row.photoHeight,
      photoCredit: row.photoCredit,
      photoLicense: row.photoLicense,
      sourceUrl: row.sourceUrl,
    }));
    for (const batch of chunks(sightingRows, 100)) {
      await tx.insert(sightings).values(batch);
    }
    await tx
      .insert(meta)
      .values({ key: "seed", value: version })
      .onConflictDoUpdate({ target: meta.key, set: { value: version } });
    console.log(
      `Loaded ${speciesRows.length.toLocaleString("en-IN")} species and ${sightingRows.length} sightings.`,
    );
  });
}

main().catch((error) => {
  console.error("Database setup failed:", error);
  process.exit(1);
});
