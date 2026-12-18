/**
 * Script d'import des données migrées depuis Dolibarr.
 *
 * Usage:
 *   npm run db:import
 *
 * Lit les fichiers JSON (members.json, memberships.json, repairs.json) dans
 * le dossier défini par MIGRATION_OUTPUT_DIR (défaut : ./migration-output/
 * à la racine du dépôt) et les importe dans PostgreSQL.
 * Préserve les anciens IDs Dolibarr dans oldDolibarrId pour traçabilité.
 *
 * Ce script importe des DONNÉES PERSONNELLES : ne committez jamais le
 * dossier de sortie dans git (il est dans .gitignore).
 */

import { readFileSync } from 'fs';
import { join, dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { db } from '../src/lib/server/db/index';
import * as schema from '../src/lib/server/db/schema';
import { getSetting } from '../src/lib/server/services/settings';

const __dirname = dirname(fileURLToPath(import.meta.url));
const MIGRATION_OUTPUT = resolve(
	process.env.MIGRATION_OUTPUT_DIR ?? join(__dirname, '../migration-output')
);

interface MigratedMember {
	old_dolibarr_id: number;
	civility: 'mr' | 'mme' | 'mlle' | null;
	firstname: string | null;
	lastname: string | null;
	email: string | null;
	phone_mobile: string | null;
	phone_perso: string | null;
	address: string | null;
	zip: string | null;
	town: string | null;
	country_code: string;
	status: 'active' | 'draft' | 'resigned';
	member_type: string;
	provenance: string | null;
	secteur_geo: string | null;
	consent_sms: boolean;
	consent_email: boolean;
	membership_ends_at: string | null;
	created_at: string | null;
	validated_at: string | null;
	updated_at: string | null;
}

interface MigratedMembership {
	old_dolibarr_id: number;
	old_member_id: number | null;
	amount: number | null;
	start_date: string | null;
	end_date: string | null;
	payment_date: string | null;
	label: string | null;
	year: number | null;
	created_at: string | null;
}

interface MigratedRepair {
	old_dolibarr_id: number;
	old_member_id: number | null;
	session_date: string | null;
	session_time: string | null;
	object_description: string | null;
	category: string | null;
	breakage_description: string | null;
	result: string | null;
	resolution_notes: string | null;
	weight_kg: number | null;
	co2_saved_kg: number | null;
	repairer_ref: string | null;
	label: string | null;
	notes: string | null;
	location: string | null;
	created_at: string | null;
}

function loadJson<T>(name: string): T[] {
	const path = join(MIGRATION_OUTPUT, `${name}.json`);
	try {
		return JSON.parse(readFileSync(path, 'utf-8'));
	} catch {
		console.warn(`  Fichier ${path} introuvable, ignoré.`);
		return [];
	}
}

async function main() {
	console.log('Import des données migrées Dolibarr...\n');

	// -------------------------------------------------------------------------
	// 1. Membres
	// -------------------------------------------------------------------------
	console.log('1. Membres...');
	const migratedMembers = loadJson<MigratedMember>('members');
	const memberIdMap = new Map<number, number>(); // old_id -> new_id

	for (const m of migratedMembers) {
		if (!m.firstname || !m.lastname) {
			console.warn(`  Membre ${m.old_dolibarr_id} sans nom, ignoré.`);
			continue;
		}

		try {
			const [inserted] = await db
				.insert(schema.members)
				.values({
					oldDolibarrId: m.old_dolibarr_id,
					civility: m.civility,
					firstname: m.firstname,
					lastname: m.lastname,
					email: m.email,
					phoneMobile: m.phone_mobile,
					phonePerso: m.phone_perso,
					address: m.address,
					zip: m.zip,
					town: m.town,
					countryCode: m.country_code || 'FR',
					status: m.status,
					memberType: m.member_type || 'standard',
					provenance: m.provenance,
					secteurGeo: m.secteur_geo,
					consentSms: m.consent_sms,
					consentEmail: m.consent_email,
					membershipEndsAt: m.membership_ends_at,
					createdAt: m.created_at ? new Date(m.created_at) : undefined,
					validatedAt: m.validated_at ? new Date(m.validated_at) : undefined,
					updatedAt: m.updated_at ? new Date(m.updated_at) : undefined
				})
				.onConflictDoNothing()
				.returning({ id: schema.members.id });

			if (inserted) {
				memberIdMap.set(m.old_dolibarr_id, inserted.id);
			}
		} catch (err) {
			console.error(`  Erreur membre ${m.old_dolibarr_id}:`, err);
		}
	}
	console.log(`  ${memberIdMap.size}/${migratedMembers.length} membres importés.`);

	// -------------------------------------------------------------------------
	// 2. Cotisations
	// -------------------------------------------------------------------------
	console.log('\n2. Cotisations...');
	const migratedMemberships = loadJson<MigratedMembership>('memberships');
	let membershipsImported = 0;

	for (const c of migratedMemberships) {
		const memberId = c.old_member_id ? memberIdMap.get(c.old_member_id) : null;
		if (!memberId) {
			console.warn(`  Cotisation ${c.old_dolibarr_id}: membre ${c.old_member_id} introuvable, ignorée.`);
			continue;
		}
		if (!c.start_date || !c.end_date || c.amount === null) {
			console.warn(`  Cotisation ${c.old_dolibarr_id}: données incomplètes, ignorée.`);
			continue;
		}

		try {
			await db
				.insert(schema.memberships)
				.values({
					oldDolibarrId: c.old_dolibarr_id,
					memberId,
					amount: c.amount.toString(),
					startDate: c.start_date,
					endDate: c.end_date,
					paymentDate: c.payment_date,
					label: c.label,
					year: c.year,
					createdAt: c.created_at ? new Date(c.created_at) : undefined
				})
				.onConflictDoNothing();
			membershipsImported++;
		} catch (err) {
			console.error(`  Erreur cotisation ${c.old_dolibarr_id}:`, err);
		}
	}
	console.log(`  ${membershipsImported}/${migratedMemberships.length} cotisations importées.`);

	// -------------------------------------------------------------------------
	// 3. Séances (reconstituées depuis les dates de réparations)
	// -------------------------------------------------------------------------
	console.log('\n3. Séances...');
	const migratedRepairs = loadJson<MigratedRepair>('repairs');

	// Grouper les réparations par date pour reconstituer les séances
	const sessionDates = new Map<string, MigratedRepair[]>();
	for (const r of migratedRepairs) {
		if (!r.session_date) continue;
		const existing = sessionDates.get(r.session_date) || [];
		existing.push(r);
		sessionDates.set(r.session_date, existing);
	}

	const sessionIdMap = new Map<string, number>(); // date -> session_id
	const defaultLocation = await getSetting('default_session_location', '');

	for (const [date, repairs] of sessionDates) {
		try {
			const [session] = await db
				.insert(schema.sessions)
				.values({
					date,
					location: repairs[0]?.location || defaultLocation || null
				})
				.onConflictDoNothing()
				.returning({ id: schema.sessions.id });

			if (session) {
				sessionIdMap.set(date, session.id);
			}
		} catch (err) {
			console.error(`  Erreur session ${date}:`, err);
		}
	}
	console.log(`  ${sessionIdMap.size} séances reconstituées.`);

	// -------------------------------------------------------------------------
	// 4. Réparations
	// -------------------------------------------------------------------------
	console.log('\n4. Réparations...');
	let repairsImported = 0;

	for (const r of migratedRepairs) {
		if (!r.object_description) continue;

		const memberId = r.old_member_id ? memberIdMap.get(r.old_member_id) : null;
		const sessionId = r.session_date ? sessionIdMap.get(r.session_date) : null;

		// Mapper le résultat
		let result: 'repaired' | 'unrepairable' | 'in_progress' | 'abandoned' | 'pending_parts' | null = null;
		if (r.result) {
			const resultMap: Record<string, typeof result> = {
				repaired: 'repaired',
				unrepairable: 'unrepairable',
				in_progress: 'in_progress',
				abandoned: 'abandoned',
				pending_parts: 'pending_parts'
			};
			result = resultMap[r.result] || null;
		}

		try {
			await db
				.insert(schema.repairs)
				.values({
					oldDolibarrId: r.old_dolibarr_id,
					memberId: memberId || null,
					sessionId: sessionId || null,
					objectDescription: r.object_description,
					category: r.category,
					breakageDescription: r.breakage_description,
					result,
					resolutionNotes: r.resolution_notes,
					weightKg: r.weight_kg?.toString() || null,
					co2SavedKg: r.co2_saved_kg?.toString() || null,
					repairerName: r.repairer_ref,
					notes: r.notes,
					createdAt: r.created_at ? new Date(r.created_at) : undefined
				})
				.onConflictDoNothing();
			repairsImported++;
		} catch (err) {
			console.error(`  Erreur réparation ${r.old_dolibarr_id}:`, err);
		}
	}
	console.log(`  ${repairsImported}/${migratedRepairs.length} réparations importées.`);

	// -------------------------------------------------------------------------
	// Résumé
	// -------------------------------------------------------------------------
	console.log('\n=== Import terminé ===');
	console.log(`  Membres:     ${memberIdMap.size}`);
	console.log(`  Cotisations: ${membershipsImported}`);
	console.log(`  Séances:     ${sessionIdMap.size}`);
	console.log(`  Réparations: ${repairsImported}`);

	await db.$client.end();
	process.exit(0);
}

main().catch((err) => {
	console.error('Erreur fatale:', err);
	process.exit(1);
});
