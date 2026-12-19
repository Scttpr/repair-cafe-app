<script lang="ts">
	import { enhance } from '$app/forms';
	import { formatDate } from '$lib/format';
	import { REPAIR_CATEGORIES } from '$lib/constants';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
	const values = $derived(
		((form ?? {}) as { values?: Record<string, string | null> }).values ?? {}
	);
	const field = (key: string) => values[key] ?? '';
	// svelte-ignore state_referenced_locally
	let selectedSessionId = $state(field('sessionId') || data.sessions[0]?.id.toString() || '');
	let loading = $state(false);
	const availableTables = $derived(
		data.tables.filter((table) => table.sessionId === Number(selectedSessionId))
	);
	const categories = REPAIR_CATEGORIES;
	const results = [
		{ value: 'in_progress', label: 'En cours' },
		{ value: 'repaired', label: 'Réparé' },
		{ value: 'unrepairable', label: 'Irréparable' },
		{ value: 'pending_parts', label: 'Pièces commandées' },
		{ value: 'abandoned', label: 'Abandonné' }
	];
</script>

<svelte:head><title>Nouvelle réparation — Repair Café</title></svelte:head>

<div class="max-w-3xl mx-auto space-y-6">
	<div>
		<a href="/admin/repairs" class="text-sm text-primary/60 hover:text-primary">← Réparations</a>
		<h1 class="text-2xl font-black text-primary mt-1">Nouvelle réparation</h1>
	</div>

	{#if form?.error}<div class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700" role="alert">{form.error}</div>{/if}

	<form
		method="POST"
		use:enhance={() => {
			loading = true;
			return async ({ update }) => {
				await update();
				loading = false;
			};
		}}
		class="card p-6 space-y-5"
	>
		<div>
			<label for="objectDescription" class="label">Objet *</label>
			<input id="objectDescription" name="objectDescription" required maxlength="200" class="input" value={field('objectDescription')} />
		</div>
		<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
			<div>
				<label for="category" class="label">Catégorie</label>
				<select id="category" name="category" class="input" value={field('category')}>
					<option value="">—</option>
					{#each categories as category}<option value={category.value}>{category.label}</option>{/each}
				</select>
			</div>
			<div>
				<label for="memberId" class="label">Visiteur / membre</label>
				<select id="memberId" name="memberId" class="input" value={field('memberId')}>
					<option value="">— Non identifié —</option>
					{#each data.members as member}<option value={member.id}>{member.lastname} {member.firstname}</option>{/each}
				</select>
			</div>
			<div>
				<label for="sessionId" class="label">Séance</label>
				<select id="sessionId" name="sessionId" class="input" bind:value={selectedSessionId}>
					<option value="">— Hors séance —</option>
					{#each data.sessions as session}<option value={session.id}>{formatDate(session.date)} — {session.location || 'Lieu à définir'}</option>{/each}
				</select>
			</div>
			<div>
				<label for="tableId" class="label">Table</label>
				<select id="tableId" name="tableId" class="input" value={field('tableId')} disabled={!selectedSessionId}>
					<option value="">— Sans table —</option>
					{#each availableTables as table}<option value={table.id}>{table.name}</option>{/each}
				</select>
			</div>
		</div>

		<div>
			<label for="breakageDescription" class="label">Panne déclarée</label>
			<textarea id="breakageDescription" name="breakageDescription" rows="3" class="input">{field('breakageDescription')}</textarea>
		</div>
		<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
			<div>
				<label for="result" class="label">Résultat</label>
				<select id="result" name="result" class="input" value={field('result') || 'in_progress'}>
					<option value="">— Non défini —</option>
					{#each results as result}<option value={result.value}>{result.label}</option>{/each}
				</select>
			</div>
			<div>
				<label for="repairerName" class="label">Réparateur / table</label>
				<input id="repairerName" name="repairerName" class="input" value={field('repairerName')} />
			</div>
			<div>
				<label for="weightKg" class="label">Poids (kg)</label>
				<input type="number" id="weightKg" name="weightKg" min="0.01" step="0.01" class="input" value={field('weightKg')} />
			</div>
			<div>
				<label for="co2SavedKg" class="label">CO₂ évité (kg)</label>
				<input type="number" id="co2SavedKg" name="co2SavedKg" min="0" step="0.01" class="input" value={field('co2SavedKg')} />
				<p class="text-xs text-primary/50 mt-1">Si vide : poids × {data.co2Factor}.</p>
			</div>
		</div>
		<div>
			<label for="resolutionNotes" class="label">Résolution / réparations effectuées</label>
			<textarea id="resolutionNotes" name="resolutionNotes" rows="3" class="input">{field('resolutionNotes')}</textarea>
		</div>
		<div>
			<label for="notes" class="label">Notes</label>
			<textarea id="notes" name="notes" rows="2" class="input">{field('notes')}</textarea>
		</div>
		<button type="submit" class="btn-primary w-full" disabled={loading}>{loading ? 'Création...' : 'Créer la fiche réparation'}</button>
	</form>
</div>
