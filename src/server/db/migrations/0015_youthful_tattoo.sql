CREATE TABLE `invoice_part_usages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`invoiceId` integer NOT NULL,
	`partItemId` integer NOT NULL,
	`quantity` integer DEFAULT 1 NOT NULL,
	`unitPrice` integer DEFAULT 0 NOT NULL,
	`totalPrice` integer DEFAULT 0 NOT NULL,
	`usedByUserId` integer,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`invoiceId`) REFERENCES `invoices`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`partItemId`) REFERENCES `part_items`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`usedByUserId`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
