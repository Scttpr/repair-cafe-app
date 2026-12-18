<script lang="ts">
	import { enhance } from '$app/forms';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
	let loading = $state(false);

	const fv = (key: string): string => {
		if (form && 'values' in form && form.values && typeof form.values === 'object') {
			const v = (form.values as Record<string, unknown>)[key];
			return typeof v === 'string' ? v : '';
		}
		return '';
	};
</script>

<svelte:head>
	<title>Nouvelle formation — Repair Café</title>
</svelte:head>

<div class="max-w-2xl mx-auto space-y-6">
	<div class="flex items-center gap-4">
		<a href="/admin/trainings" class="btn-ghost px-2" aria-label="Retour">
			<svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
				<path stroke-linecap="round" stroke-linejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
			</svg>
		</a>
		<div>
			<h1 class="text-2xl font-black text-primary">Nouvelle formation</h1>
			<p class="text-sm text-primary/60 mt-0.5">Atelier thématique : soudure, vélo, couture, informatique...</p>
		</div>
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
			<label for="label" class="label">Intitulé <span class="text-red-500">*</span></label>
			<input
				type="text"
				id="label"
				name="label"
				required
				class="input"
				placeholder="Ex: Initiation à la soudure, Réparer son vélo, Couture débutant..."
				value={fv('label')}
			/>
		</div>

		<div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
			<div>
				<label for="date" class="label">Date <span class="text-red-500">*</span></label>
				<input type="date" id="date" name="date" value={fv('date') || data.suggestedDate} required class="input" />
			</div>
			<div>
				<label for="startTime" class="label">Début</label>
				<input type="time" id="startTime" name="startTime" value={fv('startTime') || '14:00'} class="input" />
			</div>
			<div>
				<label for="endTime" class="label">Fin</label>
				<input type="time" id="endTime" name="endTime" value={fv('endTime') || '17:00'} class="input" />
			</div>
		</div>

		<div>
			<label for="location" class="label">Lieu</label>
			<input type="text" id="location" name="location" value={fv('location') || data.defaultLocation} class="input" />
		</div>

		<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
			<div>
				<label for="trainerName" class="label">Formateur</label>
				<input
					type="text"
					id="trainerName"
					name="trainerName"
					class="input"
					list="trainers-list"
					placeholder="Nom du bénévole formateur"
					value={fv('trainerName')}
				/>
				<datalist id="trainers-list">
					{#each data.trainers as t}
						<option value="{t.firstname} {t.lastname}"></option>
					{/each}
				</datalist>
			</div>
			<div>
				<label for="maxParticipants" class="label">Places max <span class="text-xs text-primary/40 font-normal">(optionnel)</span></label>
				<input
					type="number"
					id="maxParticipants"
					name="maxParticipants"
					min="1"
					max="500"
					class="input"
					placeholder="Illimité si vide"
					value={fv('maxParticipants')}
				/>
			</div>
		</div>

		<div>
			<label for="notes" class="label">Description / programme</label>
			<textarea
				id="notes"
				name="notes"
				rows="4"
				class="input"
				placeholder="Objectifs, prérequis, matériel à apporter, déroulé..."
			>{fv('notes')}</textarea>
		</div>

		<div class="flex items-center justify-end gap-3 pt-2">
			<a href="/admin/trainings" class="btn-outline">Annuler</a>
			<button type="submit" class="btn-primary" disabled={loading}>
				{loading ? 'Création...' : 'Créer la formation'}
			</button>
		</div>
	</form>
</div>
