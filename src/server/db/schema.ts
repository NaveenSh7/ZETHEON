import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { REPORT_REASON_IDS } from "../../lib/reports";

const createdAt = () =>
  integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`);

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  username: text("username").notNull().unique(),
  displayName: text("display_name").notNull(),
  /** Accounts made through Google get a random password that nobody knows. */
  passwordHash: text("password_hash").notNull(),
  /** Google's own number for the account ("sub"), once it has been used to log in. */
  googleId: text("google_id").unique(),
  /** A square profile photo in the uploads folder. */
  avatarUrl: text("avatar_url"),
  /** A short introduction, shown on the profile. */
  bio: text("bio"),
  /** Emails are private unless the person chooses to show theirs on their profile. */
  showEmail: integer("show_email", { mode: "boolean" }).notNull().default(false),
  /** Keeps the exact location of every sighting they add private. */
  hideLocations: integer("hide_locations", { mode: "boolean" }).notNull().default(false),
  createdAt: createdAt(),
});

export const sessions = sqliteTable(
  "sessions",
  {
    /** SHA-256 of the cookie value, so a leaked database can't be used to sign in. */
    tokenHash: text("token_hash").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [index("sessions_user_idx").on(table.userId)],
);

export const species = sqliteTable(
  "species",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** iNaturalist's number for the species, which the identifier also uses. */
    taxonId: integer("taxon_id").unique(),
    slug: text("slug").notNull().unique(),
    /** The scientific name again when there is no common one. */
    commonName: text("common_name").notNull(),
    scientificName: text("scientific_name").notNull(),
    group: text("group").notNull(),
    orderName: text("order_name"),
    familyName: text("family_name"),
    /** IUCN Red List code, or null when the species has not been assessed. */
    iucn: text("iucn"),
    /** Public locations for sensitive species are always approximate. */
    sensitive: integer("sensitive", { mode: "boolean" }).notNull().default(false),
    /**
     * True for the few hundred species with full pages, which the species list
     * opens with. The rest have the basics, so that any photo can be given a name.
     */
    featured: integer("featured", { mode: "boolean" }).notNull().default(false),
    /** Records in India on iNaturalist, used to put likelier species first. */
    records: integer("records").notNull().default(0),
    summary: text("summary"),
    appearance: text("appearance"),
    habitat: text("habitat"),
    behaviour: text("behaviour"),
    wikipediaUrl: text("wikipedia_url"),
    /** iNaturalist research-grade records in India for January to December. Empty if not collected. */
    monthlyRecords: text("monthly_records", { mode: "json" }).$type<number[]>().notNull(),
    /** Null when nobody has shared an openly licensed photo. */
    photoUrl: text("photo_url"),
    photoWidth: integer("photo_width"),
    photoHeight: integer("photo_height"),
    photoCredit: text("photo_credit"),
    photoLicense: text("photo_license"),
    photoSourceUrl: text("photo_source_url"),
  },
  (table) => [
    index("species_group_idx").on(table.group),
    index("species_featured_idx").on(table.featured),
  ],
);

/** The identifier's best guesses, most likely first. Chances are from 0 to 1. */
export type AiSuggestion = { speciesId: number; chance: number };

export const sightings = sqliteTable(
  "sightings",
  {
    id: text("id").primaryKey(),
    source: text("source", { enum: ["community", "inaturalist"] }).notNull(),
    /** How far the identification can be relied on. See src/lib/records.ts. */
    status: text("status", {
      enum: ["needs_id", "ai", "suggested", "agreed", "checked", "imported"],
    }).notNull(),
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    speciesId: integer("species_id").references(() => species.id),
    /** Kept apart from people's identifications: the AI never counts as a vote. */
    aiSuggestions: text("ai_suggestions", { mode: "json" }).$type<AiSuggestion[]>(),
    /** How the place and date are known. Null for imported records. */
    placeEvidence: text("place_evidence", { enum: ["live", "photo", "hand"] }),
    dateEvidence: text("date_evidence", { enum: ["live", "photo", "hand"] }),
    observedOn: text("observed_on").notNull(),
    month: integer("month").notNull(),
    state: text("state").notNull(),
    placeName: text("place_name"),
    notes: text("notes"),

    /** Private. Only ever returned to the person who submitted the sighting. */
    exactLat: real("exact_lat"),
    exactLng: real("exact_lng"),
    /** Set when the submitter asked for the location to be kept approximate. */
    hideLocation: integer("hide_location", { mode: "boolean" }).notNull().default(false),

    publicLat: real("public_lat").notNull(),
    publicLng: real("public_lng").notNull(),
    approximate: integer("approximate", { mode: "boolean" }).notNull(),

    photoUrl: text("photo_url").notNull(),
    photoWidth: integer("photo_width").notNull(),
    photoHeight: integer("photo_height").notNull(),
    /** SHA-256 of the file as uploaded, so the same photo can't be added twice. */
    photoHash: text("photo_hash"),
    photoCredit: text("photo_credit").notNull(),
    photoLicense: text("photo_license"),
    sourceUrl: text("source_url"),
    createdAt: createdAt(),
  },
  (table) => [
    index("sightings_species_idx").on(table.speciesId),
    index("sightings_user_idx").on(table.userId),
    index("sightings_status_idx").on(table.status),
    index("sightings_observed_idx").on(table.observedOn),
    uniqueIndex("sightings_one_per_photo").on(table.photoHash),
  ],
);

export const identifications = sqliteTable(
  "identifications",
  {
    id: text("id").primaryKey(),
    sightingId: text("sighting_id")
      .notNull()
      .references(() => sightings.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    speciesId: integer("species_id")
      .notNull()
      .references(() => species.id),
    reason: text("reason"),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex("identifications_one_per_person").on(table.sightingId, table.userId)],
);

/** One per person per sighting. */
export const likes = sqliteTable(
  "likes",
  {
    sightingId: text("sighting_id")
      .notNull()
      .references(() => sightings.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.sightingId, table.userId] }),
    index("likes_by_user").on(table.userId),
  ],
);

export const comments = sqliteTable(
  "comments",
  {
    id: text("id").primaryKey(),
    sightingId: text("sighting_id")
      .notNull()
      .references(() => sightings.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (table) => [index("comments_sighting_idx").on(table.sightingId)],
);

/** Problems people point out on a sighting, for Zetheon's team to look at. */
export const reports = sqliteTable(
  "reports",
  {
    id: text("id").primaryKey(),
    sightingId: text("sighting_id")
      .notNull()
      .references(() => sightings.id, { onDelete: "cascade" }),
    /** Null when the person wasn't logged in, or has deleted their account since. */
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    reason: text("reason", { enum: REPORT_REASON_IDS }).notNull(),
    details: text("details").notNull(),
    createdAt: createdAt(),
    /** Set once someone on the team has dealt with it. */
    resolvedAt: integer("resolved_at", { mode: "timestamp" }),
    resolvedBy: text("resolved_by").references(() => users.id, { onDelete: "set null" }),
  },
  (table) => [
    index("reports_sighting_idx").on(table.sightingId),
    index("reports_resolved_idx").on(table.resolvedAt),
    // One open report per person per sighting: reporting again changes it.
    uniqueIndex("reports_one_open_per_person")
      .on(table.sightingId, table.userId)
      .where(sql`resolved_at is null`),
  ],
);

/** Key/value store for setup state, such as which seed data has been loaded. */
export const meta = sqliteTable("meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});
