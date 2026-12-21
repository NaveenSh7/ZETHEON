PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_species` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`taxon_id` integer,
	`slug` text NOT NULL,
	`common_name` text NOT NULL,
	`scientific_name` text NOT NULL,
	`group` text NOT NULL,
	`order_name` text,
	`family_name` text,
	`iucn` text,
	`sensitive` integer DEFAULT false NOT NULL,
	`featured` integer DEFAULT false NOT NULL,
	`records` integer DEFAULT 0 NOT NULL,
	`summary` text,
	`appearance` text,
	`habitat` text,
	`behaviour` text,
	`wikipedia_url` text,
	`monthly_records` text NOT NULL,
	`photo_url` text,
	`photo_width` integer,
	`photo_height` integer,
	`photo_credit` text,
	`photo_license` text,
	`photo_source_url` text
);
--> statement-breakpoint
-- Edited by hand: the old table has no taxon_id, featured or records to copy.
INSERT INTO `__new_species`("id", "slug", "common_name", "scientific_name", "group", "order_name", "family_name", "iucn", "sensitive", "summary", "appearance", "habitat", "behaviour", "wikipedia_url", "monthly_records", "photo_url", "photo_width", "photo_height", "photo_credit", "photo_license", "photo_source_url", "featured") SELECT "id", "slug", "common_name", "scientific_name", "group", "order_name", "family_name", "iucn", "sensitive", "summary", "appearance", "habitat", "behaviour", "wikipedia_url", "monthly_records", "photo_url", "photo_width", "photo_height", "photo_credit", "photo_license", "photo_source_url", true FROM `species`;--> statement-breakpoint
DROP TABLE `species`;--> statement-breakpoint
ALTER TABLE `__new_species` RENAME TO `species`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `species_taxon_id_unique` ON `species` (`taxon_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `species_slug_unique` ON `species` (`slug`);--> statement-breakpoint
CREATE INDEX `species_group_idx` ON `species` (`group`);--> statement-breakpoint
CREATE INDEX `species_featured_idx` ON `species` (`featured`);--> statement-breakpoint
ALTER TABLE `sightings` ADD `ai_suggestions` text;--> statement-breakpoint
ALTER TABLE `sightings` ADD `place_evidence` text;--> statement-breakpoint
ALTER TABLE `sightings` ADD `date_evidence` text;--> statement-breakpoint
ALTER TABLE `sightings` ADD `photo_hash` text;--> statement-breakpoint
CREATE UNIQUE INDEX `sightings_one_per_photo` ON `sightings` (`photo_hash`);--> statement-breakpoint
-- Until now, every shared sighting was filled in by hand.
UPDATE `sightings` SET `place_evidence` = 'hand', `date_evidence` = 'hand' WHERE `source` = 'community';
