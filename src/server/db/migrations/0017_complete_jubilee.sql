PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_repair_request_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`repairRequestId` integer NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`price` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`repairRequestId`) REFERENCES `repair_requests`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_repair_request_items`("id", "repairRequestId", "name", "description", "price") SELECT "id", "repairRequestId", "name", "description", "price" FROM `repair_request_items`;--> statement-breakpoint
DROP TABLE `repair_request_items`;--> statement-breakpoint
ALTER TABLE `__new_repair_request_items` RENAME TO `repair_request_items`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
ALTER TABLE `repair_requests` ADD `type` text DEFAULT 'repair' NOT NULL;