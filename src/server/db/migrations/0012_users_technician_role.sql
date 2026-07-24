-- Role values are stored as free-form text; drizzle enum is app-level.
-- Document technician as a valid users.role value (no SQLite CHECK to migrate).
UPDATE `users` SET `role` = `role` WHERE 0;
