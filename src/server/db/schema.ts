import { sql } from "drizzle-orm";
import {
  type AnySQLiteColumn,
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
    /**
     * What the person who shared it calls it, such as a breed ("Husky puppy") or a pet's
     * name. Shown beside the species, never instead of it, and never counted as a name.
     */
    ownName: text("own_name"),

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
    /**
     * Set when Zetheon's team hides a sighting. It stays in the database, but only the
     * person who shared it and the team can see it, until someone shows it again.
     */
    hiddenAt: integer("hidden_at", { mode: "timestamp" }),
    hiddenBy: text("hidden_by").references(() => users.id, { onDelete: "set null" }),
    /** Optional. The person who shared it sees this. */
    hiddenReason: text("hidden_reason"),
  },
  (table) => [
    index("sightings_species_idx").on(table.speciesId),
    index("sightings_user_idx").on(table.userId),
    index("sightings_status_idx").on(table.status),
    index("sightings_observed_idx").on(table.observedOn),
    uniqueIndex("sightings_one_per_photo").on(table.photoHash),
    index("sightings_hidden_idx").on(table.hiddenAt),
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
    /**
     * Set on replies: the comment that starts the thread. Replies to replies point there
     * too, so threads are one level deep. Deleting that comment deletes its replies.
     */
    parentId: text("parent_id").references((): AnySQLiteColumn => comments.id, {
      onDelete: "cascade",
    }),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("comments_sighting_idx").on(table.sightingId),
    index("comments_parent_idx").on(table.parentId),
  ],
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

// Communities -----------------------------------------------------------------

/** A group people join to share posts. Public ones anyone can find; private ones need the invite link. */
export const communities = sqliteTable("communities", {
  id: text("id").primaryKey(),
  /** For its address, /communities/<slug>. Made from the name and never changed. */
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  /** The name lowercased, so two communities can't share a name. */
  nameKey: text("name_key").notNull().unique(),
  about: text("about"),
  /** One rule per line. */
  rules: text("rules"),
  private: integer("private", { mode: "boolean" }).notNull().default(false),
  /** The secret part of a private community's invite link. A new one stops the old link working. */
  inviteCode: text("invite_code").notNull(),
  /** Who made it, and can hide posts. Null once they've deleted their account. */
  ownerId: text("owner_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const communityMembers = sqliteTable(
  "community_members",
  {
    communityId: text("community_id")
      .notNull()
      .references(() => communities.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    joinedAt: integer("joined_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [
    primaryKey({ columns: [table.communityId, table.userId] }),
    index("community_members_user_idx").on(table.userId),
  ],
);

export const posts = sqliteTable(
  "posts",
  {
    id: text("id").primaryKey(),
    communityId: text("community_id")
      .notNull()
      .references(() => communities.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body"),
    /** One of the author's sightings, shown with the post. */
    sightingId: text("sighting_id").references(() => sightings.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    /** Set when the community's creator hides it. Only they and the author can still see it. */
    hiddenAt: integer("hidden_at", { mode: "timestamp" }),
  },
  (table) => [
    index("posts_community_idx").on(table.communityId, table.createdAt),
    index("posts_user_idx").on(table.userId),
  ],
);

/** Comments on posts, with one level of replies, the same as comments on sightings. */
export const postComments = sqliteTable(
  "post_comments",
  {
    id: text("id").primaryKey(),
    postId: text("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    parentId: text("parent_id").references((): AnySQLiteColumn => postComments.id, {
      onDelete: "cascade",
    }),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("post_comments_post_idx").on(table.postId),
    index("post_comments_parent_idx").on(table.parentId),
  ],
);

/*
 * Analytics, for the admin pages. Nothing here says who anyone is. "visitor" is a code made
 * from the visitor's address and browser with a secret that is replaced every day, so the
 * same person gets a new code each day and old codes can't be traced back. The details are
 * deleted after 90 days; the daily totals stay.
 */

/** One page seen. "day" is the date in India, such as "2026-12-31". */
export const pageViews = sqliteTable(
  "page_views",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    day: text("day").notNull(),
    visitor: text("visitor").notNull(),
    path: text("path").notNull(),
    /**
     * Where the visit came from, on its first page only: a site such as "google.com", or ""
     * when the address was typed, bookmarked or opened from an app that doesn't say.
     */
    source: text("source"),
    device: text("device", { enum: ["phone", "tablet", "computer"] }).notNull(),
    loggedIn: integer("logged_in", { mode: "boolean" }).notNull(),
  },
  (table) => [index("page_views_day_idx").on(table.day)],
);

/** One photo given to the AI, and what it answered. */
export const identifyEvents = sqliteTable(
  "identify_events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    day: text("day").notNull(),
    visitor: text("visitor").notNull(),
    loggedIn: integer("logged_in", { mode: "boolean" }).notNull(),
    outcome: text("outcome", {
      enum: ["species", "genus", "unsure", "none", "not_wildlife", "offline", "bad_photo"],
    }).notNull(),
    /** A box was drawn around part of the photo. */
    boxed: integer("boxed", { mode: "boolean" }).notNull(),
    /** Taken with Zetheon's camera, rather than chosen from the gallery. */
    live: integer("live", { mode: "boolean" }).notNull(),
  },
  (table) => [index("identify_events_day_idx").on(table.day)],
);

/** Totals for each finished day, kept when the details above are deleted. */
export const analyticsDays = sqliteTable("analytics_days", {
  day: text("day").primaryKey(),
  visitors: integer("visitors").notNull(),
  views: integer("views").notNull(),
  identifications: integer("identifications").notNull(),
  identifiedLoggedOut: integer("identified_logged_out").notNull(),
});

/** Key/value store for setup state, such as which seed data has been loaded. */
export const meta = sqliteTable("meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});
