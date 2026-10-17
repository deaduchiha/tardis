CREATE TABLE `supplier_payments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`invoiceId` integer NOT NULL,
	`kind` text NOT NULL,
	`amount` integer NOT NULL,
	`paidAt` integer NOT NULL,
	`bankId` integer,
	`reference` text,
	`notes` text,
	`isLegacy` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`voidedAt` integer,
	`voidedByUserId` integer,
	`createdByUserId` integer,
	`clientRequestId` text NOT NULL,
	`createdAt` integer NOT NULL,
	FOREIGN KEY (`invoiceId`) REFERENCES `invoices`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`bankId`) REFERENCES `banks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`voidedByUserId`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "supplier_payment_positive" CHECK("supplier_payments"."amount" > 0),
	CONSTRAINT "supplier_payment_kind" CHECK("supplier_payments"."kind" in ('payment', 'refund')),
	CONSTRAINT "supplier_payment_status" CHECK("supplier_payments"."status" in ('active', 'voided')),
	CONSTRAINT "supplier_payment_bank" CHECK("supplier_payments"."bankId" is not null or "supplier_payments"."isLegacy" = 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `supplier_payments_clientRequestId_unique` ON `supplier_payments` (`clientRequestId`);--> statement-breakpoint
CREATE INDEX `supplier_payments_invoice_status_idx` ON `supplier_payments` (`invoiceId`,`status`);--> statement-breakpoint
ALTER TABLE `invoice_items` ADD `partId` integer REFERENCES parts(id);--> statement-breakpoint
ALTER TABLE `invoice_items` ADD `partItemId` integer REFERENCES part_items(id);--> statement-breakpoint
ALTER TABLE `invoice_items` ADD `jobInvoiceId` integer REFERENCES invoices(id);--> statement-breakpoint
CREATE INDEX `invoice_items_job_idx` ON `invoice_items` (`jobInvoiceId`);--> statement-breakpoint
ALTER TABLE `invoice_part_usages` ADD `unitCost` integer;--> statement-breakpoint
ALTER TABLE `invoices` ADD `clientRequestId` text;--> statement-breakpoint
ALTER TABLE `invoices` ADD `revision` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `invoices` ADD `costSource` text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE `invoices` ADD `postedAt` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `invoices_clientRequestId_unique` ON `invoices` (`clientRequestId`);--> statement-breakpoint
ALTER TABLE `part_items` ADD `sourceInvoiceItemId` integer REFERENCES invoice_items(id);--> statement-breakpoint
ALTER TABLE `repair_request_tool_items` ADD `unitCost` integer;--> statement-breakpoint
ALTER TABLE `workshop_part_usages` ADD `unitCost` integer;
--> statement-breakpoint
INSERT INTO supplier_payments (invoiceId, kind, amount, paidAt, bankId, notes, isLegacy, status, clientRequestId, createdAt)
SELECT id, 'payment', paidAmount, createdDate, CASE WHEN status = 'paid' THEN bankId ELSE NULL END,
'انتقال از سیستم قبلی — تاریخ و جزئیات پرداخت تخمینی است', 1, 'active', 'legacy-buy-' || id, unixepoch()
FROM invoices WHERE type = 'buy' AND status IN ('paid', 'draft') AND paidAmount > 0;
--> statement-breakpoint
UPDATE invoices SET status = 'posted', postedAt = createdDate WHERE type = 'buy' AND status IN ('draft', 'paid');
--> statement-breakpoint
UPDATE invoice_part_usages SET unitCost = (SELECT cost FROM part_items WHERE id = partItemId);
--> statement-breakpoint
UPDATE workshop_part_usages SET unitCost = (SELECT cost FROM part_items WHERE id = partItemId);
--> statement-breakpoint
UPDATE repair_request_tool_items SET unitCost = (SELECT cost FROM part_items WHERE id = partItemId);
--> statement-breakpoint
INSERT INTO app_settings (key, value, updatedAt) VALUES ('cost_snapshot_backfilled_at', CAST(unixepoch() AS TEXT), unixepoch());
