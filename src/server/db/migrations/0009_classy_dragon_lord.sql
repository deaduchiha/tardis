PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_bill_sun_glasses` (
	`id` integer PRIMARY KEY NOT NULL,
	`billId` integer NOT NULL,
	`frameId` integer NOT NULL,
	FOREIGN KEY (`billId`) REFERENCES `bills`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`frameId`) REFERENCES `frames`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_bill_sun_glasses`("billId", "frameId") SELECT "billId", "frameId" FROM `bill_sun_glasses`;--> statement-breakpoint
DROP TABLE `bill_sun_glasses`;--> statement-breakpoint
ALTER TABLE `__new_bill_sun_glasses` RENAME TO `bill_sun_glasses`;--> statement-breakpoint
PRAGMA foreign_keys=ON;
