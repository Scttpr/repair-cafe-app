<script lang="ts">
	import { formatCurrency, formatDate, formatNumber, formatTimeRange } from '$lib/format';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const year = new Date().getFullYear();

	const resultLabels: Record<string, { label: string; class: string }> = {
		repaired: { label: 'Réparé', class: 'badge-active' },
		unrepairable: { label: 'Irréparable', class: 'badge-resigned' },
		in_progress: { label: 'En cours', class: 'badge bg-primary-100 text-primary' },
		abandoned: { label: 'Abandonné', class: 'badge-draft' },
		pending_parts: { label: 'Pièces commandées', class: 'badge bg-accent-100 text-accent-700' }
	};
</script>

<svelte:head>
	<title>Tableau de bord — Repair Café</title>
</svelte:head>

<div class="space-y-8">
	<!-- En-tête -->
	<div class="flex items-center justify-between">
		<div>
			<h1 class="text-2xl font-black text-primary">Tableau de bord</h1>
			<p class="text-sm text-primary/60 mt-1">Bonjour {data.user?.name}, voici l'activité {year}.</p>
		</div>
		<div class="flex gap-2">
			{#if data.repairsWritable}
				<a href="/admin/repairs/new" class="btn-accent">
				<svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
					<path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
				</svg>
					Nouvelle réparation
				</a>
			{/if}
		</div>
	</div>

	<!-- Stats cards -->
	<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
		<!-- Membres -->
		<a href="/admin/members" class="card p-6 hover:shadow-card-hover transition-shadow block">
			<div class="flex items-center justify-between mb-3">
				<span class="text-sm font-bold text-primary/60">Membres</span>
				<span class="w-8 h-8 rounded-lg bg-primary-50 flex items-center justify-center">
					<svg class="w-4 h-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
						<path stroke-linecap="round" stroke-linejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
					</svg>
				</span>
			</div>
			<p class="text-3xl font-black text-primary">{data.stats.members.active}</p>
			<p class="text-xs text-primary/40 mt-1">
				{data.stats.members.total} au total · {data.stats.members.draft} brouillons
			</p>
		</a>

		<!-- Cotisations -->
		{#if data.financesReadable && data.stats.memberships}
			<a href="/admin/memberships" class="card p-6 hover:shadow-card-hover transition-shadow block">
			<div class="flex items-center justify-between mb-3">
				<span class="text-sm font-bold text-primary/60">Cotisations {year}</span>
				<span class="w-8 h-8 rounded-lg bg-green-50 flex items-center justify-center">
					<svg class="w-4 h-4 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
						<path stroke-linecap="round" stroke-linejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
					</svg>
				</span>
			</div>
			<p class="text-3xl font-black text-primary">{formatCurrency(data.stats.memberships.total)}</p>
				<p class="text-xs text-primary/40 mt-1">{data.stats.memberships.count} cotisations encaissées</p>
			</a>
		{/if}

		<!-- Réparations -->
		<a href="/admin/repairs" class="card p-6 hover:shadow-card-hover transition-shadow block">
			<div class="flex items-center justify-between mb-3">
				<span class="text-sm font-bold text-primary/60">Réparations {year}</span>
				<span class="w-8 h-8 rounded-lg bg-accent-50 flex items-center justify-center">
					<svg class="w-4 h-4 text-accent" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
						<path stroke-linecap="round" stroke-linejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
					</svg>
				</span>
			</div>
			<p class="text-3xl font-black text-primary">{data.stats.repairs.count}</p>
			<p class="text-xs text-primary/40 mt-1">
				{data.stats.repairs.repaired} réparées · {formatNumber(data.stats.repairs.totalWeight, 1)} kg · {formatNumber(data.stats.repairs.totalCo2, 1)} kg CO₂
			</p>
		</a>

		<!-- Dons -->
		{#if data.financesReadable && data.stats.donations}
			<a href="/admin/donations" class="card p-6 hover:shadow-card-hover transition-shadow block">
			<div class="flex items-center justify-between mb-3">
				<span class="text-sm font-bold text-primary/60">Dons {year}</span>
				<span class="w-8 h-8 rounded-lg bg-red-50 flex items-center justify-center">
					<svg class="w-4 h-4 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
						<path stroke-linecap="round" stroke-linejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
					</svg>
				</span>
			</div>
			<p class="text-3xl font-black text-primary">{formatCurrency(data.stats.donations.total)}</p>
				<p class="text-xs text-primary/40 mt-1">{data.stats.donations.count} dons reçus</p>
			</a>
		{/if}
	</div>

	<div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
		<!-- Dernières réparations -->
		<div class="lg:col-span-2 card">
			<div class="px-6 py-4 border-b border-lavender flex items-center justify-between">
				<h2 class="text-xl font-black text-primary">Dernières réparations</h2>
				<a href="/admin/repairs" class="text-sm text-primary hover:underline">Tout voir</a>
			</div>
			{#if data.recentRepairs.length > 0}
				<ul class="divide-y divide-lavender">
					{#each data.recentRepairs as repair}
						<li class="px-6 py-4 flex items-center justify-between gap-4">
							<div class="min-w-0">
								<p class="font-medium text-primary truncate">{repair.objectDescription}</p>
								<p class="text-xs text-primary/40">
									{#if repair.memberFirstname}
										{repair.memberFirstname} {repair.memberLastname} ·
									{/if}
									{formatDate(repair.createdAt?.toISOString() ?? null)}
								</p>
							</div>
							{#if repair.result}
								{@const r = resultLabels[repair.result]}
								<span class={r.class}>{r.label}</span>
							{/if}
						</li>
					{/each}
				</ul>
			{:else}
				<p class="px-6 py-8 text-center text-sm text-primary/40">Aucune réparation enregistrée.</p>
			{/if}
		</div>

		<!-- Colonne droite -->
		<div class="space-y-6">
			<!-- Prochaines séances -->
			<div class="card">
				<div class="px-6 py-4 border-b border-lavender flex items-center justify-between">
					<h2 class="text-xl font-black text-primary">Prochaines séances</h2>
					<a href="/admin/sessions" class="text-sm text-primary hover:underline">Gérer</a>
				</div>
				{#if data.upcomingSessions.length > 0}
					<ul class="divide-y divide-lavender">
						{#each data.upcomingSessions as session}
							<li class="px-6 py-3">
								<p class="font-medium text-primary text-sm">{formatDate(session.date)}</p>
								<p class="text-xs text-primary/40">
									{formatTimeRange(session.startTime, session.endTime)} · {session.location || 'Lieu à définir'}
								</p>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="px-6 py-6 text-center text-sm text-primary/40">
						Aucune séance planifiée.
						<a href="/admin/sessions/new" class="text-primary hover:underline block mt-1">Créer une séance</a>
					</p>
				{/if}
			</div>

			<!-- Cotisations expirant bientôt -->
			{#if data.expiringMemberships.length > 0}
				<div class="card border-accent-200">
					<div class="px-6 py-4 border-b border-accent-100 bg-accent-50 rounded-t-card">
						<h2 class="font-black text-accent-800 text-sm">Cotisations à renouveler (30 j)</h2>
					</div>
					<ul class="divide-y divide-lavender">
						{#each data.expiringMemberships as member}
							<li class="px-6 py-3 flex items-center justify-between gap-2">
								<div class="min-w-0">
									<a href="/admin/members/{member.id}" class="font-medium text-primary text-sm hover:text-primary truncate block">
										{member.firstname} {member.lastname}
									</a>
									<p class="text-xs text-primary/40">Expire le {formatDate(member.membershipEndsAt)}</p>
								</div>
								<a href="/admin/memberships/new?member={member.id}" class="btn-outline text-xs px-2.5 py-1.5 shrink-0">
									Renouveler
								</a>
							</li>
						{/each}
					</ul>
				</div>
			{/if}
		</div>
	</div>
</div>
