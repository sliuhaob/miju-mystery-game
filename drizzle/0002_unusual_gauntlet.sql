CREATE TABLE `deductions` (
	`room_code` text NOT NULL,
	`player_id` text NOT NULL,
	`suspect_player_id` text NOT NULL,
	`weapon` text NOT NULL,
	`escape_method` text NOT NULL,
	`death_time` text NOT NULL,
	`letter_author_player_id` text NOT NULL,
	`submitted_at` integer NOT NULL,
	PRIMARY KEY(`room_code`, `player_id`),
	FOREIGN KEY (`room_code`) REFERENCES `rooms`(`code`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_deductions_room` ON `deductions` (`room_code`);--> statement-breakpoint
CREATE TABLE `phase_submissions` (
	`room_code` text NOT NULL,
	`player_id` text NOT NULL,
	`phase` integer NOT NULL,
	`kind` text NOT NULL,
	`payload_json` text DEFAULT '{}' NOT NULL,
	`submitted_at` integer NOT NULL,
	PRIMARY KEY(`room_code`, `player_id`, `phase`, `kind`),
	FOREIGN KEY (`room_code`) REFERENCES `rooms`(`code`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_phase_submissions_progress` ON `phase_submissions` (`room_code`,`phase`,`kind`);--> statement-breakpoint
CREATE TABLE `player_evidence` (
	`room_code` text NOT NULL,
	`player_id` text NOT NULL,
	`evidence_id` text NOT NULL,
	`revealed_at` integer,
	`forced` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`room_code`, `player_id`, `evidence_id`),
	FOREIGN KEY (`room_code`) REFERENCES `rooms`(`code`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_player_evidence_room_revealed` ON `player_evidence` (`room_code`,`revealed_at`);--> statement-breakpoint
CREATE TABLE `room_clues` (
	`room_code` text NOT NULL,
	`clue_id` text NOT NULL,
	`round` integer NOT NULL,
	`location_id` text NOT NULL,
	`discovered_by` text,
	`discovered_at` integer,
	`shared_at` integer,
	`shared_by` text,
	PRIMARY KEY(`room_code`, `clue_id`),
	FOREIGN KEY (`room_code`) REFERENCES `rooms`(`code`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_room_clues_location` ON `room_clues` (`room_code`,`round`,`location_id`);--> statement-breakpoint
CREATE INDEX `idx_room_clues_discovered_by` ON `room_clues` (`room_code`,`discovered_by`);--> statement-breakpoint
CREATE TABLE `room_events` (
	`id` text PRIMARY KEY NOT NULL,
	`room_code` text NOT NULL,
	`player_id` text,
	`event_type` text NOT NULL,
	`payload_json` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`room_code`) REFERENCES `rooms`(`code`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_room_events_room_created` ON `room_events` (`room_code`,`created_at`);--> statement-breakpoint
CREATE TABLE `timeline_placements` (
	`room_code` text NOT NULL,
	`event_id` text NOT NULL,
	`standard_slot` text DEFAULT '' NOT NULL,
	`clock_slot` text DEFAULT '' NOT NULL,
	`updated_by` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`room_code`, `event_id`),
	FOREIGN KEY (`room_code`) REFERENCES `rooms`(`code`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `messages` ADD `kind` text DEFAULT 'chat' NOT NULL;--> statement-breakpoint
ALTER TABLE `messages` ADD `payload_json` text;--> statement-breakpoint
ALTER TABLE `players` ADD `identity_revealed` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `players` ADD `last_confirmed_phase` integer DEFAULT -1 NOT NULL;--> statement-breakpoint
ALTER TABLE `players` ADD `reserved_secret` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `rooms` ADD `case_version` text DEFAULT 'fog-v1' NOT NULL;--> statement-breakpoint
ALTER TABLE `rooms` ADD `phase_ends_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `rooms` ADD `paused_at` integer;--> statement-breakpoint
ALTER TABLE `rooms` ADD `paused_total_ms` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `rooms` ADD `hint_level` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `rooms` ADD `turn_index` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `rooms` ADD `turn_ends_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `rooms` ADD `revision` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `rooms` ADD `final_score` integer;--> statement-breakpoint
ALTER TABLE `rooms` ADD `outcome` text;--> statement-breakpoint
ALTER TABLE `rooms` ADD `ended_at` integer;--> statement-breakpoint
PRAGMA optimize;
