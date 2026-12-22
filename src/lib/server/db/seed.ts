/**
 * Seed initial : crée les paramètres par défaut et le compte initial,
 * lié à une fiche membre du bureau active (seuls les membres du bureau
 * actifs ont un compte, avec tous les droits).
 *
 * Les valeurs ci-dessous sont des valeurs de départ génériques : après
 * installation, configurez l'identité de votre association dans
 * Admin > Paramètres (nom, adresse, email, SIRET/RNA pour les reçus
 * fiscaux, lieu et horaires des séances par défaut...).
 *
 * Le seed est non destructif : il n'écrase jamais des paramètres
 * existants (onConflictDoNothing). Il est donc sans risque de le
 * relancer sur une base déjà configurée.
 *
 * Usage:
 *   npm run db:seed
 */

import { eq, sql } from 'drizzle-orm';
import { db } from './index';
import * as schema from './schema';

const DEFAULT_SETTINGS = [
	// Identité de l'association (pour les CERFA) — à configurer dans Admin > Paramètres
	{ key: 'assoc_name', value: 'Repair Café' },
	{ key: 'assoc_legal_name', value: '' },
	{ key: 'assoc_address', value: '' },
	{ key: 'assoc_zip', value: '' },
	{ key: 'assoc_town', value: '' },
	{ key: 'assoc_email', value: '' },
	{ key: 'assoc_siret', value: '' },
	{ key: 'assoc_rna', value: '' },
	{ key: 'assoc_object', value: '' }, // vide : le reçu utilise l'objet par défaut (DEFAULT_ASSOC_OBJECT)

	// CERFA
	{ key: 'cerfa_prefix', value: 'RC' },

	// Cotisation
	{ key: 'default_membership_amount', value: '10.00' },
	{ key: 'default_membership_duration_months', value: '12' },

	// Séances
	{ key: 'default_session_location', value: '' },
	{ key: 'default_session_start', value: '14:00' },
	{ key: 'default_session_end', value: '18:00' },

	// Impact environnemental : estimation si le CO₂ n'est pas saisi manuellement
	{ key: 'co2_factor_kg_per_kg', value: '1' }
];

async function main() {
	console.log('Seed de la base de données...\n');

	// Paramètres (sans écraser l'existant)
	console.log('Paramètres...');
	for (const setting of DEFAULT_SETTINGS) {
		await db.insert(schema.settings).values(setting).onConflictDoNothing();
	}
	console.log(`  ${DEFAULT_SETTINGS.length} paramètres vérifiés/créés.`);

	// Compte initial (si aucun utilisateur n'existe), lié à une fiche du bureau active
	const existingUsers = await db.select().from(schema.users).limit(1);
	if (existingUsers.length === 0) {
		console.log('\nCréation du compte admin initial...');
		const adminEmail = (process.env.ADMIN_EMAIL || 'admin@repaircafe.local').trim().toLowerCase();
		await db.transaction(async (tx) => {
			// Réutilise une fiche existante portant cet email, promue au bureau.
			const [existingMember] = await tx
				.select({ id: schema.members.id })
				.from(schema.members)
				.where(sql`lower(${schema.members.email}) = ${adminEmail}`)
				.limit(1);
			let memberId: number;
			if (existingMember) {
				memberId = existingMember.id;
				await tx
					.update(schema.members)
					.set({ role: 'board', status: 'active', deletedAt: null, updatedAt: new Date() })
					.where(eq(schema.members.id, memberId));
			} else {
				const [member] = await tx
					.insert(schema.members)
					.values({
						firstname: 'Administrateur',
						lastname: 'BUREAU',
						email: adminEmail,
						role: 'board',
						status: 'active',
						validatedAt: new Date(),
						notes: 'Fiche créée par le seed pour le compte initial'
					})
					.returning({ id: schema.members.id });
				memberId = member.id;
			}
			await tx.insert(schema.users).values({
				email: adminEmail,
				name: 'Administrateur',
				memberId,
				active: true
			});
		});
		console.log(`  Admin créé : ${adminEmail} (fiche membre du bureau liée)`);
		console.log(`  Connectez-vous avec ce email pour recevoir un magic link.`);
	} else {
		console.log('\nDes utilisateurs existent déjà, pas de création admin.');
	}

	console.log('\nSeed terminé.');
	await db.$client.end();
	process.exit(0);
}

main().catch((err) => {
	console.error('Erreur:', err);
	process.exit(1);
});
