<script lang="ts">
	import { enhance } from '$app/forms';
	import DonationForm from '$lib/components/DonationForm.svelte';
	import { formatCurrency, formatDate } from '$lib/format';
	import { paymentMethodLabel } from '$lib/constants';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const donation = $derived(data.donation);
	const receiptIssued = $derived(donation.cerfaNumber !== null);
	const cancelled = $derived(donation.cancelledAt !== null);
	const initial = $derived(form && 'values' in form && form.values ? form.values : donation);
	let loading = $state(false);
</script>

<svelte:head>
	<title>Don — {donation.donorFirstname} {donation.donorLastname} — Repair Café</title>
</svelte:head>

<div class="max-w-2xl mx-auto space-y-6">
	<div class="flex items-center gap-4">
		<a href="/admin/donations" class="btn-ghost px-2" aria-label="Retour">
			<svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
				<path stroke-linecap="round" stroke-linejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
			</svg>
		</a>
		<h1 class="text-2xl font-black text-primary">Don du {formatDate(donation.donationDate)}</h1>
		{#if cancelled}<span class="badge bg-red-100 text-red-700">Reçu annulé</span>{/if}
	</div>

	{#if form && 'error' in form && form.error}
		<div class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700" role="alert">{form.error}</div>
	{/if}
	{#if form && 'updated' in form && form.updated}
		<div class="rounded-lg bg-green-50 border border-green-200 px-4 py-3 text-sm text-green-700" role="status">Don modifié.</div>
	{/if}
	{#if form && 'cancelled' in form && form.cancelled}
		<div class="rounded-lg bg-green-50 border border-green-200 px-4 py-3 text-sm text-green-700" role="status">Reçu annulé.</div>
	{/if}

	{#if !receiptIssued}
		<DonationForm
			members={data.members}
			{initial}
			action="?/update"
			submitLabel="Enregistrer les modifications"
		/>

		<section class="card p-6 space-y-3">
			<h2 class="font-black text-primary">Reçu fiscal</h2>
			<p class="text-sm text-primary/60">
				Aucun reçu n'est émis : le don reste modifiable et supprimable. Une fois le reçu généré,
				il ne pourra plus qu'être annulé.
			</p>
			<div class="flex flex-wrap gap-2">
				<a href="/admin/donations/{donation.id}/cerfa" class="btn-outline text-sm">Générer le reçu fiscal</a>
				<form
					method="POST"
					action="?/delete"
					use:enhance={({ cancel }) => {
						if (!confirm('Supprimer définitivement ce don ?')) cancel();
					}}
				>
					<button type="submit" class="btn-outline text-sm text-red-700">Supprimer le don</button>
				</form>
			</div>
		</section>
	{:else}
		<section class="card p-6">
			<h2 class="font-black text-primary mb-4">Don enregistré</h2>
			<dl class="grid grid-cols-2 gap-x-6 gap-y-3 text-sm {cancelled ? 'line-through text-primary/50' : ''}">
				<div>
					<dt class="text-primary/60">Donateur</dt>
					<dd class="font-medium text-primary">{donation.donorFirstname} {donation.donorLastname}</dd>
				</div>
				<div>
					<dt class="text-primary/60">Montant</dt>
					<dd class="font-medium text-primary">{formatCurrency(donation.amount)}</dd>
				</div>
				<div>
					<dt class="text-primary/60">Paiement</dt>
					<dd class="text-primary">{paymentMethodLabel(donation.paymentMethod) || '—'}</dd>
				</div>
				{#if donation.donorAddress}
					<div class="col-span-2">
						<dt class="text-primary/60">Adresse</dt>
						<dd class="text-primary">{donation.donorAddress}, {donation.donorZip} {donation.donorTown}</dd>
					</div>
				{/if}
			</dl>
		</section>

		<section class="card p-6 space-y-4">
			<h2 class="font-black text-primary">
				Reçu n° {data.cerfaRef}
			</h2>

			{#if cancelled}
				<div class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
					<p class="font-medium">
						Reçu annulé le {donation.cancelledAt ? formatDate(donation.cancelledAt.toISOString()) : ''}
					</p>
					<p class="mt-1">Motif : {donation.cancellationReason}</p>
					<p class="mt-1 text-xs">
						Le numéro reste au registre et ne sera pas réattribué. Ce don est exclu des totaux.
					</p>
				</div>
				<div class="flex flex-wrap gap-2">
					<a href="/admin/donations/new?from={donation.id}" class="btn-primary text-sm">Dupliquer pour correction</a>
					<a href="/admin/donations/{donation.id}/cerfa/pdf" class="btn-outline text-sm">Télécharger le PDF (mention ANNULÉ)</a>
				</div>
			{:else}
				<p class="text-sm text-primary/60">
					Le reçu étant émis, le don n'est plus modifiable ni supprimable. En cas d'erreur,
					annulez le reçu puis dupliquez le don pour le corriger.
				</p>
				<div class="flex flex-wrap gap-2">
					<a href="/admin/donations/{donation.id}/cerfa" class="btn-outline text-sm">Voir le reçu</a>
				</div>
				<form
					method="POST"
					action="?/cancelReceipt"
					use:enhance={({ cancel }) => {
						if (!confirm('Annuler ce reçu fiscal ? Cette action est définitive.')) {
							cancel();
							return;
						}
						loading = true;
						return async ({ update }) => {
							await update();
							loading = false;
						};
					}}
					class="space-y-2 border-t border-lavender pt-4"
				>
					<label for="reason" class="label">Motif d'annulation <span class="text-red-500">*</span></label>
					<textarea
						id="reason"
						name="reason"
						rows="2"
						required
						maxlength="500"
						class="input"
						value={form && 'reason' in form && typeof form.reason === 'string' ? form.reason : ''}
					></textarea>
					<button type="submit" class="btn-outline text-sm text-red-700" disabled={loading}>Annuler le reçu</button>
				</form>
			{/if}
		</section>
	{/if}
</div>
