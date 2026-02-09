CREATE TABLE `banks` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `banks_name_unique` ON `banks` (`name`);--> statement-breakpoint
CREATE TABLE `bill_sun_glasses` (
	`billId` integer NOT NULL,
	`frameId` integer NOT NULL,
	PRIMARY KEY(`billId`, `frameId`),
	FOREIGN KEY (`billId`) REFERENCES `bills`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`frameId`) REFERENCES `frames`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `bills` (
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
	FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`medicalGlassId`) REFERENCES `medical_glasses`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`depositBankId`) REFERENCES `banks`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`totalBankId`) REFERENCES `banks`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `brands` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `brands_name_unique` ON `brands` (`name`);--> statement-breakpoint
CREATE TABLE `checks` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`billId` integer NOT NULL,
	`amount` integer DEFAULT 0 NOT NULL,
	`isPass` integer DEFAULT false NOT NULL,
	`bankName` text NOT NULL,
	`checkDesc` text NOT NULL,
	`date` integer NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`billId`) REFERENCES `bills`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `companies` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`phone` text,
	`address` text,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `companies_name_unique` ON `companies` (`name`);--> statement-breakpoint
CREATE TABLE `customers` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`gender` text,
	`phone` text,
	`birthDate` integer,
	`address` text,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `customers_phone_unique` ON `customers` (`phone`);--> statement-breakpoint
CREATE TABLE `doctors` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `doctors_name_unique` ON `doctors` (`name`);--> statement-breakpoint
CREATE TABLE `eye_numbers` (
	`id` integer PRIMARY KEY NOT NULL,
	`sphRight` real DEFAULT 0 NOT NULL,
	`clyRight` real DEFAULT 0 NOT NULL,
	`axeRight` text DEFAULT '0' NOT NULL,
	`prismRight` text DEFAULT '0' NOT NULL,
	`sphLeft` real DEFAULT 0 NOT NULL,
	`clyLeft` real DEFAULT 0 NOT NULL,
	`axeLeft` text DEFAULT '0' NOT NULL,
	`prismLeft` text DEFAULT '0' NOT NULL,
	`pd` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `frames` (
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
	FOREIGN KEY (`brandId`) REFERENCES `brands`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `frames_barcode_unique` ON `frames` (`barcode`);--> statement-breakpoint
CREATE UNIQUE INDEX `frames_unique_together` ON `frames` (`brandId`,`group`,`gender`,`type`,`companyId`,`modelCode`,`colorCode`,`size`);--> statement-breakpoint
CREATE TABLE `insurance_forms` (
	`id` integer PRIMARY KEY NOT NULL,
	`billId` integer,
	`name` text NOT NULL,
	`frameCost` integer DEFAULT 0 NOT NULL,
	`lensCost` integer DEFAULT 0 NOT NULL,
	`totalCost` integer DEFAULT 0 NOT NULL,
	`date` integer,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`billId`) REFERENCES `bills`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `lenses` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`groupName` text NOT NULL,
	`price` integer,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `medical_glasses` (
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
	FOREIGN KEY (`distanceLensId`) REFERENCES `lenses`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`readingLensId`) REFERENCES `lenses`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`distanceFrameId`) REFERENCES `frames`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`readingFrameId`) REFERENCES `frames`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`distanceEyeNumberId`) REFERENCES `eye_numbers`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`readingEyeNumberId`) REFERENCES `eye_numbers`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`doctorId`) REFERENCES `doctors`(`id`) ON UPDATE no action ON DELETE set null
);
