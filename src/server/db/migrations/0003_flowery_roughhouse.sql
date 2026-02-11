ALTER TABLE `banks` ADD `cardNumber` text;--> statement-breakpoint
CREATE UNIQUE INDEX `banks_cardNumber_unique` ON `banks` (`cardNumber`);