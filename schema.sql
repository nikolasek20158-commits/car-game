CREATE TABLE `drivers` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`digest` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `drivers_digest_unique` ON `drivers` (`digest`);--> statement-breakpoint
CREATE TABLE `drives` (
	`driver` text PRIMARY KEY NOT NULL,
	`host` text NOT NULL,
	`room` text NOT NULL,
	`ticket` text NOT NULL,
	`updated` integer NOT NULL,
	`pose` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `active_room` ON `drives` (`room`);--> statement-breakpoint
CREATE TABLE `friends` (
	`pair` text PRIMARY KEY NOT NULL,
	`sender` text NOT NULL,
	`recipient` text NOT NULL,
	`accepted` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `sent` ON `friends` (`sender`);--> statement-breakpoint
CREATE INDEX `received` ON `friends` (`recipient`);