-- Removes the account created on the live site while testing the Azure deployment on 22 Dec 2026,
-- with its one chat message and one prediction. The pattern matches only that account's address.
DELETE FROM "chat_messages" WHERE "user_id" IN (SELECT "id" FROM "users" WHERE "email" ~ '^azure-check-[0-9]+@example\.com$' AND "role" = 'fan');--> statement-breakpoint
DELETE FROM "predictions" WHERE "user_id" IN (SELECT "id" FROM "users" WHERE "email" ~ '^azure-check-[0-9]+@example\.com$' AND "role" = 'fan');--> statement-breakpoint
DELETE FROM "users" WHERE "email" ~ '^azure-check-[0-9]+@example\.com$' AND "role" = 'fan';
