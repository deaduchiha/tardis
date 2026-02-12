-- Remove auto-generated product_items for products that are not managed via sub-products.
-- Previous versions of migration 0005 created one product_items row per products.qty
-- for all products, but by default products should have no sub-products
-- (hasSubProducts = 0) unless explicitly enabled.

DELETE FROM `product_items`
WHERE `productId` IN (
  SELECT `id` FROM `products` WHERE `hasSubProducts` = 0
);

