CREATE UNIQUE INDEX `currencies_name_unique` ON `currencies` (`name`);

UPDATE currencies SET `name`='تومان',`symbol`='تومان' WHERE `id`=1;
