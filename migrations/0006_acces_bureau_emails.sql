-- Modèle d'accès « admin unique (bureau) » et emails insensibles à la casse.
-- 1. Contrôle des doublons d'email après normalisation lower(trim(email)) :
--    la migration échoue (sans rien modifier) en listant les fiches/comptes
--    à fusionner ou corriger manuellement avant de la relancer.
DO $$
DECLARE
	doublons text;
BEGIN
	SELECT string_agg(format('%s (ids %s)', email_normalise, ids), '; ')
	INTO doublons
	FROM (
		SELECT lower(trim(email)) AS email_normalise, string_agg(id::text, ', ' ORDER BY id) AS ids
		FROM members
		WHERE nullif(trim(email), '') IS NOT NULL
		GROUP BY lower(trim(email))
		HAVING count(*) > 1
	) d;
	IF doublons IS NOT NULL THEN
		RAISE EXCEPTION 'Migration 0006 : emails de membres en double une fois normalisés (minuscules, sans espaces) : %. Fusionnez ou corrigez ces fiches puis relancez la migration.', doublons;
	END IF;

	SELECT string_agg(format('%s (ids %s)', email_normalise, ids), '; ')
	INTO doublons
	FROM (
		SELECT lower(trim(email)) AS email_normalise, string_agg(id::text, ', ' ORDER BY id) AS ids
		FROM users
		GROUP BY lower(trim(email))
		HAVING count(*) > 1
	) d;
	IF doublons IS NOT NULL THEN
		RAISE EXCEPTION 'Migration 0006 : emails de comptes utilisateurs en double une fois normalisés (minuscules, sans espaces) : %. Supprimez ou corrigez ces comptes puis relancez la migration.', doublons;
	END IF;
END $$;--> statement-breakpoint
-- 2. Normalisation des emails existants (chaîne vide → NULL pour les fiches).
UPDATE "members" SET "email" = nullif(lower(trim("email")), '') WHERE "email" IS DISTINCT FROM nullif(lower(trim("email")), '');--> statement-breakpoint
UPDATE "users" SET "email" = lower(trim("email")) WHERE "email" <> lower(trim("email"));--> statement-breakpoint
UPDATE "magic_links" SET "email" = lower(trim("email")) WHERE "email" <> lower(trim("email"));--> statement-breakpoint
-- 3. Index et colonnes (généré par drizzle-kit) : unicité sur lower(email),
--    suppression des index redondants, du rôle applicatif et des colonnes mortes.
ALTER TABLE "users" DROP CONSTRAINT "users_email_unique";--> statement-breakpoint
DROP INDEX "arrival_requests_token_idx";--> statement-breakpoint
DROP INDEX "magic_links_token_idx";--> statement-breakpoint
DROP INDEX "members_email_idx";--> statement-breakpoint
DROP INDEX "users_email_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "members_email_lower_idx" ON "members" USING btree (lower("email"));--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_lower_idx" ON "users" USING btree (lower("email"));--> statement-breakpoint
ALTER TABLE "donations" DROP COLUMN "cerfa_pdf_path";--> statement-breakpoint
ALTER TABLE "members" DROP COLUMN "member_type";--> statement-breakpoint
-- 4. Accès « admin unique » : avant de supprimer le rôle, aucun compte ne doit
--    gagner de droits. Les anciens comptes non admin (trésorier, bénévole,
--    lecteur) sont désactivés. Les comptes admin liés à une fiche qui n'est plus
--    éligible (bureau, active, non archivée) le sont aussi, sauf si cela ne
--    laissait plus aucun compte actif. Les comptes admin historiques sans fiche
--    liée restent actifs (ils avaient déjà tous les droits) et sont signalés
--    « non lié » dans Paramètres pour être rattachés à une fiche.
UPDATE "users" SET "active" = false, "updated_at" = now()
WHERE "active" = true AND "role" <> 'admin';--> statement-breakpoint
UPDATE "users" u SET "active" = false, "updated_at" = now()
WHERE u."active" = true
	AND u."member_id" IS NOT NULL
	AND NOT EXISTS (
		SELECT 1 FROM "members" m
		WHERE m."id" = u."member_id" AND m."role" = 'board' AND m."status" = 'active' AND m."deleted_at" IS NULL
	)
	AND EXISTS (
		SELECT 1 FROM "users" o
		LEFT JOIN "members" om ON om."id" = o."member_id"
		WHERE o."id" <> u."id" AND o."active" = true AND o."role" = 'admin'
			AND (o."member_id" IS NULL OR (om."role" = 'board' AND om."status" = 'active' AND om."deleted_at" IS NULL))
	);--> statement-breakpoint
DELETE FROM "auth_sessions" s USING "users" u WHERE s."user_id" = u."id" AND u."active" = false;--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "role";--> statement-breakpoint
DROP TYPE "public"."user_role";