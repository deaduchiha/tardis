CREATE TABLE `checks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`checkDate` integer NOT NULL,
	`dueDate` integer NOT NULL,
	`amount` integer NOT NULL,
	`checkNumber` text,
	`bankName` text,
	`partyName` text NOT NULL,
	`direction` text DEFAULT 'received' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`notes` text,
	`createdByUserId` integer NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
