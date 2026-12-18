CREATE TYPE "public"."civility" AS ENUM('mr', 'mme', 'mlle');--> statement-breakpoint
CREATE TYPE "public"."member_role" AS ENUM('member', 'volunteer', 'board', 'admin');--> statement-breakpoint
CREATE TYPE "public"."member_status" AS ENUM('active', 'draft', 'resigned');--> statement-breakpoint
CREATE TYPE "public"."repair_result" AS ENUM('repaired', 'unrepairable', 'in_progress', 'abandoned', 'pending_parts');--> statement-breakpoint
CREATE TYPE "public"."session_type" AS ENUM('repair', 'training', 'meeting', 'other');--> statement-breakpoint
CREATE TYPE "public"."table_role" AS ENUM('responsable', 'secondaire', 'formation');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('admin', 'treasurer', 'volunteer', 'viewer');--> statement-breakpoint
CREATE TABLE "attendances" (
	"id" serial PRIMARY KEY NOT NULL,
	"member_id" integer NOT NULL,
	"session_id" integer NOT NULL,
	"table_id" integer,
	"role" text,
	"table_role" "table_role",
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cerfa_sequence" (
	"id" serial PRIMARY KEY NOT NULL,
	"year" integer NOT NULL,
	"last_number" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "cerfa_sequence_year_unique" UNIQUE("year")
);
--> statement-breakpoint
CREATE TABLE "donations" (
	"id" serial PRIMARY KEY NOT NULL,
	"member_id" integer,
	"donor_firstname" text NOT NULL,
	"donor_lastname" text NOT NULL,
	"donor_email" text,
	"donor_address" text,
	"donor_zip" text,
	"donor_town" text,
	"amount" numeric(10, 2) NOT NULL,
	"donation_date" date NOT NULL,
	"payment_method" text,
	"cerfa_number" integer,
	"cerfa_generated_at" timestamp with time zone,
	"cerfa_pdf_path" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "donations_cerfa_number_unique" UNIQUE("cerfa_number")
);
--> statement-breakpoint
CREATE TABLE "magic_links" (
	"id" serial PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"token_hash" text NOT NULL,
	"user_id" integer,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "magic_links_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "members" (
	"id" serial PRIMARY KEY NOT NULL,
	"old_dolibarr_id" integer,
	"civility" "civility",
	"firstname" text NOT NULL,
	"lastname" text NOT NULL,
	"email" text,
	"phone_mobile" text,
	"phone_perso" text,
	"address" text,
	"zip" text,
	"town" text,
	"country_code" text DEFAULT 'FR' NOT NULL,
	"status" "member_status" DEFAULT 'draft' NOT NULL,
	"member_type" text DEFAULT 'standard' NOT NULL,
	"role" "member_role" DEFAULT 'member' NOT NULL,
	"membership_ends_at" date,
	"provenance" text,
	"secteur_geo" text,
	"consent_sms" boolean DEFAULT false NOT NULL,
	"consent_email" boolean DEFAULT false NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"validated_at" timestamp with time zone,
	CONSTRAINT "members_old_dolibarr_id_unique" UNIQUE("old_dolibarr_id")
);
--> statement-breakpoint
CREATE TABLE "memberships" (
	"id" serial PRIMARY KEY NOT NULL,
	"old_dolibarr_id" integer,
	"member_id" integer NOT NULL,
	"amount" numeric(10, 2) NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"payment_date" date,
	"label" text,
	"year" integer,
	"payment_method" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memberships_old_dolibarr_id_unique" UNIQUE("old_dolibarr_id")
);
--> statement-breakpoint
CREATE TABLE "repairs" (
	"id" serial PRIMARY KEY NOT NULL,
	"old_dolibarr_id" integer,
	"member_id" integer,
	"session_id" integer,
	"table_id" integer,
	"object_description" text NOT NULL,
	"category" text,
	"breakage_description" text,
	"result" "repair_result",
	"resolution_notes" text,
	"weight_kg" numeric(10, 2),
	"co2_saved_kg" numeric(10, 2),
	"repairer_member_id" integer,
	"repairer_name" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "repairs_old_dolibarr_id_unique" UNIQUE("old_dolibarr_id")
);
--> statement-breakpoint
CREATE TABLE "session_tables" (
	"id" serial PRIMARY KEY NOT NULL,
	"session_id" integer NOT NULL,
	"name" text NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"type" "session_type" DEFAULT 'repair' NOT NULL,
	"date" date NOT NULL,
	"start_time" text,
	"end_time" text,
	"location" text DEFAULT 'Salle associative',
	"label" text,
	"notes" text,
	"trainer_name" text,
	"max_participants" integer,
	"repairs_count" integer DEFAULT 0,
	"total_weight_kg" numeric(10, 2) DEFAULT '0',
	"total_co2_saved_kg" numeric(10, 2) DEFAULT '0',
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"role" "user_role" DEFAULT 'viewer' NOT NULL,
	"member_id" integer,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "attendances" ADD CONSTRAINT "attendances_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendances" ADD CONSTRAINT "attendances_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendances" ADD CONSTRAINT "attendances_table_id_session_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."session_tables"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "donations" ADD CONSTRAINT "donations_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "magic_links" ADD CONSTRAINT "magic_links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repairs" ADD CONSTRAINT "repairs_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repairs" ADD CONSTRAINT "repairs_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repairs" ADD CONSTRAINT "repairs_table_id_session_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."session_tables"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repairs" ADD CONSTRAINT "repairs_repairer_member_id_members_id_fk" FOREIGN KEY ("repairer_member_id") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_tables" ADD CONSTRAINT "session_tables_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attendances_member_session_idx" ON "attendances" USING btree ("member_id","session_id");--> statement-breakpoint
CREATE INDEX "attendances_session_idx" ON "attendances" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "attendances_table_idx" ON "attendances" USING btree ("table_id");--> statement-breakpoint
CREATE INDEX "donations_member_idx" ON "donations" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "donations_date_idx" ON "donations" USING btree ("donation_date");--> statement-breakpoint
CREATE INDEX "donations_cerfa_idx" ON "donations" USING btree ("cerfa_number");--> statement-breakpoint
CREATE INDEX "magic_links_token_idx" ON "magic_links" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "members_email_idx" ON "members" USING btree ("email");--> statement-breakpoint
CREATE INDEX "members_lastname_idx" ON "members" USING btree ("lastname");--> statement-breakpoint
CREATE INDEX "members_status_idx" ON "members" USING btree ("status");--> statement-breakpoint
CREATE INDEX "memberships_member_idx" ON "memberships" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "memberships_year_idx" ON "memberships" USING btree ("year");--> statement-breakpoint
CREATE INDEX "repairs_member_idx" ON "repairs" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "repairs_session_idx" ON "repairs" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "repairs_table_idx" ON "repairs" USING btree ("table_id");--> statement-breakpoint
CREATE INDEX "repairs_result_idx" ON "repairs" USING btree ("result");--> statement-breakpoint
CREATE INDEX "session_tables_session_idx" ON "session_tables" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "sessions_date_idx" ON "sessions" USING btree ("date");--> statement-breakpoint
CREATE INDEX "sessions_type_idx" ON "sessions" USING btree ("type");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_idx" ON "users" USING btree ("email");