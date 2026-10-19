CREATE TABLE `commission_rules` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`planId` integer NOT NULL,
	`label` text NOT NULL,
	`invoiceTypes` text NOT NULL,
	`scope` text DEFAULT 'own' NOT NULL,
	`rateBp` integer NOT NULL,
	`sortOrder` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`planId`) REFERENCES `salary_plans`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "commission_rate_range" CHECK("commission_rules"."rateBp" >= 0 and "commission_rules"."rateBp" <= 10000),
	CONSTRAINT "commission_scope" CHECK("commission_rules"."scope" in ('own', 'all'))
);
--> statement-breakpoint
CREATE TABLE `employees` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`firstName` text NOT NULL,
	`lastName` text DEFAULT '' NOT NULL,
	`fatherName` text,
	`nationalId` text,
	`phone` text,
	`department` text,
	`userId` integer,
	`isActive` integer DEFAULT true NOT NULL,
	`hireDate` integer,
	`notes` text,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `employees_nationalId_unique` ON `employees` (`nationalId`);--> statement-breakpoint
CREATE UNIQUE INDEX `employees_userId_unique` ON `employees` (`userId`);--> statement-breakpoint
CREATE TABLE `payslip_line_invoices` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`payslipLineId` integer NOT NULL,
	`invoiceId` integer NOT NULL,
	`profit` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`payslipLineId`) REFERENCES `payslip_lines`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`invoiceId`) REFERENCES `invoices`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `payslip_line_invoices_line_idx` ON `payslip_line_invoices` (`payslipLineId`);--> statement-breakpoint
CREATE TABLE `payslip_lines` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`payslipId` integer NOT NULL,
	`ruleId` integer,
	`label` text NOT NULL,
	`invoiceTypes` text NOT NULL,
	`rateBp` integer NOT NULL,
	`basisAmount` integer DEFAULT 0 NOT NULL,
	`amount` integer DEFAULT 0 NOT NULL,
	`invoiceCount` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`payslipId`) REFERENCES `payslips`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`ruleId`) REFERENCES `commission_rules`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `payslip_payments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`payslipId` integer NOT NULL,
	`amount` integer NOT NULL,
	`method` text NOT NULL,
	`bankId` integer,
	`paidAt` integer NOT NULL,
	`reference` text,
	`notes` text,
	`status` text DEFAULT 'active' NOT NULL,
	`voidedAt` integer,
	`voidedByUserId` integer,
	`createdByUserId` integer,
	`clientRequestId` text NOT NULL,
	`createdAt` integer NOT NULL,
	FOREIGN KEY (`payslipId`) REFERENCES `payslips`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`bankId`) REFERENCES `banks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`voidedByUserId`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "payslip_payment_positive" CHECK("payslip_payments"."amount" > 0),
	CONSTRAINT "payslip_payment_status" CHECK("payslip_payments"."status" in ('active', 'voided')),
	CONSTRAINT "payslip_payment_bank" CHECK("payslip_payments"."method" <> 'bank_transfer' or "payslip_payments"."bankId" is not null)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payslip_payments_clientRequestId_unique` ON `payslip_payments` (`clientRequestId`);--> statement-breakpoint
CREATE INDEX `payslip_payments_payslip_status_idx` ON `payslip_payments` (`payslipId`,`status`);--> statement-breakpoint
CREATE TABLE `payslips` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`formNumber` integer NOT NULL,
	`employeeId` integer NOT NULL,
	`periodKey` text NOT NULL,
	`periodStart` integer NOT NULL,
	`periodEnd` integer NOT NULL,
	`baseSalary` integer DEFAULT 0 NOT NULL,
	`commissionTotal` integer DEFAULT 0 NOT NULL,
	`bonus` integer DEFAULT 0 NOT NULL,
	`bonusNote` text,
	`deductions` integer DEFAULT 0 NOT NULL,
	`deductionNote` text,
	`netAmount` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`finalizedAt` integer,
	`finalizedByUserId` integer,
	`voidedAt` integer,
	`voidedByUserId` integer,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`employeeId`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`finalizedByUserId`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`voidedByUserId`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "payslip_status" CHECK("payslips"."status" in ('draft', 'finalized', 'paid', 'voided')),
	CONSTRAINT "payslip_amounts_nonneg" CHECK("payslips"."netAmount" >= 0 and "payslips"."bonus" >= 0 and "payslips"."deductions" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payslips_formNumber_unique` ON `payslips` (`formNumber`);--> statement-breakpoint
CREATE INDEX `payslips_employee_period_idx` ON `payslips` (`employeeId`,`periodKey`);--> statement-breakpoint
CREATE TABLE `salary_plans` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`employeeId` integer NOT NULL,
	`baseSalary` integer DEFAULT 0 NOT NULL,
	`effectiveFrom` text NOT NULL,
	`createdByUserId` integer,
	`createdAt` integer NOT NULL,
	FOREIGN KEY (`employeeId`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "salary_plan_base_nonneg" CHECK("salary_plans"."baseSalary" >= 0)
);
--> statement-breakpoint
CREATE INDEX `salary_plans_employee_from_idx` ON `salary_plans` (`employeeId`,`effectiveFrom`);--> statement-breakpoint
ALTER TABLE `invoices` ADD `staffId` integer REFERENCES employees(id);--> statement-breakpoint
CREATE INDEX `invoices_staff_idx` ON `invoices` (`staffId`);