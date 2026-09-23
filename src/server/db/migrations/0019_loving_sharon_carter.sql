PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_workshop_part_usages` (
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
--> statement-breakpoint
INSERT INTO `__new_workshop_part_usages`("id", "partItemId", "quantity", "unitPrice", "totalPrice", "usedByUserId", "notes", "productId", "status", "voidedAt", "voidedByUserId", "createdAt", "updatedAt") SELECT "id", "partItemId", "quantity", "unitPrice", "totalPrice", "usedByUserId", "notes", "productId", "status", "voidedAt", "voidedByUserId", "createdAt", "updatedAt" FROM `workshop_part_usages`;--> statement-breakpoint
DROP TABLE `workshop_part_usages`;--> statement-breakpoint
ALTER TABLE `__new_workshop_part_usages` RENAME TO `workshop_part_usages`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
ALTER TABLE `products` ADD `boughtPrice` integer DEFAULT 0 NOT NULL;