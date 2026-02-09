ALTER TABLE `users` ADD `name` text NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `password` text;--> statement-breakpoint
ALTER TABLE `users` ADD `phoneNumber` text NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `birthDate` integer;--> statement-breakpoint
ALTER TABLE `users` ADD `gender` text;--> statement-breakpoint
ALTER TABLE `users` ADD `createdAt` integer NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `updatedAt` integer NOT NULL;