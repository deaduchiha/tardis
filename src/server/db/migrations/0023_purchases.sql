ALTER TABLE `customers` ADD `isSupplier` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `lastBoughtPrice` integer;--> statement-breakpoint
ALTER TABLE `products` ADD `lastBoughtAt` integer;--> statement-breakpoint
UPDATE `customers` SET `isSupplier` = 1 WHERE `id` IN (SELECT DISTINCT `customerId` FROM `invoices` WHERE `type` = 'buy' AND `customerId` IS NOT NULL);--> statement-breakpoint
UPDATE `products` SET
	`lastBoughtPrice` = (SELECT ii.`price` FROM `invoice_items` ii JOIN `invoices` i ON i.`id` = ii.`invoiceId` WHERE ii.`productId` = `products`.`id` AND ii.`kind` = 'buy' AND i.`status` != 'canceled' ORDER BY i.`createdDate` DESC, ii.`id` DESC LIMIT 1),
	`lastBoughtAt` = (SELECT i.`createdDate` FROM `invoice_items` ii JOIN `invoices` i ON i.`id` = ii.`invoiceId` WHERE ii.`productId` = `products`.`id` AND ii.`kind` = 'buy' AND i.`status` != 'canceled' ORDER BY i.`createdDate` DESC, ii.`id` DESC LIMIT 1);
