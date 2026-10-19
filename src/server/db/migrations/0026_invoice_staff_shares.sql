CREATE TABLE `invoice_staff` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`invoiceId` integer NOT NULL,
	`employeeId` integer NOT NULL,
	`shareBp` integer NOT NULL,
	FOREIGN KEY (`invoiceId`) REFERENCES `invoices`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`employeeId`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "invoice_staff_share_range" CHECK("invoice_staff"."shareBp" > 0 and "invoice_staff"."shareBp" <= 10000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invoice_staff_invoice_employee_idx` ON `invoice_staff` (`invoiceId`,`employeeId`);--> statement-breakpoint
CREATE INDEX `invoice_staff_employee_idx` ON `invoice_staff` (`employeeId`);--> statement-breakpoint
ALTER TABLE `payslip_line_invoices` ADD `shareBp` integer DEFAULT 10000 NOT NULL;--> statement-breakpoint
-- Invoices assigned through the old single-staff column keep that person at a 100% share
INSERT INTO `invoice_staff` (`invoiceId`, `employeeId`, `shareBp`)
SELECT `id`, `staffId`, 10000 FROM `invoices` WHERE `staffId` IS NOT NULL;
