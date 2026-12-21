ALTER TABLE "public"."members" ALTER COLUMN "role" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "public"."members" ALTER COLUMN "role" SET DATA TYPE text USING "role"::text;--> statement-breakpoint
-- Filet de sécurité : d'anciennes fiches au rôle 'admin' (valeur supprimée) repassent au rôle 'member'.
UPDATE "public"."members" SET "role" = 'member' WHERE "role" = 'admin';--> statement-breakpoint
DROP TYPE "public"."member_role";--> statement-breakpoint
CREATE TYPE "public"."member_role" AS ENUM('member', 'volunteer', 'board');--> statement-breakpoint
ALTER TABLE "public"."members" ALTER COLUMN "role" SET DATA TYPE "public"."member_role" USING "role"::"public"."member_role";--> statement-breakpoint
ALTER TABLE "public"."members" ALTER COLUMN "role" SET DEFAULT 'member';--> statement-breakpoint
CREATE UNIQUE INDEX "users_member_idx" ON "users" USING btree ("member_id");
