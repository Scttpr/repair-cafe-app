<script lang="ts">
	import { ARRIVAL_STATUS_LABELS } from '$lib/constants';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const time = (date: Date) =>
		date.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
	const badge = (status: string) =>
		status === 'validated' ? 'badge-active' : status === 'pending' ? 'badge-draft' : 'badge-resigned';
</script>

<svelte:head><title>Demandes d'accueil — {data.assocName}</title></svelte:head>

<div class="max-w-4xl mx-auto space-y-6">
	<div class="flex items-start justify-between gap-4">
		<div>
			<h1 class="text-2xl font-black text-primary">Demandes d'accueil</h1>
			<p class="text-sm text-primary/60 mt-1">
				Retrouvez une demande sans son QR code (QR perdu, caméra indisponible).
			</p>
		</div>
		<a href="/admin/arrivals/scan" class="btn-outline shrink-0">Scanner un QR code</a>
	</div>

	{#snippet rows(items: PageData['pending'])}
		<ul class="divide-y divide-lavender">
			{#each items as item (item.id)}
				<li>
					<a href="/admin/arrivals/requests/{item.id}" class="px-5 py-4 flex items-center justify-between gap-3 hover:bg-lavender-light">
						<div class="min-w-0">
							<p class="font-medium text-primary truncate">{item.firstname} {item.lastname}</p>
							<p class="text-xs text-primary/60 truncate">{item.objectDescription}</p>
						</div>
						<div class="flex items-center gap-3 shrink-0">
							<span class="text-xs text-primary/50">{time(item.status === 'pending' ? item.createdAt : item.updatedAt)}</span>
							<span class="badge {badge(item.status)}">{ARRIVAL_STATUS_LABELS[item.status]}</span>
						</div>
					</a>
				</li>
			{/each}
		</ul>
	{/snippet}

	<section class="space-y-3">
		<h2 class="text-xl font-black text-primary">En attente ({data.pending.length})</h2>
		{#if data.pending.length > 0}
			<div class="card overflow-hidden">{@render rows(data.pending)}</div>
		{:else}
			<div class="card p-6 text-center text-sm text-primary/40">Aucune demande en attente.</div>
		{/if}
	</section>

	<section class="space-y-3">
		<h2 class="text-xl font-black text-primary">Récentes (7 derniers jours)</h2>
		{#if data.recent.length > 0}
			<div class="card overflow-hidden">{@render rows(data.recent)}</div>
		{:else}
			<div class="card p-6 text-center text-sm text-primary/40">Aucune demande récente.</div>
		{/if}
	</section>
</div>
