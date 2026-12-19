<script lang="ts">
	import { formatDate, formatNumber, formatTimeRange } from '$lib/format';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
</script>

<svelte:head>
	<title>Séances — Repair Café</title>
</svelte:head>

<div class="space-y-8">
	<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
		<div>
			<h1 class="text-2xl font-black text-primary">Séances</h1>
			<p class="text-sm text-primary/60 mt-1">
				{data.stats.totalSessions} séances · {data.stats.totalRepairs} réparations ·
				{formatNumber(data.stats.totalWeight, 0)} kg · {formatNumber(data.stats.totalCo2, 0)} kg CO₂ évité
			</p>
		</div>
		{#if data.permissions.recordRepairs}
			<a href="/admin/sessions/new" class="btn-primary">
			<svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
				<path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
			</svg>
			Nouvelle séance
			</a>
		{/if}
	</div>

	<!-- À venir -->
	<section>
		<h2 class="font-black text-primary mb-4">À venir</h2>
		{#if data.upcoming.length > 0}
			<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
				{#each data.upcoming as session (session.id)}
					<a href="/admin/sessions/{session.id}" class="card p-5 hover:shadow-card-hover transition-shadow block border-l-4 border-l-primary">
						<p class="font-bold text-primary">{formatDate(session.date, 'full')}</p>
						<p class="text-sm text-primary/60 mt-1">{formatTimeRange(session.startTime, session.endTime)}</p>
						<p class="text-xs text-primary/40 mt-2 truncate">{session.location}</p>
					</a>
				{/each}
			</div>
		{:else}
			<div class="card p-8 text-center">
				<p class="text-primary/40 text-sm">Aucune séance planifiée.</p>
				{#if data.permissions.recordRepairs}<a href="/admin/sessions/new" class="text-primary hover:underline text-sm mt-2 inline-block">Créer la prochaine séance</a>{/if}
			</div>
		{/if}
	</section>

	<!-- Passées -->
	<section>
		<h2 class="font-black text-primary mb-4">Historique</h2>
		{#if data.past.length > 0}
			<div class="card overflow-hidden">
				<table class="table">
					<thead>
						<tr>
							<th>Date</th>
							<th class="hidden sm:table-cell">Horaires</th>
							<th>Réparations</th>
							<th class="hidden md:table-cell">Poids</th>
							<th class="hidden md:table-cell">CO₂ évité</th>
							<th><span class="sr-only">Actions</span></th>
						</tr>
					</thead>
					<tbody>
						{#each data.past as session (session.id)}
							<tr>
								<td class="font-medium">{formatDate(session.date, 'full')}</td>
								<td class="hidden sm:table-cell text-sm text-primary/60">{formatTimeRange(session.startTime, session.endTime)}</td>
								<td>{session.repairsCount || 0}</td>
								<td class="hidden md:table-cell">{formatNumber(session.totalWeightKg || '0', 1)} kg</td>
								<td class="hidden md:table-cell">{formatNumber(session.totalCo2SavedKg || '0', 1)} kg</td>
								<td class="text-right">
									<a href="/admin/sessions/{session.id}" class="btn-ghost text-xs px-2 py-1">Ouvrir</a>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{:else}
			<p class="text-sm text-primary/40">Aucune séance passée.</p>
		{/if}
	</section>
</div>
