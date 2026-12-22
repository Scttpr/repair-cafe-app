ALTER TABLE "donations" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "donations" ADD COLUMN "cancellation_reason" text;