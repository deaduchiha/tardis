PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_bills` (
	`id` integer PRIMARY KEY NOT NULL,
	`ticketNumber` integer NOT NULL,
	`type` text NOT NULL,
	`customerId` integer NOT NULL,
	`medicalGlassId` integer,
	`billLensType` text,
	`repairItems` text,
	`repairSend` text,
	`totalCost` integer DEFAULT 0 NOT NULL,
	`off` integer DEFAULT 0 NOT NULL,
	`depositCost` integer DEFAULT 0 NOT NULL,
	`remainingCost` integer DEFAULT 0 NOT NULL,
	`depositBankId` integer,
	`totalBankId` integer,
	`hasGuarantee` integer DEFAULT false NOT NULL,
	`orderDate` integer NOT NULL,
	`deliveryDate` integer,
	`description` text NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`medicalGlassId`) REFERENCES `medical_glasses`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`depositBankId`) REFERENCES `banks`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`totalBankId`) REFERENCES `banks`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
INSERT INTO `__new_bills`("id", "ticketNumber", "type", "customerId", "medicalGlassId", "billLensType", "repairItems", "repairSend", "totalCost", "off", "depositCost", "remainingCost", "depositBankId", "totalBankId", "hasGuarantee", "orderDate", "deliveryDate", "description", "createdAt", "updatedAt") SELECT "id", "ticketNumber", "type", "customerId", "medicalGlassId", "billLensType", "repairItems", "repairSend", "totalCost", "off", "depositCost", "remainingCost", "depositBankId", "totalBankId", "hasGuarantee", "orderDate", "deliveryDate", "description", "createdAt", "updatedAt" FROM `bills`;--> statement-breakpoint
DROP TABLE `bills`;--> statement-breakpoint
ALTER TABLE `__new_bills` RENAME TO `bills`;--> statement-breakpoint
PRAGMA foreign_keys=ON;
