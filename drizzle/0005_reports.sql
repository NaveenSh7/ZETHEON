CREATE TABLE `reports` (
	`id` text PRIMARY KEY NOT NULL,
	`sighting_id` text NOT NULL,
	`user_id` text,
	`reason` text NOT NULL,
	`details` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`resolved_at` integer,
	`resolved_by` text,
	FOREIGN KEY (`sighting_id`) REFERENCES `sightings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`resolved_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `reports_sighting_idx` ON `reports` (`sighting_id`);--> statement-breakpoint
CREATE INDEX `reports_resolved_idx` ON `reports` (`resolved_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `reports_one_open_per_person` ON `reports` (`sighting_id`,`user_id`) WHERE resolved_at is null;