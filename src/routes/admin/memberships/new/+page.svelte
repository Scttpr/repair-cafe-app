<script lang="ts">
	import { enhance } from '$app/forms';
	import { PAYMENT_METHODS, MEMBER_STATUS_LABELS } from '$lib/constants';
	import { addMonths } from '$lib/dates';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
	let loading = $state(false);

	// Helper pour lire les valeurs du formulaire en cas d'erreur de validation
	const fv = (key: string): string => {
		if (form && 'values' in form && form.values && typeof form.values === 'object') {
			const v = (form.values as Record<string, unknown>)[key];
			return typeof v === 'string' ? v : '';
		}
		return '';
	};

	// État du formulaire initialisé depuis les défauts serveur / valeurs en erreur :
	// capture intentionnelle (champs éditables par l'utilisateur).
	// svelte-ignore state_referenced_locally
	let memberId = $state(String(data.preselectedMember ?? fv('memberId') ?? ''));
	// svelte-ignore state_referenced_locally
	let amount = $state(fv('amount') || data.defaultAmount);
	// svelte-ignore state_referenced_locally
	let startDate = $state(fv('startDate') || data.defaultStartDate);
	// svelte-ignore state_referenced_locally
	let endDate = $state(fv('endDate') || data.defaultEndDate);

	// Auto-calcul avec la durée configurée par l'association.
	function updateEndDate() {
		if (startDate) endDate = addMonths(startDate, data.defaultDurationMonths);
	}
</script>

<svelte:head>
	<title>Nouvelle cotisation — Repair Café</title>
</svelte:head>

<div class="max-w-2xl mx-auto space-y-6">
	<div class="flex items-center gap-4">
		<a href="/admin/memberships" class="btn-ghost px-2" aria-label="Retour">
			<svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
				<path stroke-linecap="round" stroke-linejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
			</svg>
		</a>
		<h1 class="text-2xl font-black text-primary">Nouvelle cotisation</h1>
	</div>

	{#if form?.error}
		<div class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700" role="alert">
			{form.error}
		</div>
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
			<label for="memberId" class="label">Membre <span class="text-red-500">*</span></label>
			<select id="memberId" name="memberId" bind:value={memberId} required class="input">
				<option value="">— Sélectionner un membre —</option>
				{#each data.members as m (m.id)}
					<option value={String(m.id)}>
						{m.lastname} {m.firstname}{m.status !== 'active' ? ` (${MEMBER_STATUS_LABELS[m.status] ?? m.status})` : ''}
					</option>
				{/each}
			</select>
			<p class="text-xs text-primary/40 mt-1">
				<a href="/admin/members/new" class="text-primary hover:underline">+ Créer un nouveau membre</a>
			</p>
		</div>

		<div class="grid grid-cols-2 gap-4">
			<div>
				<label for="amount" class="label">Montant (€) <span class="text-red-500">*</span></label>
				<input
					type="number"
					id="amount"
					name="amount"
					bind:value={amount}
					min="0"
					step="0.01"
					required
					class="input"
				/>
				<div class="flex gap-1.5 mt-2">
					{#each [1, 2, 5, 10, 20] as preset}
						<button
							type="button"
							class="badge bg-lavender text-primary/70 hover:bg-primary-50 hover:text-primary cursor-pointer"
							onclick={() => (amount = String(preset))}
						>{preset} €</button>
					{/each}
				</div>
			</div>
			<div>
				<label for="paymentMethod" class="label">Mode de paiement</label>
				<select id="paymentMethod" name="paymentMethod" class="input">
					{#each PAYMENT_METHODS as method}
						<option value={method.value}>{method.label}</option>
					{/each}
				</select>
			</div>
		</div>

		<div class="grid grid-cols-2 gap-4">
			<div>
				<label for="startDate" class="label">Date de début <span class="text-red-500">*</span></label>
				<input
					type="date"
					id="startDate"
					name="startDate"
					bind:value={startDate}
					onchange={updateEndDate}
					required
					class="input"
				/>
			</div>
			<div>
				<label for="endDate" class="label">Date de fin <span class="text-red-500">*</span></label>
				<input type="date" id="endDate" name="endDate" bind:value={endDate} required class="input" />
			</div>
		</div>

		<div class="grid grid-cols-2 gap-4">
			<div>
				<label for="paymentDate" class="label">Date de paiement</label>
				<input type="date" id="paymentDate" name="paymentDate" class="input" value={data.defaultStartDate} />
			</div>
			<div>
				<label for="label" class="label">Libellé</label>
				<input
					type="text"
					id="label"
					name="label"
					class="input"
					placeholder="Adhésion / cotisation {data.currentYear}"
					value="Adhésion / cotisation {data.currentYear}"
				/>
			</div>
		</div>

		<div>
			<label for="notes" class="label">Notes</label>
			<textarea id="notes" name="notes" rows="2" class="input" placeholder="Remarques éventuelles..."></textarea>
		</div>

		<div class="flex items-center justify-end gap-3 pt-2">
			<a href="/admin/memberships" class="btn-outline">Annuler</a>
			<button type="submit" class="btn-primary" disabled={loading}>
				{loading ? 'Enregistrement...' : 'Enregistrer la cotisation'}
			</button>
		</div>
	</form>
</div>
