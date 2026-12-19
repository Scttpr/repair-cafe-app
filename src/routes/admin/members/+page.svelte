<script lang="ts">
	import { page } from '$app/stores';
	import { formatDate } from '$lib/format';
	import { MEMBER_ROLE_LABELS } from '$lib/constants';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	// Initialisés depuis l'URL puis édités par l'utilisateur (recherche/filtre) :
	// capture intentionnelle.
	// svelte-ignore state_referenced_locally
	let search = $state(data.search);
	// svelte-ignore state_referenced_locally
	let status = $state(data.status);

	const statusLabels: Record<string, { label: string; class: string }> = {
		active: { label: 'Actif', class: 'badge-active' },
		draft: { label: 'Brouillon', class: 'badge-draft' },
		resigned: { label: 'Résilié', class: 'badge-resigned' }
	};

	const roleLabels = MEMBER_ROLE_LABELS;

	function statusLabel(status: string): string {
		return statusLabels[status]?.label ?? status;
	}

	function statusClass(status: string): string {
		return statusLabels[status]?.class ?? 'badge-draft';
	}

	function isExpiringSoon(dateStr: string | null): boolean {
		if (!dateStr) return false;
		const end = new Date(dateStr);
		const now = new Date();
		const in30days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
		return end >= now && end <= in30days;
	}

	function isExpired(dateStr: string | null): boolean {
		if (!dateStr) return false;
		return new Date(dateStr) < new Date();
	}
</script>

<svelte:head>
	<title>Membres — Repair Café</title>
</svelte:head>

<div class="space-y-6">
	<!-- En-tête -->
	<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
		<div>
			<h1 class="text-2xl font-black text-primary">Membres</h1>
			<p class="text-sm text-primary/60 mt-1">
				{data.stats.active} actifs · {data.stats.draft} brouillons · {data.stats.resigned} résiliés
			</p>
		</div>
		{#if data.permissions.manageMembers}
			<a href="/admin/members/new" class="btn-primary">
				<svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
					<path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
				</svg>
				Nouveau membre
			</a>
		{/if}
	</div>

	<!-- Filtres -->
	<form method="GET" class="card p-4 flex flex-col sm:flex-row gap-3">
		{#if data.showArchived}<input type="hidden" name="archived" value="1" />{/if}
		<div class="flex-1">
			<label for="q" class="sr-only">Rechercher</label>
			<input
				type="search"
				id="q"
				name="q"
				bind:value={search}
				placeholder="Rechercher par nom, email..."
				class="input"
			/>
		</div>
		<div>
			<label for="status" class="sr-only">Statut</label>
			<select id="status" name="status" bind:value={status} class="input">
				<option value="">Tous les statuts</option>
				<option value="active">Actifs</option>
				<option value="draft">Brouillons</option>
				<option value="resigned">Résiliés</option>
			</select>
		</div>
		<button type="submit" class="btn-secondary">Filtrer</button>
		<a href={data.showArchived ? '/admin/members' : '/admin/members?archived=1'} class="btn-ghost">
			{data.showArchived ? 'Voir les membres actifs' : 'Voir les archives'}
		</a>
		{#if data.search || data.status}
			<a href="/admin/members" class="btn-ghost">Réinitialiser</a>
		{/if}
	</form>

	<!-- Liste -->
	<div class="card overflow-hidden">
		{#if data.members.length > 0}
			<div class="overflow-x-auto">
				<table class="table">
					<thead>
						<tr>
							<th scope="col">Nom</th>
							<th scope="col" class="hidden md:table-cell">Contact</th>
							<th scope="col" class="hidden sm:table-cell">Ville</th>
							<th scope="col">Statut</th>
							{#if data.permissions.readFinances}
								<th scope="col" class="hidden lg:table-cell">Adhésion</th>
							{/if}
							<th scope="col"><span class="sr-only">Actions</span></th>
						</tr>
					</thead>
					<tbody>
						{#each data.members as member (member.id)}
							<tr>
								<td>
									<a href="/admin/members/{member.id}" class="font-medium text-primary hover:text-primary">
										{member.lastname} {member.firstname}
									</a>
									{#if member.role !== 'member'}
										<span class="badge bg-primary-50 text-primary ml-2">{roleLabels[member.role]}</span>
									{/if}
									{#if member.deletedAt}<span class="badge badge-resigned ml-2">Archivé</span>{/if}
								</td>
								<td class="hidden md:table-cell">
									{#if member.email}
										<a href="mailto:{member.email}" class="text-sm text-primary/70 hover:text-primary">{member.email}</a>
									{/if}
									{#if member.phoneMobile}
										<p class="text-xs text-primary/40">{member.phoneMobile}</p>
									{/if}
								</td>
								<td class="hidden sm:table-cell text-sm text-primary/70">{member.town || '—'}</td>
								<td>
									<span class={statusClass(member.status)}>{statusLabel(member.status)}</span>
								</td>
								{#if data.permissions.readFinances}
								<td class="hidden lg:table-cell">
									{#if member.membershipEndsAt}
										{#if isExpired(member.membershipEndsAt)}
											<span class="text-sm text-red-600 font-medium">Expirée</span>
											<p class="text-xs text-primary/40">{formatDate(member.membershipEndsAt, 'short')}</p>
										{:else if isExpiringSoon(member.membershipEndsAt)}
											<span class="text-sm text-orange-600 font-medium">Expire bientôt</span>
											<p class="text-xs text-primary/40">{formatDate(member.membershipEndsAt, 'short')}</p>
										{:else}
											<span class="text-sm text-primary/70">{formatDate(member.membershipEndsAt, 'short')}</span>
										{/if}
									{:else}
										<span class="text-sm text-primary/40">—</span>
									{/if}
								</td>
								{/if}
								<td class="text-right">
									<a href="/admin/members/{member.id}" class="btn-ghost text-xs px-2 py-1">Voir</a>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>

			<!-- Pagination -->
			{#if data.totalPages > 1}
				<div class="px-4 py-3 border-t border-lavender flex items-center justify-between">
					<p class="text-sm text-primary/60">
						{data.total} membre{data.total > 1 ? 's' : ''} · page {data.page}/{data.totalPages}
					</p>
					<div class="flex gap-2">
						{#if data.page > 1}
							<a
								href="?q={data.search}&status={data.status}&page={data.page - 1}"
								class="btn-outline text-xs px-3 py-1.5"
							>Précédent</a>
						{/if}
						{#if data.page < data.totalPages}
							<a
								href="?q={data.search}&status={data.status}&page={data.page + 1}"
								class="btn-outline text-xs px-3 py-1.5"
							>Suivant</a>
						{/if}
					</div>
				</div>
			{/if}
		{:else}
			<div class="px-6 py-12 text-center">
				<svg class="w-12 h-12 mx-auto text-primary/30 mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
					<path stroke-linecap="round" stroke-linejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
				</svg>
				<p class="text-primary/60 font-medium">Aucun membre trouvé</p>
				<p class="text-sm text-primary/40 mt-1">
					{#if data.search || data.status}
						Essayez de modifier vos filtres.
					{:else}
						Commencez par ajouter un membre.
					{/if}
				</p>
			</div>
		{/if}
	</div>
</div>
