ALTER TABLE "users" ADD COLUMN "nik_hmac" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "nik_last4" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "nik_registered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_nikHmac_unique" UNIQUE("nik_hmac");