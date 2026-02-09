-- Custom SQL migration file, put your code below! --
UPDATE lenses SET `type`='TWO_CENTERS' WHERE `type`='TINTED';
--> statement-breakpoint
UPDATE lenses SET `type`='GRADUAL' WHERE `type`='GRADIENT';
