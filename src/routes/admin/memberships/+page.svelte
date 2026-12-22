<script lang="ts">
	import { enhance } from '$app/forms';
	import { formatCurrency, formatDate } from '$lib/format';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const currentYearTotal = $derived(data.yearStats.find((y) => y.year === data.selectedYear));
</script>

<svelte:head>
	<title>Cotisations — Repair Café</title>
</svelte:head>

<div class="space-y-6">
	<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
		<div>
			<h1 class="text-2xl font-black text-primary">Cotisations</h1>
			<p class="text-sm text-primary/60 mt-1">
				{#if currentYearTotal}
					{currentYearTotal.count} cotisations en {data.selectedYear} · {formatCurrency(currentYearTotal.total)}
				{/if}
			</p>
		</div>
		<a href="/admin/memberships/new" class="btn-primary">
			<svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
				<path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
			</svg>
			Nouvelle cotisation
		</a>
	</div>

	<form method="POST" action="?/sendReminders" use:enhance class="card p-4 flex flex-col sm:flex-row sm:items-center gap-3">
		<button type="submit" class="btn-outline">Envoyer les relances d’adhésion</button>
		<span class="text-xs text-primary/60">Expirations passées et à 30 jours, une relance maximum par période.</span>
		{#if form?.reminders}
			<span class="text-sm text-green-700" role="status">
				{form.reminders.sent} envoyée(s), {form.reminders.duplicates} doublon(s) évité(s), {form.reminders.failed} échec(s).
			</span>
		{/if}
	</form>
	{#if form?.error}<p class="text-sm text-red-700" role="alert">{form.error}</p>{/if}

	<!-- Stats par année -->
	<div class="flex flex-wrap gap-2">
		{#each data.yearStats as ys}
			<a
				href="?year={ys.year}"
				class="card px-4 py-2 text-sm transition-colors {data.selectedYear === ys.year
					? 'border-primary bg-primary-50 text-primary font-medium'
					: 'hover:border-lavender'}"
			>
				{ys.year} · {ys.count} · {formatCurrency(ys.total)}
			</a>
		{/each}
		<a
			href="/admin/memberships"
			class="card px-4 py-2 text-sm transition-colors {!data.selectedYear
				? 'border-primary bg-primary-50 text-primary font-medium'
				: 'hover:border-lavender'}"
		>
			Toutes
		</a>
	</div>

	<!-- Liste -->
	<div class="card overflow-hidden">
		{#if data.memberships.length > 0}
			<div class="overflow-x-auto">
				<table class="table">
					<thead>
						<tr>
							<th>Membre</th>
							<th>Période</th>
							<th>Montant</th>
							<th class="hidden md:table-cell">Libellé</th>
							<th class="hidden sm:table-cell">Paiement</th>
							<th><span class="sr-only">Actions</span></th>
						</tr>
					</thead>
					<tbody>
						{#each data.memberships as m (m.id)}
							<tr>
								<td>
									<a href="/admin/members/{m.memberId}" class="font-medium text-primary hover:text-primary">
										{m.memberLastname} {m.memberFirstname}
									</a>
								</td>
								<td class="text-sm">{formatDate(m.startDate, 'short')} → {formatDate(m.endDate, 'short')}</td>
								<td class="font-medium">{formatCurrency(m.amount)}</td>
								<td class="hidden md:table-cell text-sm text-primary/60">{m.label || '—'}</td>
								<td class="hidden sm:table-cell text-sm text-primary/60">
									{m.paymentMethod || '—'}
									{#if m.paymentDate}<p class="text-xs text-primary/40">{formatDate(m.paymentDate, 'short')}</p>{/if}
								</td>
								<td class="text-right"><a href="/admin/memberships/{m.id}" class="text-sm text-primary hover:underline">Modifier</a></td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{:else}
			<p class="px-6 py-12 text-center text-sm text-primary/40">Aucune cotisation pour cette période.</p>
		{/if}
	</div>
</div>
