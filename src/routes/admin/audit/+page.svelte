<script lang="ts">
	import { auditEntityHref, auditEntityLabel } from '$lib/audit-links';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const dateTimeFormat = new Intl.DateTimeFormat('fr-FR', {
		dateStyle: 'short',
		timeStyle: 'medium'
	});

	function pageHref(page: number): string {
		const params = new URLSearchParams();
		for (const [key, value] of Object.entries(data.filters)) {
			if (value) params.set(key, value);
		}
		params.set('page', String(page));
		return `?${params}`;
	}

	function metadataText(metadata: Record<string, unknown> | null): string {
		return metadata && Object.keys(metadata).length > 0 ? JSON.stringify(metadata) : '';
	}
</script>

<svelte:head>
	<title>Journal d'audit — Repair Café</title>
</svelte:head>

<div class="space-y-6">
	<div>
		<h1 class="text-2xl font-black text-primary">Journal d'audit</h1>
		<p class="text-sm text-primary/60 mt-1">
			Historique en lecture seule des actions effectuées dans l'application ({data.total} entrée{data.total > 1 ? 's' : ''}).
		</p>
	</div>

	<form method="GET" class="card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
		<div>
			<label for="action" class="label">Action</label>
			<select id="action" name="action" class="input">
				<option value="">Toutes</option>
				{#each data.actions as value}
					<option {value} selected={data.filters.action === value}>{value}</option>
				{/each}
			</select>
		</div>
		<div>
			<label for="entity" class="label">Type d'entité</label>
			<select id="entity" name="entity" class="input">
				<option value="">Tous</option>
				{#each data.entityTypes as value}
					<option {value} selected={data.filters.entity === value}>{auditEntityLabel(value)}</option>
				{/each}
			</select>
		</div>
		<div>
			<label for="from" class="label">Du</label>
			<input type="date" id="from" name="from" class="input" value={data.filters.from} />
		</div>
		<div>
			<label for="to" class="label">Au</label>
			<input type="date" id="to" name="to" class="input" value={data.filters.to} />
		</div>
		<div class="flex gap-2">
			<button type="submit" class="btn-primary">Filtrer</button>
			<a href="/admin/audit" class="btn-outline">Réinitialiser</a>
		</div>
	</form>

	<div class="card overflow-hidden">
		{#if data.logs.length > 0}
			<div class="overflow-x-auto">
				<table class="table">
					<thead>
						<tr>
							<th>Date</th>
							<th>Acteur</th>
							<th>Action</th>
							<th>Entité</th>
							<th class="hidden lg:table-cell">Détails</th>
						</tr>
					</thead>
					<tbody>
						{#each data.logs as log (log.id)}
							{@const href = auditEntityHref(log.entityType, log.entityId)}
							<tr>
								<td class="whitespace-nowrap text-sm">{dateTimeFormat.format(new Date(log.createdAt))}</td>
								<td class="text-sm">{log.actorName ?? log.actorEmail ?? 'Système'}</td>
								<td class="font-mono text-xs">{log.action}</td>
								<td class="text-sm">
									{#if href}
										<a href={href} class="text-primary hover:underline">
											{auditEntityLabel(log.entityType)} #{log.entityId}
										</a>
									{:else}
										{auditEntityLabel(log.entityType)} #{log.entityId}
									{/if}
								</td>
								<td class="hidden lg:table-cell font-mono text-xs text-primary/50 break-all">{metadataText(log.metadata)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>

			{#if data.totalPages > 1}
				<div class="px-4 py-3 border-t border-lavender flex items-center justify-between">
					<p class="text-sm text-primary/60">page {data.page}/{data.totalPages}</p>
					<div class="flex gap-2">
						{#if data.page > 1}
							<a href={pageHref(data.page - 1)} class="btn-outline text-xs px-3 py-1.5">Précédent</a>
						{/if}
						{#if data.page < data.totalPages}
							<a href={pageHref(data.page + 1)} class="btn-outline text-xs px-3 py-1.5">Suivant</a>
						{/if}
					</div>
				</div>
			{/if}
		{:else}
			<p class="px-6 py-12 text-center text-sm text-primary/40">Aucune entrée pour ces critères.</p>
		{/if}
	</div>
</div>
