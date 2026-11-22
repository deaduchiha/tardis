CREATE TABLE `sms_attempts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`messageId` integer NOT NULL,
	`at` integer NOT NULL,
	`result` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sms_campaigns` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`templateId` integer NOT NULL,
	`body` text NOT NULL,
	`audience` text NOT NULL,
	`exclusions` text NOT NULL,
	`variables` text NOT NULL,
	`invoiceId` integer,
	`readyVersion` integer,
	`actorId` integer NOT NULL,
	`createdAt` integer NOT NULL,
	`scheduledAt` integer NOT NULL,
	`expiresAt` integer,
	`confirmedAt` integer,
	`budgetRials` integer NOT NULL,
	`estimatedRials` integer NOT NULL,
	`configHash` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sms_consent_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`customerId` integer NOT NULL,
	`phone` text,
	`consent` text NOT NULL,
	`source` text NOT NULL,
	`actorId` integer NOT NULL,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sms_fulfillment` (
	`invoiceId` integer PRIMARY KEY NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`invoiceId`) REFERENCES `invoices`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `sms_messages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`campaignId` integer NOT NULL,
	`customerId` integer NOT NULL,
	`phone` text NOT NULL,
	`name` text NOT NULL,
	`text` text NOT NULL,
	`parts` integer NOT NULL,
	`localId` text NOT NULL,
	`providerId` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`reason` text,
	`costRials` integer,
	`attempts` integer DEFAULT 0 NOT NULL,
	`nextAttemptAt` integer DEFAULT 0 NOT NULL,
	`submittedAt` integer,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`campaignId`) REFERENCES `sms_campaigns`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sms_messages_localId_unique` ON `sms_messages` (`localId`);--> statement-breakpoint
CREATE INDEX `sms_queue_idx` ON `sms_messages` (`status`,`nextAttemptAt`);--> statement-breakpoint
CREATE INDEX `sms_phone_idx` ON `sms_messages` (`phone`);--> statement-breakpoint
CREATE TABLE `sms_preferences` (
	`customerId` integer PRIMARY KEY NOT NULL,
	`phone` text,
	`consent` text DEFAULT 'unknown' NOT NULL,
	`serviceEnabled` integer DEFAULT true NOT NULL,
	`tags` text DEFAULT '[]' NOT NULL,
	FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `sms_redemptions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`campaignId` integer NOT NULL,
	`invoiceId` integer NOT NULL,
	`actorId` integer NOT NULL,
	`at` integer NOT NULL,
	FOREIGN KEY (`campaignId`) REFERENCES `sms_campaigns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`invoiceId`) REFERENCES `invoices`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sms_redemption_unique` ON `sms_redemptions` (`campaignId`,`invoiceId`);--> statement-breakpoint
CREATE TABLE `sms_segments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`filter` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sms_suppressions` (
	`phone` text PRIMARY KEY NOT NULL,
	`reason` text NOT NULL,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sms_templates` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`key` text NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`body` text NOT NULL,
	`version` integer NOT NULL,
	`active` integer DEFAULT true NOT NULL
);
