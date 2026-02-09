PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_eye_numbers` (
	`id` integer PRIMARY KEY NOT NULL,
	`sphRight` integer DEFAULT 0 NOT NULL,
	`clyRight` integer DEFAULT 0 NOT NULL,
	`axeRight` integer DEFAULT 0 NOT NULL,
	`prismRight` integer DEFAULT 0 NOT NULL,
	`sphLeft` integer DEFAULT 0 NOT NULL,
	`clyLeft` integer DEFAULT 0 NOT NULL,
	`axeLeft` integer DEFAULT 0 NOT NULL,
	`prismLeft` integer DEFAULT 0 NOT NULL,
	`pd` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_eye_numbers`("id", "sphRight", "clyRight", "axeRight", "prismRight", "sphLeft", "clyLeft", "axeLeft", "prismLeft", "pd") SELECT "id", "sphRight", "clyRight", "axeRight", "prismRight", "sphLeft", "clyLeft", "axeLeft", "prismLeft", "pd" FROM `eye_numbers`;--> statement-breakpoint
DROP TABLE `eye_numbers`;--> statement-breakpoint
ALTER TABLE `__new_eye_numbers` RENAME TO `eye_numbers`;--> statement-breakpoint
PRAGMA foreign_keys=ON;