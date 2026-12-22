<script lang="ts">
	import { enhance } from '$app/forms';
	import { PAYMENT_METHODS } from '$lib/constants';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
	let loading = $state(false);

	// Valeurs réaffichées après une erreur de validation, sinon celles de la cotisation.
	const fv = (key: string, fallback: string | null | undefined): string => {
		if (form && 'values' in form && form.values && typeof form.values === 'object') {
			const v = (form.values as Record<string, unknown>)[key];
			if (typeof v === 'string') return v;
		}
		return fallback ?? '';
	};
</script>

<svelte:head>
	<title>Modifier la cotisation — Repair Café</title>
</svelte:head>

<div class="max-w-2xl mx-auto space-y-6">
	<div class="flex items-center gap-4">
		<a href="/admin/members/{data.member.id}" class="btn-ghost px-2" aria-label="Retour">
			<svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
				<path stroke-linecap="round" stroke-linejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
			</svg>
		</a>
		<div>
			<h1 class="text-2xl font-black text-primary">Modifier la cotisation</h1>
			<p class="text-sm text-primary/60">
				<a href="/admin/members/{data.member.id}" class="hover:underline">
					{data.member.lastname} {data.member.firstname}
				</a>
			</p>
		</div>
	</div>

	{#if form?.error}
		<div class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700" role="alert">
			{form.error}
		</div>
	{/if}

	<form
		method="POST"
		action="?/update"
		use:enhance={() => {
			loading = true;
			return async ({ update }) => {
				await update({ reset: false });
				loading = false;
			};
		}}
		class="card p-6 space-y-5"
	>
		<div class="grid grid-cols-2 gap-4">
			<div>
				<label for="amount" class="label">Montant (€) <span class="text-red-500">*</span></label>
				<input type="number" id="amount" name="amount" min="0" step="0.01" required class="input"
					value={fv('amount', data.membership.amount)} />
			</div>
			<div>
				<label for="paymentMethod" class="label">Mode de paiement</label>
				<select id="paymentMethod" name="paymentMethod" class="input" value={fv('paymentMethod', data.membership.paymentMethod)}>
					<option value="">—</option>
					{#each PAYMENT_METHODS as method}
						<option value={method.value}>{method.label}</option>
					{/each}
				</select>
			</div>
		</div>

		<div class="grid grid-cols-2 gap-4">
			<div>
				<label for="startDate" class="label">Date de début <span class="text-red-500">*</span></label>
				<input type="date" id="startDate" name="startDate" required class="input"
					value={fv('startDate', data.membership.startDate)} />
			</div>
			<div>
				<label for="endDate" class="label">Date de fin <span class="text-red-500">*</span></label>
				<input type="date" id="endDate" name="endDate" required class="input"
					value={fv('endDate', data.membership.endDate)} />
			</div>
		</div>

		<div class="grid grid-cols-2 gap-4">
			<div>
				<label for="paymentDate" class="label">Date de paiement</label>
				<input type="date" id="paymentDate" name="paymentDate" class="input"
					value={fv('paymentDate', data.membership.paymentDate)} />
			</div>
			<div>
				<label for="label" class="label">Libellé</label>
				<input type="text" id="label" name="label" class="input" value={fv('label', data.membership.label)} />
			</div>
		</div>

		<div>
			<label for="notes" class="label">Notes</label>
			<textarea id="notes" name="notes" rows="2" class="input" value={fv('notes', data.membership.notes)}></textarea>
		</div>

		<p class="text-xs text-primary/50">
			La fin d'adhésion de la fiche membre est recalculée à partir des cotisations enregistrées.
		</p>

		<div class="flex items-center justify-end gap-3 pt-2">
			<a href="/admin/members/{data.member.id}" class="btn-outline">Annuler</a>
			<button type="submit" class="btn-primary" disabled={loading}>
				{loading ? 'Enregistrement...' : 'Enregistrer les modifications'}
			</button>
		</div>
	</form>

	<section class="card p-6 space-y-3">
		<h2 class="font-black text-primary">Supprimer la cotisation</h2>
		<p class="text-sm text-primary/60">
			À utiliser pour une saisie erronée ou un doublon. La fin d'adhésion du membre est recalculée.
		</p>
		<form
			method="POST"
			action="?/delete"
			use:enhance={({ cancel }) => {
				if (!confirm('Supprimer définitivement cette cotisation ?')) cancel();
			}}
		>
			<button type="submit" class="btn-outline text-sm text-red-700">Supprimer la cotisation</button>
		</form>
	</section>
</div>
