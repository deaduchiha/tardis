PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_checks` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`billId` integer NOT NULL,
	`amount` integer DEFAULT 0 NOT NULL,
	`isPass` integer DEFAULT false NOT NULL,
	`bankName` text NOT NULL,
	`checkDesc` text,
	`date` integer NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`billId`) REFERENCES `bills`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_checks`("id", "name", "billId", "amount", "isPass", "bankName", "checkDesc", "date", "createdAt", "updatedAt") SELECT "id", "name", "billId", "amount", "isPass", "bankName", "checkDesc", "date", "createdAt", "updatedAt" FROM `checks`;--> statement-breakpoint
DROP TABLE `checks`;--> statement-breakpoint
ALTER TABLE `__new_checks` RENAME TO `checks`;--> statement-breakpoint
PRAGMA foreign_keys=ON;