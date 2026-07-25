CREATE TABLE `repair_request_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`repairRequestId` integer NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`price` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`repairRequestId`) REFERENCES `repair_requests`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `repair_request_tool_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`repairRequestId` integer NOT NULL,
	`partItemId` integer NOT NULL,
	`quantity` integer DEFAULT 1 NOT NULL,
	`unitPrice` integer DEFAULT 0 NOT NULL,
	`totalPrice` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`repairRequestId`) REFERENCES `repair_requests`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`partItemId`) REFERENCES `part_items`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `repair_requests` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`createdDate` integer NOT NULL,
	`discount` integer DEFAULT 0 NOT NULL,
	`paidAmount` integer DEFAULT 0 NOT NULL,
	`totalPrice` integer DEFAULT 0 NOT NULL,
	`costAmount` integer,
	`description` text,
	`repairIsConsumable` integer DEFAULT false,
	`customerId` integer,
	`bankId` integer,
	`createdByUserId` integer NOT NULL,
	`reviewedByUserId` integer,
	`reviewedAt` integer,
	`rejectReason` text,
	`acceptedInvoiceId` integer,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`bankId`) REFERENCES `banks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewedByUserId`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`acceptedInvoiceId`) REFERENCES `invoices`(`id`) ON UPDATE no action ON DELETE no action
);
