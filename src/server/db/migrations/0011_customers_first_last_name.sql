PRAGMA foreign_keys=OFF;
--> statement-breakpoint
CREATE TABLE `__new_customers` (
	`id` integer PRIMARY KEY NOT NULL,
	`firstName` text NOT NULL,
	`lastName` text DEFAULT '' NOT NULL,
	`gender` text,
	`phone` text,
	`birthDate` integer,
	`address` text,
	`isPartner` integer DEFAULT false,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_customers`("id", "firstName", "lastName", "gender", "phone", "birthDate", "address", "isPartner", "createdAt", "updatedAt")
SELECT
	`id`,
	CASE
		WHEN trim(coalesce(`name`, '')) = '' THEN 'بدون نام'
		WHEN instr(trim(`name`), ' ') > 0 THEN substr(trim(`name`), 1, instr(trim(`name`), ' ') - 1)
		ELSE trim(`name`)
	END,
	CASE
		WHEN instr(trim(coalesce(`name`, '')), ' ') > 0 THEN trim(substr(trim(`name`), instr(trim(`name`), ' ') + 1))
		ELSE ''
	END,
	`gender`,
	`phone`,
	`birthDate`,
	`address`,
	`isPartner`,
	`createdAt`,
	`updatedAt`
FROM `customers`;
--> statement-breakpoint
DROP TABLE `customers`;
--> statement-breakpoint
ALTER TABLE `__new_customers` RENAME TO `customers`;
--> statement-breakpoint
CREATE UNIQUE INDEX `customers_phone_unique` ON `customers` (`phone`);
--> statement-breakpoint
PRAGMA foreign_keys=ON;
