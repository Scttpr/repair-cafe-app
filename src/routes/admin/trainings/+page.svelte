<script lang="ts">
	import { formatDate, formatTimeRange } from '$lib/format';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	function isFull(registered: number, max: number | null): boolean {
		return max !== null && registered >= max;
	}
</script>

<svelte:head>
	<title>Formations — Repair Café</title>
</svelte:head>

<div class="space-y-8">
	<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
		<div>
			<h1 class="text-2xl font-black text-primary">Formations</h1>
			<p class="text-sm text-primary/60 mt-1">
				{data.stats.total} formation{data.stats.total > 1 ? 's' : ''} ·
				{data.stats.totalRegistrations} inscription{data.stats.totalRegistrations > 1 ? 's' : ''} au total
			</p>
		</div>
		{#if data.permissions.recordRepairs}
			<a href="/admin/trainings/new" class="btn-primary">
			<svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
				<path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
			</svg>
			Nouvelle formation
			</a>
		{/if}
	</div>

	<!-- À venir -->
	<section>
		<h2 class="font-black text-primary mb-4">À venir</h2>
		{#if data.upcoming.length > 0}
			<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
				{#each data.upcoming as training (training.id)}
					<a
						href="/admin/trainings/{training.id}"
						class="card p-5 hover:shadow-card-hover transition-shadow block border-l-4 {isFull(training.registeredCount, training.maxParticipants)
							? 'border-l-orange-400'
							: 'border-l-accent'}"
					>
						<div class="flex items-start justify-between gap-2">
							<p class="font-bold text-primary">
								{training.label || 'Formation'}
							</p>
							{#if training.maxParticipants !== null}
								<span class="badge {isFull(training.registeredCount, training.maxParticipants)
									? 'bg-accent-100 text-accent-700'
									: 'bg-green-100 text-green-700'} shrink-0">
									{training.registeredCount}/{training.maxParticipants}
								</span>
							{:else}
								<span class="badge bg-lavender text-primary/70 shrink-0">{training.registeredCount} inscrits</span>
							{/if}
						</div>
						<p class="text-sm text-primary/60 mt-1">{formatDate(training.date, 'full')}</p>
						<p class="text-xs text-primary/40 mt-1">
							{formatTimeRange(training.startTime, training.endTime)}
							{#if training.trainerName}· Formateur : {training.trainerName}{/if}
						</p>
						{#if isFull(training.registeredCount, training.maxParticipants)}
							<p class="text-xs text-orange-600 font-medium mt-2">Complet</p>
						{/if}
					</a>
				{/each}
			</div>
		{:else}
			<div class="card p-8 text-center">
				<svg class="w-12 h-12 mx-auto text-primary/30 mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
					<path stroke-linecap="round" stroke-linejoin="round" d="M4.26 10.147a60.436 60.436 0 00-.491 6.347A48.627 48.627 0 0112 20.904a48.627 48.627 0 018.232-4.41 60.46 60.46 0 00-.491-6.347m-15.482 0a50.57 50.57 0 00-2.658-.813A59.905 59.905 0 0112 3.493a59.902 59.902 0 0110.399 5.84c-.896.248-1.783.52-2.658.814m-15.482 0A50.697 50.697 0 0112 13.489a50.702 50.702 0 017.74-3.342M6.75 15a.75.75 0 100-1.5.75.75 0 000 1.5zm0 0v-3.675A55.378 55.378 0 0112 8.443m-7.007 11.55A5.981 5.981 0 006.75 15.75v-1.5" />
				</svg>
				<p class="text-primary/40 text-sm">Aucune formation planifiée.</p>
				{#if data.permissions.recordRepairs}
					<a href="/admin/trainings/new" class="text-primary hover:underline text-sm mt-2 inline-block">
						Programmer une formation (soudure, vélo, couture...)
					</a>
				{/if}
			</div>
		{/if}
	</section>

	<!-- Historique -->
	<section>
		<h2 class="font-black text-primary mb-4">Historique</h2>
		{#if data.past.length > 0}
			<div class="card overflow-hidden">
				<table class="table">
					<thead>
						<tr>
							<th>Date</th>
							<th>Formation</th>
							<th class="hidden sm:table-cell">Formateur</th>
							<th>Participants</th>
							<th><span class="sr-only">Actions</span></th>
						</tr>
					</thead>
					<tbody>
						{#each data.past as training (training.id)}
							<tr>
								<td class="font-medium whitespace-nowrap">{formatDate(training.date, 'medium')}</td>
								<td>{training.label || '—'}</td>
								<td class="hidden sm:table-cell text-primary/60">{training.trainerName || '—'}</td>
								<td>
									{training.registeredCount}{training.maxParticipants !== null ? `/${training.maxParticipants}` : ''}
								</td>
								<td class="text-right">
									<a href="/admin/trainings/{training.id}" class="btn-ghost text-xs px-2 py-1">Ouvrir</a>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{:else}
			<p class="text-sm text-primary/40">Aucune formation passée.</p>
		{/if}
	</section>
</div>
