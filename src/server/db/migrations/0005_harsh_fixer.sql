CREATE TABLE `product_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`productId` integer NOT NULL,
	`serialNumber` text,
	`price` integer NOT NULL,
	`description` text,
	`status` text DEFAULT 'in_stock' NOT NULL,
	`invoiceItemId` integer,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`invoiceItemId`) REFERENCES `invoice_items`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `product_items_serialNumber_unique` ON `product_items` (`serialNumber`);