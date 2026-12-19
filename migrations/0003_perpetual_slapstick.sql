CREATE TYPE "public"."arrival_request_status" AS ENUM('pending', 'validated', 'rejected', 'expired');--> statement-breakpoint
CREATE TABLE "arrival_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"client_request_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"status" "arrival_request_status" DEFAULT 'pending' NOT NULL,
	"session_id" integer,
	"firstname" text NOT NULL,
	"lastname" text NOT NULL,
	"email" text NOT NULL,
	"phone_mobile" text,
	"address" text,
	"zip" text,
	"town" text,
	"consent_email" boolean DEFAULT false NOT NULL,
	"cotisation_amount" numeric(10, 2),
	"cotisation_payment_method" text,
	"don_amount" numeric(10, 2),
	"don_payment_method" text,
	"don_address" text,
	"don_zip" text,
	"don_town" text,
	"object_description" text NOT NULL,
	"category" text,
	"breakage_description" text,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"validated_at" timestamp with time zone,
	"validated_by_user_id" integer,
	"rejection_reason" text,
	"member_id" integer,
	"repair_id" integer,
	"donation_id" integer,
	"table_id" integer,
	CONSTRAINT "arrival_requests_client_request_id_unique" UNIQUE("client_request_id"),
	CONSTRAINT "arrival_requests_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"actor_user_id" integer,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "donations" DROP CONSTRAINT "donations_cerfa_number_unique";--> statement-breakpoint
ALTER TABLE "attendances" DROP CONSTRAINT "attendances_member_id_members_id_fk";
--> statement-breakpoint
ALTER TABLE "donations" DROP CONSTRAINT "donations_member_id_members_id_fk";
--> statement-breakpoint
ALTER TABLE "memberships" DROP CONSTRAINT "memberships_member_id_members_id_fk";
--> statement-breakpoint
ALTER TABLE "repairs" DROP CONSTRAINT "repairs_member_id_members_id_fk";
--> statement-breakpoint
ALTER TABLE "repairs" DROP CONSTRAINT "repairs_repairer_member_id_members_id_fk";
--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_member_id_members_id_fk";
--> statement-breakpoint
ALTER TABLE "donations" ADD COLUMN "cerfa_year" integer;--> statement-breakpoint
ALTER TABLE "donations" ADD COLUMN "cerfa_snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "arrival_requests" ADD CONSTRAINT "arrival_requests_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "arrival_requests" ADD CONSTRAINT "arrival_requests_validated_by_user_id_users_id_fk" FOREIGN KEY ("validated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "arrival_requests" ADD CONSTRAINT "arrival_requests_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "arrival_requests" ADD CONSTRAINT "arrival_requests_repair_id_repairs_id_fk" FOREIGN KEY ("repair_id") REFERENCES "public"."repairs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "arrival_requests" ADD CONSTRAINT "arrival_requests_donation_id_donations_id_fk" FOREIGN KEY ("donation_id") REFERENCES "public"."donations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "arrival_requests" ADD CONSTRAINT "arrival_requests_table_id_session_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."session_tables"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "arrival_requests_token_idx" ON "arrival_requests" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "arrival_requests_status_idx" ON "arrival_requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "arrival_requests_session_idx" ON "arrival_requests" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "audit_logs_entity_idx" ON "audit_logs" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "attendances" ADD CONSTRAINT "attendances_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "donations" ADD CONSTRAINT "donations_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repairs" ADD CONSTRAINT "repairs_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repairs" ADD CONSTRAINT "repairs_repairer_member_id_members_id_fk" FOREIGN KEY ("repairer_member_id") REFERENCES "public"."members"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
UPDATE "donations" SET "cerfa_year" = COALESCE(EXTRACT(YEAR FROM "cerfa_generated_at")::integer, EXTRACT(YEAR FROM "donation_date")::integer) WHERE "cerfa_number" IS NOT NULL AND "cerfa_year" IS NULL;--> statement-breakpoint
INSERT INTO "cerfa_sequence" ("year", "last_number")
SELECT "cerfa_year", MAX("cerfa_number") FROM "donations"
WHERE "cerfa_number" IS NOT NULL AND "cerfa_year" IS NOT NULL
GROUP BY "cerfa_year"
ON CONFLICT ("year") DO UPDATE SET "last_number" = GREATEST("cerfa_sequence"."last_number", EXCLUDED."last_number");--> statement-breakpoint
CREATE UNIQUE INDEX "donations_cerfa_year_number_idx" ON "donations" USING btree ("cerfa_year","cerfa_number");--> statement-breakpoint
CREATE INDEX "members_deleted_at_idx" ON "members" USING btree ("deleted_at");