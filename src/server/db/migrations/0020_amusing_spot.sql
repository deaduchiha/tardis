PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_frames` (
	`id` integer PRIMARY KEY NOT NULL,
	`brandId` integer,
	`companyId` integer,
	`group` text NOT NULL,
	`gender` text NOT NULL,
	`type` text NOT NULL,
	`modelCode` text NOT NULL,
	`colorCode` text NOT NULL,
	`size` integer NOT NULL,
	`price` integer NOT NULL,
	`currencyId` integer NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`brandId`) REFERENCES `brands`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`currencyId`) REFERENCES `currencies`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
INSERT INTO `__new_frames`("id", "brandId", "companyId", "group", "gender", "type", "modelCode", "colorCode", "size", "price", "currencyId", "createdAt", "updatedAt") SELECT "id", "brandId", "companyId", "group", "gender", "type", "modelCode", "colorCode", "size", "price", "currencyId", "createdAt", "updatedAt" FROM `frames`;--> statement-breakpoint
DROP TABLE `frames`;--> statement-breakpoint
ALTER TABLE `__new_frames` RENAME TO `frames`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `frames_unique_together` ON `frames` (`brandId`,`group`,`gender`,`type`,`companyId`,`modelCode`,`colorCode`,`size`);