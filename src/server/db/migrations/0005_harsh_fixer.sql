CREATE TABLE `product_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`productId` integer NOT NULL,
	`serialNumber` text,
	`price` integer NOT NULL,
	`description` text,
	`status` text DEFAULT 'in_stock' NOT NULL,
	`invoiceItemId` integer,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`invoiceItemId`) REFERENCES `invoice_items`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `product_items_serialNumber_unique` ON `product_items` (`serialNumber`);
--> statement-breakpoint
-- Seed initial product_items from existing products.qty so each existing unit has a row.
INSERT INTO `product_items` (
  `productId`,
  `serialNumber`,
  `price`,
  `description`,
  `status`,
  `createdAt`,
  `updatedAt`
)
SELECT
  p.`id` as productId,
  NULL as serialNumber,
  p.`price` as price,
  NULL as description,
  'in_stock' as status,
  strftime('%s','now') as createdAt,
  strftime('%s','now') as updatedAt
FROM `products` p
WHERE p.`qty` > 0
-- one row per existing unit
-- (SQLite trick: cross-join a generated numbers table)
JOIN (
  WITH RECURSIVE cnt(x) AS (
    SELECT 1
    UNION ALL
    SELECT x+1 FROM cnt WHERE x < 1000
  )
  SELECT x FROM cnt
) AS gen
ON gen.x <= p.`qty`;