PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_bills` (
	`id` integer PRIMARY KEY NOT NULL,
	`ticketNumber` integer NOT NULL,
	`type` text NOT NULL,
	`billLensType` text,
	`customerId` integer NOT NULL,
	`medicalGlassId` integer,
	`hasGuarantee` integer DEFAULT false NOT NULL,
	`totalCost` integer DEFAULT 0 NOT NULL,
	`off` integer DEFAULT 0 NOT NULL,
	`depositCost` integer DEFAULT 0 NOT NULL,
	`remainingCost` integer DEFAULT 0 NOT NULL,
	`depositBankId` integer,
	`totalBankId` integer,
	`repairItems` text,
	`repairSend` text,
	`orderDate` integer NOT NULL,
	`deliveryDate` integer NOT NULL,
	`description` text NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`medicalGlassId`) REFERENCES `medical_glasses`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`depositBankId`) REFERENCES `banks`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`totalBankId`) REFERENCES `banks`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
INSERT INTO `__new_bills`("id", "ticketNumber", "type", "billLensType", "customerId", "medicalGlassId", "hasGuarantee", "totalCost", "off", "depositCost", "remainingCost", "depositBankId", "totalBankId", "repairItems", "repairSend", "orderDate", "deliveryDate", "description", "createdAt", "updatedAt") SELECT "id", "ticketNumber", "type", "billLensType", "customerId", "medicalGlassId", "hasGuarantee", "totalCost", "off", "depositCost", "remainingCost", "depositBankId", "totalBankId", "repairItems", "repairSend", "orderDate", "deliveryDate", "description", "createdAt", "updatedAt" FROM `bills`;--> statement-breakpoint
DROP TABLE `bills`;--> statement-breakpoint
ALTER TABLE `__new_bills` RENAME TO `bills`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE TABLE `__new_frames` (
	`id` integer PRIMARY KEY NOT NULL,
	`barcode` text NOT NULL,
	`brandId` integer,
	`companyId` integer,
	`price` integer,
	`group` text NOT NULL,
	`gender` text NOT NULL,
	`type` text NOT NULL,
	`modelCode` text NOT NULL,
	`colorCode` text NOT NULL,
	`size` integer NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`brandId`) REFERENCES `brands`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
INSERT INTO `__new_frames`("id", "barcode", "brandId", "companyId", "price", "group", "gender", "type", "modelCode", "colorCode", "size", "createdAt", "updatedAt") SELECT "id", "barcode", "brandId", "companyId", "price", "group", "gender", "type", "modelCode", "colorCode", "size", "createdAt", "updatedAt" FROM `frames`;--> statement-breakpoint
DROP TABLE `frames`;--> statement-breakpoint
ALTER TABLE `__new_frames` RENAME TO `frames`;--> statement-breakpoint
CREATE UNIQUE INDEX `frames_barcode_unique` ON `frames` (`barcode`);--> statement-breakpoint
CREATE UNIQUE INDEX `frames_unique_together` ON `frames` (`brandId`,`group`,`gender`,`type`,`companyId`,`modelCode`,`colorCode`,`size`);--> statement-breakpoint
CREATE TABLE `__new_medical_glasses` (
	`id` integer PRIMARY KEY NOT NULL,
	`distanceLensId` integer,
	`readingLensId` integer,
	`distanceFrameId` integer,
	`readingFrameId` integer,
	`distanceEyeNumberId` integer,
	`readingEyeNumberId` integer,
	`readingLensPrice` integer DEFAULT 0 NOT NULL,
	`distanceLensPrice` integer DEFAULT 0 NOT NULL,
	`readingFramePrice` integer DEFAULT 0 NOT NULL,
	`distanceFramePrice` integer DEFAULT 0 NOT NULL,
	`doctorId` integer,
	FOREIGN KEY (`distanceLensId`) REFERENCES `lenses`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`readingLensId`) REFERENCES `lenses`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`distanceFrameId`) REFERENCES `frames`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`readingFrameId`) REFERENCES `frames`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`distanceEyeNumberId`) REFERENCES `eye_numbers`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`readingEyeNumberId`) REFERENCES `eye_numbers`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`doctorId`) REFERENCES `doctors`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
INSERT INTO `__new_medical_glasses`("id", "distanceLensId", "readingLensId", "distanceFrameId", "readingFrameId", "distanceEyeNumberId", "readingEyeNumberId", "readingLensPrice", "distanceLensPrice", "readingFramePrice", "distanceFramePrice", "doctorId") SELECT "id", "distanceLensId", "readingLensId", "distanceFrameId", "readingFrameId", "distanceEyeNumberId", "readingEyeNumberId", "readingLensPrice", "distanceLensPrice", "readingFramePrice", "distanceFramePrice", "doctorId" FROM `medical_glasses`;--> statement-breakpoint
DROP TABLE `medical_glasses`;--> statement-breakpoint
ALTER TABLE `__new_medical_glasses` RENAME TO `medical_glasses`;