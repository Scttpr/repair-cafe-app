ALTER TABLE "members" ADD COLUMN "email_opt_out" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Passage du consentement au refus : un membre qui n'avait pas consenti reste
-- exclu des rappels, aucun membre ne se met à recevoir des emails.
UPDATE "members" SET "email_opt_out" = NOT "consent_email";--> statement-breakpoint
-- L'adresse quitte la fiche membre : on la recopie d'abord dans les dons sans
-- adresse dont le reçu n'est pas encore émis, pour pouvoir l'émettre plus tard.
UPDATE "donations" AS d SET
	"donor_address" = coalesce(nullif(d."donor_address", ''), m."address"),
	"donor_zip" = coalesce(nullif(d."donor_zip", ''), m."zip"),
	"donor_town" = coalesce(nullif(d."donor_town", ''), m."town")
FROM "members" AS m
WHERE d."member_id" = m."id"
	AND d."cerfa_number" IS NULL
	AND (coalesce(d."donor_address", '') = '' OR coalesce(d."donor_zip", '') = '' OR coalesce(d."donor_town", '') = '');--> statement-breakpoint
-- Demandes d'accueil avec un don : l'adresse déclarée devient l'adresse du reçu.
UPDATE "arrival_requests" SET
	"don_address" = coalesce("don_address", "address"),
	"don_zip" = coalesce("don_zip", "zip"),
	"don_town" = coalesce("don_town", "town")
WHERE "don_amount" IS NOT NULL;
