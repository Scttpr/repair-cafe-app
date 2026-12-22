<script lang="ts">
	import { formatCurrency, formatDate } from '$lib/format';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<svelte:head>
	<title>Dons & Reçus fiscaux — Repair Café</title>
</svelte:head>

<div class="space-y-6">
	<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
		<div>
			<h1 class="text-2xl font-black text-primary">Dons & Reçus fiscaux</h1>
			<p class="text-sm text-primary/60 mt-1">
				{formatCurrency(data.totalYear)} collectés en {data.selectedYear} ·
				{data.withCerfaCount}/{data.countedCount} reçus générés
			</p>
		</div>
		<a href="/admin/donations/new" class="btn-primary">
			<svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
				<path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
			</svg>
			Nouveau don
		</a>
	</div>

	<!-- Stats par année -->
	<div class="flex flex-wrap gap-2">
		{#each data.yearStats as ys}
			<a
				href="?year={ys.year}"
				class="card px-4 py-2 text-sm transition-colors {data.selectedYear === ys.year
					? 'border-primary bg-primary-50 text-primary font-medium'
					: 'hover:border-lavender'}"
			>
				{ys.year} · {formatCurrency(ys.total)} · {ys.withCerfa}/{ys.count} CERFA
			</a>
		{/each}
	</div>

	<!-- Liste -->
	<div class="card overflow-hidden">
		{#if data.donations.length > 0}
			<div class="overflow-x-auto">
				<table class="table">
					<thead>
						<tr>
							<th>Donateur</th>
							<th>Date</th>
							<th>Montant</th>
							<th class="hidden sm:table-cell">Paiement</th>
							<th>Reçu fiscal</th>
							<th><span class="sr-only">Actions</span></th>
						</tr>
					</thead>
					<tbody>
						{#each data.donations as d (d.id)}
							<tr class={d.cancelledAt ? 'line-through text-primary/40' : ''}>
								<td>
									{#if d.memberId}
										<a href="/admin/members/{d.memberId}" class="font-medium text-primary hover:text-primary">
											{d.donorLastname} {d.donorFirstname}
										</a>
									{:else}
										<span class="font-medium text-primary">{d.donorLastname} {d.donorFirstname}</span>
									{/if}
									{#if d.donorEmail}<p class="text-xs text-primary/40">{d.donorEmail}</p>{/if}
								</td>
								<td class="text-sm">{formatDate(d.donationDate, 'short')}</td>
								<td class="font-medium">{formatCurrency(d.amount)}</td>
								<td class="hidden sm:table-cell text-sm text-primary/60">{d.paymentMethod || '—'}</td>
								<td>
									{#if d.cancelledAt}
										<a href="/admin/donations/{d.id}" class="badge bg-red-100 text-red-700 no-underline">Reçu annulé</a>
										<p class="text-xs text-red-700 inline-block max-w-48">N° {d.cerfaNumber} — {d.cancellationReason}</p>
									{:else if d.cerfaNumber}
										<a href="/admin/donations/{d.id}/cerfa" class="badge badge-active hover:bg-green-200">N° {d.cerfaNumber}</a>
									{:else}
										<a href="/admin/donations/{d.id}/cerfa" class="badge bg-accent-100 text-accent-700 hover:bg-orange-200">À générer</a>
									{/if}
								</td>
								<td class="text-right whitespace-nowrap">
									<a href="/admin/donations/{d.id}" class="text-sm text-primary hover:underline">{d.cerfaNumber ? 'Voir' : 'Modifier'}</a>
									{#if d.cerfaNumber}
										<a href="/admin/donations/{d.id}/cerfa/pdf" class="btn-ghost text-xs px-2 py-1" title="Télécharger le PDF">
											<svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
												<path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
											</svg>
										</a>
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{:else}
			<p class="px-6 py-12 text-center text-sm text-primary/40">Aucun don enregistré pour {data.selectedYear}.</p>
		{/if}
	</div>

	<!-- Note légale -->
	<div class="rounded-lg bg-primary-50 border border-blue-200 px-4 py-3 text-sm text-blue-800">
		<p class="font-medium mb-1">Rappel réglementaire</p>
		<p class="text-xs">
			Les reçus fiscaux doivent être numérotés séquentiellement par année civile et conservés
			(registre). La réduction d'impôt est de 66 % du montant du don, dans la limite de 20 %
			du revenu imposable (article 200 du CGI).
		</p>
	</div>
</div>
