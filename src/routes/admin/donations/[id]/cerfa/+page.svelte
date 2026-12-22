<script lang="ts">
	import { enhance } from '$app/forms';
	import { formatCurrency, formatDate } from '$lib/format';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const donation = $derived(data.donation);
	const settings = $derived(data.settings);
	const year = $derived(data.year);
	let loading = $state(false);
</script>

<svelte:head>
	<title>Reçu fiscal — {donation.donorFirstname} {donation.donorLastname} — Repair Café</title>
</svelte:head>

<div class="max-w-2xl mx-auto space-y-6">
	<div class="flex items-center gap-4">
		<a href="/admin/donations" class="btn-ghost px-2" aria-label="Retour">
			<svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
				<path stroke-linecap="round" stroke-linejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
			</svg>
		</a>
		<h1 class="text-2xl font-black text-primary">Reçu fiscal</h1>
	</div>

	{#if form?.error}
		<div class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700" role="alert">{form.error}</div>
	{/if}
	{#if form?.success}
		<div class="rounded-lg bg-green-50 border border-green-200 px-4 py-3 text-sm text-green-700" role="alert">
			{#if form.emailSent}
				Reçu fiscal envoyé par email à {donation.donorEmail}.
			{:else}
				Reçu fiscal généré avec le numéro {form.cerfaNumber}.
			{/if}
		</div>
	{/if}

	<!-- Récapitulatif du don -->
	<section class="card p-6">
		<h2 class="font-black text-primary mb-4">Don enregistré</h2>
		<dl class="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
			<div>
				<dt class="text-primary/60">Donateur</dt>
				<dd class="font-medium text-primary">{donation.donorFirstname} {donation.donorLastname}</dd>
			</div>
			<div>
				<dt class="text-primary/60">Montant</dt>
				<dd class="font-medium text-primary">{formatCurrency(donation.amount)}</dd>
			</div>
			<div>
				<dt class="text-primary/60">Date</dt>
				<dd class="text-primary">{formatDate(donation.donationDate)}</dd>
			</div>
			<div>
				<dt class="text-primary/60">Paiement</dt>
				<dd class="text-primary">{donation.paymentMethod || '—'}</dd>
			</div>
			{#if donation.donorEmail}
				<div class="col-span-2">
					<dt class="text-primary/60">Email</dt>
					<dd class="text-primary">{donation.donorEmail}</dd>
				</div>
			{/if}
			{#if donation.donorAddress}
				<div class="col-span-2">
					<dt class="text-primary/60">Adresse</dt>
					<dd class="text-primary">{donation.donorAddress}, {donation.donorZip} {donation.donorTown}</dd>
				</div>
			{/if}
		</dl>
	</section>

	<!-- Statut CERFA -->
	<section class="card p-6">
		<h2 class="font-black text-primary mb-4">Reçu fiscal {year}</h2>

		{#if donation.cerfaNumber}
			{#if donation.cancelledAt}
				<div class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 mb-4">
					<p class="font-medium">Reçu annulé — {donation.cancellationReason}</p>
					<a href="/admin/donations/{donation.id}" class="underline">Voir le don (duplication pour correction)</a>
				</div>
			{/if}
			<div class="flex items-center gap-3 mb-4">
				<span class="w-10 h-10 rounded-full bg-green-100 flex items-center justify-center">
					<svg class="w-5 h-5 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
						<path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
					</svg>
				</span>
				<div>
					<p class="font-medium text-primary">Reçu n° {year}-{String(donation.cerfaNumber).padStart(4, '0')}</p>
					<p class="text-xs text-primary/40">
						Généré le {donation.cerfaGeneratedAt ? formatDate(donation.cerfaGeneratedAt.toISOString()) : '—'}
					</p>
				</div>
			</div>

			<div class="flex flex-wrap gap-2">
				<a href="/admin/donations/{donation.id}/cerfa/pdf" class="btn-primary text-sm">
					<svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
						<path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
					</svg>
					Télécharger le PDF
				</a>

				<a href="/admin/donations/{donation.id}" class="btn-outline text-sm">Gérer le don</a>

				{#if donation.donorEmail && !donation.cancelledAt}
					<form method="POST" action="?/sendEmail" use:enhance={() => {
						loading = true;
						return async ({ update }) => { await update(); loading = false; };
					}}>
						<button type="submit" class="btn-outline text-sm" disabled={loading}>
							<svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
								<path stroke-linecap="round" stroke-linejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
							</svg>
							{loading ? 'Envoi...' : 'Envoyer par email'}
						</button>
					</form>
				{/if}
			</div>
		{:else}
			<div class="flex items-center gap-3 mb-4">
				<span class="w-10 h-10 rounded-full bg-orange-100 flex items-center justify-center">
					<svg class="w-5 h-5 text-orange-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
						<path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
					</svg>
				</span>
				<div>
					<p class="font-medium text-primary">Reçu fiscal non généré</p>
					<p class="text-xs text-primary/40">Un numéro de registre séquentiel sera attribué.</p>
				</div>
			</div>

			{#if !donation.donorAddress || !donation.donorZip || !donation.donorTown}
				<div class="rounded-lg bg-accent-50 border border-accent-200 px-4 py-3 text-sm text-accent-700 mb-4">
					Attention : l'adresse du donateur est incomplète. Elle est nécessaire pour le reçu fiscal.
				</div>
			{/if}

			<form method="POST" action="?/generate" use:enhance={() => {
				loading = true;
				return async ({ update }) => { await update(); loading = false; };
			}}>
				<button type="submit" class="btn-primary" disabled={loading}>
					{loading ? 'Génération...' : 'Générer le reçu fiscal'}
				</button>
			</form>
			<p class="text-xs text-primary/60 mt-3">
				Une erreur de saisie ? <a href="/admin/donations/{donation.id}" class="text-primary underline">Modifier ou supprimer le don</a>
				tant que le reçu n'est pas généré.
			</p>
		{/if}
	</section>

	<!-- Infos association (rappel) -->
	<section class="card p-6 bg-lavender-light">
		<h2 class="font-black text-primary mb-3">Informations figurant sur le reçu</h2>
		<dl class="text-xs text-primary/60 space-y-1">
			<div class="flex gap-2"><dt class="w-20 shrink-0">Association</dt><dd>{settings.legalName}</dd></div>
			<div class="flex gap-2"><dt class="w-20 shrink-0">Adresse</dt><dd>{settings.address}, {settings.zip} {settings.town}</dd></div>
			{#if settings.siret}<div class="flex gap-2"><dt class="w-20 shrink-0">SIRET</dt><dd>{settings.siret}</dd></div>{/if}
			{#if settings.rna}<div class="flex gap-2"><dt class="w-20 shrink-0">RNA</dt><dd>{settings.rna}</dd></div>{/if}
		</dl>
		<p class="text-xs text-primary/40 mt-3">
			<a href="/admin/settings" class="text-primary hover:underline">Modifier ces informations</a>
			(droits admin requis).
		</p>
	</section>
</div>
