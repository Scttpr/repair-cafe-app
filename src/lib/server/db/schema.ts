import {
	pgTable,
	serial,
	text,
	integer,
	boolean,
	timestamp,
	decimal,
	date,
	pgEnum,
	uniqueIndex,
	index
} from 'drizzle-orm/pg-core';

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const memberStatusEnum = pgEnum('member_status', ['active', 'draft', 'resigned']);
export const civilityEnum = pgEnum('civility', ['mr', 'mme', 'mlle']);
export const memberRoleEnum = pgEnum('member_role', ['member', 'volunteer', 'board', 'admin']);
export const repairResultEnum = pgEnum('repair_result', [
	'repaired',
	'unrepairable',
	'in_progress',
	'abandoned',
	'pending_parts'
]);
export const sessionTypeEnum = pgEnum('session_type', ['repair', 'training', 'meeting', 'other']);
export const userRoleEnum = pgEnum('user_role', ['admin', 'treasurer', 'volunteer', 'viewer']);
export const tableRoleEnum = pgEnum('table_role', ['responsable', 'secondaire', 'formation']);

// ---------------------------------------------------------------------------
// Members (adhérents)
// ---------------------------------------------------------------------------

export const members = pgTable(
	'members',
	{
		id: serial('id').primaryKey(),
		oldDolibarrId: integer('old_dolibarr_id').unique(),

		// Identité
		civility: civilityEnum('civility'),
		firstname: text('firstname').notNull(),
		lastname: text('lastname').notNull(),

		// Contact
		email: text('email'),
		phoneMobile: text('phone_mobile'),
		phonePerso: text('phone_perso'),

		// Adresse
		address: text('address'),
		zip: text('zip'),
		town: text('town'),
		countryCode: text('country_code').default('FR').notNull(),

		// Adhésion
		status: memberStatusEnum('status').default('draft').notNull(),
		memberType: text('member_type').default('standard').notNull(),
		role: memberRoleEnum('role').default('member').notNull(),
		membershipEndsAt: date('membership_ends_at'),

		// Préférences
		provenance: text('provenance'),
		secteurGeo: text('secteur_geo'),
		consentSms: boolean('consent_sms').default(false).notNull(),
		consentEmail: boolean('consent_email').default(false).notNull(),

		// Notes libres (allergies, compétences, disponibilités...)
		notes: text('notes'),

		// Timestamps
		createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
		validatedAt: timestamp('validated_at', { withTimezone: true })
	},
	(table) => [
		uniqueIndex('members_email_idx').on(table.email),
		index('members_lastname_idx').on(table.lastname),
		index('members_status_idx').on(table.status)
	]
);

// ---------------------------------------------------------------------------
// Memberships (cotisations)
// ---------------------------------------------------------------------------

export const memberships = pgTable(
	'memberships',
	{
		id: serial('id').primaryKey(),
		oldDolibarrId: integer('old_dolibarr_id').unique(),

		memberId: integer('member_id')
			.notNull()
			.references(() => members.id, { onDelete: 'cascade' }),

		amount: decimal('amount', { precision: 10, scale: 2 }).notNull(),
		startDate: date('start_date').notNull(),
		endDate: date('end_date').notNull(),
		paymentDate: date('payment_date'),

		label: text('label'),
		year: integer('year'),
		paymentMethod: text('payment_method'), // cash, check, transfer, helloasso...

		notes: text('notes'),

		createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
	},
	(table) => [
		index('memberships_member_idx').on(table.memberId),
		index('memberships_year_idx').on(table.year)
	]
);

// ---------------------------------------------------------------------------
// Sessions (séances / permanences)
// ---------------------------------------------------------------------------

export const sessions = pgTable(
	'sessions',
	{
		id: serial('id').primaryKey(),

		// repair = permanence Repair Café, training = formation/atelier,
		// meeting = réunion, other = autre événement
		type: sessionTypeEnum('type').default('repair').notNull(),

		date: date('date').notNull(),
		startTime: text('start_time'), // HH:MM
		endTime: text('end_time'), // HH:MM

		location: text('location'),
		label: text('label'),
		notes: text('notes'),

		// Formations : formateur et jauge de participants
		trainerName: text('trainer_name'),
		maxParticipants: integer('max_participants'),

		createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
	},
	(table) => [index('sessions_date_idx').on(table.date), index('sessions_type_idx').on(table.type)]
);

// ---------------------------------------------------------------------------
// Session Tables (tables d'atelier pendant une séance)
// ---------------------------------------------------------------------------

export const sessionTables = pgTable(
	'session_tables',
	{
		id: serial('id').primaryKey(),

		sessionId: integer('session_id')
			.notNull()
			.references(() => sessions.id, { onDelete: 'cascade' }),

		name: text('name').notNull(), // ex: "Table 1", "Table vélo", "Accueil"
		notes: text('notes'),

		createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
	},
	(table) => [index('session_tables_session_idx').on(table.sessionId)]
);

// ---------------------------------------------------------------------------
// Repairs (réparations)
// ---------------------------------------------------------------------------

export const repairs = pgTable(
	'repairs',
	{
		id: serial('id').primaryKey(),
		oldDolibarrId: integer('old_dolibarr_id').unique(),

		memberId: integer('member_id').references(() => members.id, { onDelete: 'set null' }),
		sessionId: integer('session_id').references(() => sessions.id, { onDelete: 'set null' }),
		tableId: integer('table_id').references(() => sessionTables.id, { onDelete: 'set null' }),

		// Objet
		objectDescription: text('object_description').notNull(),
		category: text('category'), // electromenager, informatique, textile, velo, mobilier, jouets, autre
		breakageDescription: text('breakage_description'),

		// Résultat
		result: repairResultEnum('result'),
		resolutionNotes: text('resolution_notes'),

		// Impact environnemental
		weightKg: decimal('weight_kg', { precision: 10, scale: 2 }),
		co2SavedKg: decimal('co2_saved_kg', { precision: 10, scale: 2 }),

		// Réparateur (peut être un membre ou un texte libre)
		repairerMemberId: integer('repairer_member_id').references(() => members.id, {
			onDelete: 'set null'
		}),
		repairerName: text('repairer_name'),

		// Notes
		notes: text('notes'),

		createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull()
	},
	(table) => [
		index('repairs_member_idx').on(table.memberId),
		index('repairs_session_idx').on(table.sessionId),
		index('repairs_table_idx').on(table.tableId),
		index('repairs_result_idx').on(table.result)
	]
);

// ---------------------------------------------------------------------------
// Attendances (participations aux séances)
// ---------------------------------------------------------------------------

export const attendances = pgTable(
	'attendances',
	{
		id: serial('id').primaryKey(),

		memberId: integer('member_id')
			.notNull()
			.references(() => members.id, { onDelete: 'cascade' }),
		sessionId: integer('session_id')
			.notNull()
			.references(() => sessions.id, { onDelete: 'cascade' }),
		tableId: integer('table_id').references(() => sessionTables.id, { onDelete: 'set null' }),

		// Rôle pendant la séance
		role: text('role'), // reparateur, accueil, cafe, visiteur
		// Rôle à la table (si assigné à une table)
		tableRole: tableRoleEnum('table_role'), // responsable, secondaire, formation
		notes: text('notes'),

		createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
	},
	(table) => [
		uniqueIndex('attendances_member_session_idx').on(table.memberId, table.sessionId),
		index('attendances_session_idx').on(table.sessionId),
		index('attendances_table_idx').on(table.tableId)
	]
);

// ---------------------------------------------------------------------------
// Donations (dons) + CERFA
// ---------------------------------------------------------------------------

export const donations = pgTable(
	'donations',
	{
		id: serial('id').primaryKey(),

		// Donateur (peut être un membre ou un externe)
		memberId: integer('member_id').references(() => members.id, { onDelete: 'set null' }),

		// Infos donateur (remplies si non membre, ou snapshot pour le reçu)
		donorFirstname: text('donor_firstname').notNull(),
		donorLastname: text('donor_lastname').notNull(),
		donorEmail: text('donor_email'),
		donorAddress: text('donor_address'),
		donorZip: text('donor_zip'),
		donorTown: text('donor_town'),

		// Don
		amount: decimal('amount', { precision: 10, scale: 2 }).notNull(),
		donationDate: date('donation_date').notNull(),
		paymentMethod: text('payment_method'), // cash, check, transfer, helloasso

		// CERFA / Reçu fiscal
		cerfaNumber: integer('cerfa_number').unique(), // numéro séquentiel du registre
		cerfaGeneratedAt: timestamp('cerfa_generated_at', { withTimezone: true }),
		cerfaPdfPath: text('cerfa_pdf_path'), // chemin du PDF généré

		notes: text('notes'),

		createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
	},
	(table) => [
		index('donations_member_idx').on(table.memberId),
		index('donations_date_idx').on(table.donationDate),
		index('donations_cerfa_idx').on(table.cerfaNumber)
	]
);

// ---------------------------------------------------------------------------
// Users (utilisateurs de l'application — bureau, admins)
// ---------------------------------------------------------------------------

export const users = pgTable(
	'users',
	{
		id: serial('id').primaryKey(),

		email: text('email').notNull().unique(),
		name: text('name').notNull(),
		role: userRoleEnum('role').default('viewer').notNull(),

		// Lien optionnel vers une fiche membre
		memberId: integer('member_id').references(() => members.id, { onDelete: 'set null' }),

		active: boolean('active').default(true).notNull(),

		createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull()
	},
	(table) => [uniqueIndex('users_email_idx').on(table.email)]
);

// ---------------------------------------------------------------------------
// Auth — Sessions
// ---------------------------------------------------------------------------

export const authSessions = pgTable('auth_sessions', {
	id: text('id').primaryKey(),
	userId: integer('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	expiresAt: timestamp('expires_at', { withTimezone: true }).notNull()
});

// ---------------------------------------------------------------------------
// Auth — Magic links (tokens de connexion par email)
// ---------------------------------------------------------------------------

export const magicLinks = pgTable(
	'magic_links',
	{
		id: serial('id').primaryKey(),

		email: text('email').notNull(),
		tokenHash: text('token_hash').notNull().unique(),

		userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),

		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
		usedAt: timestamp('used_at', { withTimezone: true }),

		createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
	},
	(table) => [index('magic_links_token_idx').on(table.tokenHash)]
);

// ---------------------------------------------------------------------------
// Settings (paramètres de l'association)
// ---------------------------------------------------------------------------

export const settings = pgTable('settings', {
	key: text('key').primaryKey(),
	value: text('value'),
	updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull()
});

// ---------------------------------------------------------------------------
// CERFA sequence (compteur pour les reçus fiscaux)
// ---------------------------------------------------------------------------

export const cerfaSequence = pgTable('cerfa_sequence', {
	id: serial('id').primaryKey(),
	year: integer('year').notNull().unique(),
	lastNumber: integer('last_number').default(0).notNull()
});

// ---------------------------------------------------------------------------
// Types exportés pour usage dans l'app
// ---------------------------------------------------------------------------

export type Member = typeof members.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type Repair = typeof repairs.$inferSelect;
export type User = typeof users.$inferSelect;
