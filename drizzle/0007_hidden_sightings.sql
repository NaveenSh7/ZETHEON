ALTER TABLE `sightings` ADD `hidden_at` integer;--> statement-breakpoint
ALTER TABLE `sightings` ADD `hidden_by` text REFERENCES users(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `sightings` ADD `hidden_reason` text;--> statement-breakpoint
CREATE INDEX `sightings_hidden_idx` ON `sightings` (`hidden_at`);