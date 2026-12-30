CREATE TABLE `analytics_days` (
	`day` text PRIMARY KEY NOT NULL,
	`visitors` integer NOT NULL,
	`views` integer NOT NULL,
	`identifications` integer NOT NULL,
	`identified_logged_out` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `identify_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`day` text NOT NULL,
	`visitor` text NOT NULL,
	`logged_in` integer NOT NULL,
	`outcome` text NOT NULL,
	`boxed` integer NOT NULL,
	`live` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `identify_events_day_idx` ON `identify_events` (`day`);--> statement-breakpoint
CREATE TABLE `page_views` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`day` text NOT NULL,
	`visitor` text NOT NULL,
	`path` text NOT NULL,
	`source` text,
	`device` text NOT NULL,
	`logged_in` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `page_views_day_idx` ON `page_views` (`day`);