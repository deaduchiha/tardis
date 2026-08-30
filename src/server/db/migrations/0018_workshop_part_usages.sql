CREATE TABLE `workshop_part_usages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`partItemId` integer NOT NULL,
	`quantity` integer DEFAULT 1 NOT NULL,
	`unitPrice` integer DEFAULT 0 NOT NULL,
	`totalPrice` integer DEFAULT 0 NOT NULL,
	`usedByUserId` integer NOT NULL,
	`notes` text,
	`productId` integer,
	`status` text DEFAULT 'active' NOT NULL,
	`voidedAt` integer,
	`voidedByUserId` integer,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`partItemId`) REFERENCES `part_items`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`usedByUserId`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`voidedByUserId`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
