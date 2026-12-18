<script lang="ts">
	import { enhance } from '$app/forms';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
	let loading = $state(false);

	// Helper pour accéder aux valeurs du formulaire en cas d'erreur
	const fv = (key: string): string => {
		if (form && 'values' in form && form.values && typeof form.values === 'object') {
			const v = (form.values as Record<string, unknown>)[key];
			return typeof v === 'string' ? v : '';
		}
		return '';
	};
</script>

<svelte:head>
	<title>Nouvelle séance — Repair Café</title>
</svelte:head>

<div class="max-w-2xl mx-auto space-y-6">
	<div class="flex items-center gap-4">
		<a href="/admin/sessions" class="btn-ghost px-2" aria-label="Retour">
			<svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
				<path stroke-linecap="round" stroke-linejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
			</svg>
		</a>
		<h1 class="text-2xl font-black text-primary">Nouvelle séance</h1>
	</div>

	{#if form?.error}
		<div class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700" role="alert">{form.error}</div>
	{/if}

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
			<label for="date" class="label">Date <span class="text-red-500">*</span></label>
			<input type="date" id="date" name="date" value={fv('date') || data.suggestedDate} required class="input" />
		</div>

		<div class="grid grid-cols-2 gap-4">
			<div>
				<label for="startTime" class="label">Heure de début</label>
				<input type="time" id="startTime" name="startTime" value={fv('startTime') || data.defaultStart} class="input" />
			</div>
			<div>
				<label for="endTime" class="label">Heure de fin</label>
				<input type="time" id="endTime" name="endTime" value={fv('endTime') || data.defaultEnd} class="input" />
			</div>
		</div>

		<div>
			<label for="location" class="label">Lieu</label>
			<input type="text" id="location" name="location" value={fv('location') || data.defaultLocation} class="input" />
		</div>

		<div>
			<label for="label" class="label">Intitulé (optionnel)</label>
			<input type="text" id="label" name="label" class="input" placeholder="Ex: Repair Café mensuel, Atelier vélo..." value={fv('label')} />
		</div>

		<div>
			<label for="notes" class="label">Notes</label>
			<textarea id="notes" name="notes" rows="3" class="input" placeholder="Informations pratiques, bénévoles attendus...">{fv('notes')}</textarea>
		</div>

		<div class="flex items-center justify-end gap-3 pt-2">
			<a href="/admin/sessions" class="btn-outline">Annuler</a>
			<button type="submit" class="btn-primary" disabled={loading}>
				{loading ? 'Création...' : 'Créer la séance'}
			</button>
		</div>
	</form>
</div>
