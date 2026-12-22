ALTER TABLE "arrival_requests" DROP COLUMN "address";--> statement-breakpoint
ALTER TABLE "arrival_requests" DROP COLUMN "zip";--> statement-breakpoint
ALTER TABLE "arrival_requests" DROP COLUMN "consent_email";--> statement-breakpoint
ALTER TABLE "members" DROP COLUMN "civility";--> statement-breakpoint
ALTER TABLE "members" DROP COLUMN "phone_perso";--> statement-breakpoint
ALTER TABLE "members" DROP COLUMN "address";--> statement-breakpoint
ALTER TABLE "members" DROP COLUMN "zip";--> statement-breakpoint
ALTER TABLE "members" DROP COLUMN "country_code";--> statement-breakpoint
ALTER TABLE "members" DROP COLUMN "provenance";--> statement-breakpoint
ALTER TABLE "members" DROP COLUMN "secteur_geo";--> statement-breakpoint
ALTER TABLE "members" DROP COLUMN "consent_sms";--> statement-breakpoint
ALTER TABLE "members" DROP COLUMN "consent_email";--> statement-breakpoint
DROP TYPE "public"."civility";