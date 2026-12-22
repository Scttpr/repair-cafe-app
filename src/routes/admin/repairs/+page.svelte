<script lang="ts">
	import { formatDate, formatNumber } from '$lib/format';
	import { categoryLabel } from '$lib/constants';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const resultLabels: Record<string, { label: string; class: string }> = {
		repaired: { label: 'Réparé', class: 'badge-active' },
		unrepairable: { label: 'Irréparable', class: 'badge-resigned' },
		in_progress: { label: 'En cours', class: 'badge bg-primary-100 text-primary' },
		abandoned: { label: 'Abandonné', class: 'badge-draft' },
		pending_parts: { label: 'Pièces cmd', class: 'badge bg-accent-100 text-accent-700' }
	};

	const currentStats = $derived(data.yearStats.find((y) => y.year === data.selectedYear));
</script>

<svelte:head>
	<title>Réparations — Repair Café</title>
</svelte:head>

<div class="space-y-6">
	<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
		<div>
			<h1 class="text-2xl font-black text-primary">Réparations</h1>
			{#if currentStats}
				<p class="text-sm text-primary/60 mt-1">
					{currentStats.count} objets en {data.selectedYear} · {currentStats.repaired} réparés ·
					{formatNumber(currentStats.weight, 1)} kg · {formatNumber(currentStats.co2, 1)} kg CO₂ évité
				</p>
			{/if}
		</div>
		<a href="/admin/sessions" class="btn-primary text-sm">Saisir depuis une séance</a>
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
				{ys.year} · {ys.count} objets · {formatNumber(ys.weight, 0)} kg
			</a>
		{/each}
	</div>

	<div class="grid grid-cols-1 lg:grid-cols-4 gap-6">
		<!-- Liste -->
		<div class="lg:col-span-3 card overflow-hidden">
			<!-- Filtres résultat -->
			<div class="px-4 py-3 border-b border-lavender flex flex-wrap gap-2">
				<a href="?year={data.selectedYear}" class="badge {data.selectedResult === '' ? 'bg-primary text-white' : 'bg-lavender text-primary/70'} hover:opacity-80">Tous</a>
				{#each Object.entries(resultLabels) as [key, r]}
					<a href="?year={data.selectedYear}&result={key}" class="badge {data.selectedResult === key ? 'bg-primary text-white' : 'bg-lavender text-primary/70'} hover:opacity-80">{r.label}</a>
				{/each}
			</div>

			{#if data.repairs.length > 0}
				<ul class="divide-y divide-lavender">
					{#each data.repairs as repair (repair.id)}
						<li class="px-5 py-4 hover:bg-lavender-light/50 transition-colors">
							<div class="flex items-start justify-between gap-3">
								<div class="min-w-0">
									<a
										href="/admin/repairs/{repair.id}"
										class="font-medium text-primary hover:text-accent block"
									>
										{repair.objectDescription}
									</a>
									<p class="text-xs text-primary/40 mt-0.5">
										{#if repair.sessionId}
											<a href="/admin/sessions/{repair.sessionId}" class="hover:text-primary">{formatDate(repair.sessionDate, 'short')}</a>
										{:else}
											{formatDate(repair.createdAt?.toISOString(), 'short')}
										{/if}
										{#if repair.memberFirstname}
											· <a href="/admin/members/{repair.memberId}" class="hover:text-primary">{repair.memberFirstname} {repair.memberLastname}</a>
										{/if}
										{#if repair.category}· {categoryLabel(repair.category)}{/if}
										{#if repair.weightKg}· {formatNumber(repair.weightKg, 1)} kg{/if}
										{#if repair.repairerName}· {repair.repairerName}{/if}
									</p>
								</div>
								{#if repair.result}
									{@const r = resultLabels[repair.result]}
									<span class={r.class}>{r.label}</span>
								{:else}
									<span class="badge bg-primary-100 text-primary">En cours</span>
								{/if}
							</div>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="px-6 py-12 text-center text-sm text-primary/40">Aucune réparation pour cette période.</p>
			{/if}

			<!-- Pagination -->
			{#if data.totalPages > 1}
				{@const base = `?year=${data.selectedYear}${data.selectedResult ? `&result=${data.selectedResult}` : ''}`}
				<div class="px-4 py-3 border-t border-lavender flex items-center justify-between">
					<p class="text-sm text-primary/60">
						{data.total} réparation{data.total > 1 ? 's' : ''} · page {data.page}/{data.totalPages}
					</p>
					<div class="flex gap-2">
						{#if data.page > 1}
							<a href="{base}&page={data.page - 1}" class="btn-outline text-xs px-3 py-1.5">Précédent</a>
						{/if}
						{#if data.page < data.totalPages}
							<a href="{base}&page={data.page + 1}" class="btn-outline text-xs px-3 py-1.5">Suivant</a>
						{/if}
					</div>
				</div>
			{/if}
		</div>

		<!-- Stats catégories -->
		<div class="space-y-4">
			<div class="card p-5">
				<h2 class="font-black text-primary text-sm mb-4">Par catégorie ({data.selectedYear})</h2>
				{#if data.categoryStats.length > 0}
					<ul class="space-y-2">
						{#each data.categoryStats as cs}
							<li class="flex items-center justify-between text-sm">
								<span class="text-primary/70">{cs.category ? categoryLabel(cs.category) : 'Non classé'}</span>
								<span class="font-medium text-primary">{cs.count}</span>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="text-xs text-primary/40">Pas de données.</p>
				{/if}
			</div>

			<div class="card p-5 bg-green-50 border-green-200">
				<h2 class="font-black text-green-800 text-sm mb-2">Impact environnemental</h2>
				{#if currentStats}
					<p class="text-2xl font-black text-green-700">{formatNumber(currentStats.weight, 1)} kg</p>
					<p class="text-xs text-green-600">d'objets détournés de la déchèterie</p>
					<p class="text-2xl font-black text-green-700 mt-3">{formatNumber(currentStats.co2, 1)} kg</p>
					<p class="text-xs text-green-600">de CO₂ évité (estimation)</p>
				{/if}
			</div>
		</div>
	</div>
</div>
