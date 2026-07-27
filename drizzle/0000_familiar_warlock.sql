CREATE TABLE `messages` (
	`id` text PRIMARY KEY NOT NULL,
	`room_code` text NOT NULL,
	`player_id` text,
	`speaker` text NOT NULL,
	`sender` text NOT NULL,
	`text` text NOT NULL,
	`stamp` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`room_code`) REFERENCES `rooms`(`code`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `messages_room_created_idx` ON `messages` (`room_code`,`created_at`);--> statement-breakpoint
CREATE TABLE `players` (
	`id` text PRIMARY KEY NOT NULL,
	`room_code` text NOT NULL,
	`token` text NOT NULL,
	`name` text NOT NULL,
	`ready` integer DEFAULT false NOT NULL,
	`is_host` integer DEFAULT false NOT NULL,
	`role_index` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	FOREIGN KEY (`room_code`) REFERENCES `rooms`(`code`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `players_token_unique` ON `players` (`token`);--> statement-breakpoint
CREATE INDEX `players_room_code_idx` ON `players` (`room_code`);--> statement-breakpoint
CREATE INDEX `players_last_seen_idx` ON `players` (`last_seen_at`);--> statement-breakpoint
CREATE TABLE `rooms` (
	`code` text PRIMARY KEY NOT NULL,
	`phase` integer DEFAULT 0 NOT NULL,
	`phase_started_at` integer DEFAULT 0 NOT NULL,
	`started` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`expires_at` integer NOT NULL
);
