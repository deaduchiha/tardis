CREATE TABLE `currencies` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`price` integer NOT NULL,
	`symbol` text NOT NULL,
	`isMainCurrency` integer DEFAULT false
);
--> statement-breakpoint
ALTER TABLE `frames` ADD `currencyId` integer REFERENCES currencies(id);
--> statement-breakpoint
INSERT INTO currencies (`name`, `price`, `symbol`, `isMainCurrency`) values ('تومن', 1, 'تومن', 1);
