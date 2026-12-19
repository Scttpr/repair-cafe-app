/**
 * Import transactionnel et idempotent des JSON Dolibarr.
 * Usage : npm run db:import
 * Les données personnelles du dossier migration-output ne doivent jamais être commitées.
 */

import { readFileSync } from 'fs';
import { join, dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { db } from '../src/lib/server/db/index';
import {
	importDolibarrData,
	type DolibarrImportData,
	type ImportCounter,
	type MigratedMember,
	type MigratedMembership,
	type MigratedRepair
} from '../src/lib/server/services/import-dolibarr';

const __dirname = dirname(fileURLToPath(import.meta.url));
const MIGRATION_OUTPUT = resolve(
	process.env.MIGRATION_OUTPUT_DIR ?? join(__dirname, '../migration-output')
);

function loadJson<T>(name: string): T[] {
	const path = join(MIGRATION_OUTPUT, `${name}.json`);
	try {
		const parsed: unknown = JSON.parse(readFileSync(path, 'utf-8'));
		if (!Array.isArray(parsed)) throw new Error(`${path} doit contenir un tableau JSON`);
		return parsed as T[];
	} catch (error) {
		if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
			console.warn(`  Fichier ${path} introuvable, ignoré.`);
			return [];
		}
		throw error;
	}
}

function logCounter(label: string, counter: ImportCounter): void {
	console.log(
		`  ${label}: ${counter.inserted} inséré(s), ${counter.existing} déjà présent(s), ${counter.skipped} ignoré(s).`
	);
}

async function main() {
	try {
		console.log('Import des données migrées Dolibarr...\n');
		const data: DolibarrImportData = {
			members: loadJson<MigratedMember>('members'),
			memberships: loadJson<MigratedMembership>('memberships'),
			repairs: loadJson<MigratedRepair>('repairs')
		};
		const result = await importDolibarrData(data);
		console.log('\n=== Import terminé ===');
		logCounter('Membres', result.members);
		logCounter('Cotisations', result.memberships);
		logCounter('Séances', result.sessions);
		logCounter('Réparations', result.repairs);
	} finally {
		await db.$client.end();
	}
}

const isMain =
	Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
	main().catch((error) => {
		console.error('Erreur fatale, import annulé :', error);
		process.exitCode = 1;
	});
}
