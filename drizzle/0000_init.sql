CREATE TABLE `comments` (
	`id` text PRIMARY KEY NOT NULL,
	`sighting_id` text NOT NULL,
	`user_id` text NOT NULL,
	`body` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`sighting_id`) REFERENCES `sightings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `comments_sighting_idx` ON `comments` (`sighting_id`);--> statement-breakpoint
CREATE TABLE `identifications` (
	`id` text PRIMARY KEY NOT NULL,
	`sighting_id` text NOT NULL,
	`user_id` text NOT NULL,
	`species_id` integer NOT NULL,
	`reason` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`sighting_id`) REFERENCES `sightings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`species_id`) REFERENCES `species`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `identifications_one_per_person` ON `identifications` (`sighting_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `meta` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sessions_user_idx` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `sightings` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`status` text NOT NULL,
	`user_id` text,
	`species_id` integer,
	`observed_on` text NOT NULL,
	`month` integer NOT NULL,
	`state` text NOT NULL,
	`place_name` text,
	`notes` text,
	`exact_lat` real,
	`exact_lng` real,
	`hide_location` integer DEFAULT false NOT NULL,
	`public_lat` real NOT NULL,
	`public_lng` real NOT NULL,
	`approximate` integer NOT NULL,
	`photo_url` text NOT NULL,
	`photo_width` integer NOT NULL,
	`photo_height` integer NOT NULL,
	`photo_credit` text NOT NULL,
	`photo_license` text,
	`source_url` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`species_id`) REFERENCES `species`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `sightings_species_idx` ON `sightings` (`species_id`);--> statement-breakpoint
CREATE INDEX `sightings_user_idx` ON `sightings` (`user_id`);--> statement-breakpoint
CREATE INDEX `sightings_status_idx` ON `sightings` (`status`);--> statement-breakpoint
CREATE INDEX `sightings_observed_idx` ON `sightings` (`observed_on`);--> statement-breakpoint
CREATE TABLE `species` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slug` text NOT NULL,
	`common_name` text NOT NULL,
	`scientific_name` text NOT NULL,
	`group` text NOT NULL,
	`order_name` text,
	`family_name` text,
	`iucn` text,
	`sensitive` integer DEFAULT false NOT NULL,
	`summary` text,
	`appearance` text,
	`habitat` text,
	`behaviour` text,
	`wikipedia_url` text,
	`monthly_records` text NOT NULL,
	`photo_url` text NOT NULL,
	`photo_width` integer NOT NULL,
	`photo_height` integer NOT NULL,
	`photo_credit` text NOT NULL,
	`photo_license` text NOT NULL,
	`photo_source_url` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `species_slug_unique` ON `species` (`slug`);--> statement-breakpoint
CREATE INDEX `species_group_idx` ON `species` (`group`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`username` text NOT NULL,
	`display_name` text NOT NULL,
	`password_hash` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_unique` ON `users` (`username`);