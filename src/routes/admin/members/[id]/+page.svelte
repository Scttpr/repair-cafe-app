<script lang="ts">
	import { formatCurrency, formatDate, formatNumber } from '$lib/format';
	import { MEMBER_ROLE_LABELS, attendanceRoleLabel } from '$lib/constants';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const { member, memberships, repairs, attendances, donations, totals, membershipEnd, validDonationsCount } =
		$derived(data);

	const statusLabels: Record<string, { label: string; class: string }> = {
		active: { label: 'Actif', class: 'badge-active' },
		draft: { label: 'Brouillon', class: 'badge-draft' },
		resigned: { label: 'Résilié', class: 'badge-resigned' }
	};

	const roleLabels = MEMBER_ROLE_LABELS;

	const resultLabels: Record<string, { label: string; class: string }> = {
		repaired: { label: 'Réparé', class: 'badge-active' },
		unrepairable: { label: 'Irréparable', class: 'badge-resigned' },
		in_progress: { label: 'En cours', class: 'badge bg-primary-100 text-primary' },
		abandoned: { label: 'Abandonné', class: 'badge-draft' },
		pending_parts: { label: 'Pièces commandées', class: 'badge bg-accent-100 text-accent-700' }
	};

	const civilityLabels: Record<string, string> = { mr: 'M.', mme: 'Mme', mlle: 'Mlle' };

	function statusLabel(status: string): string {
		return statusLabels[status]?.label ?? status;
	}

	function statusClass(status: string): string {
		return statusLabels[status]?.class ?? 'badge-draft';
	}

	function resultLabel(result: string): string {
		return resultLabels[result]?.label ?? result;
	}

	function resultClass(result: string): string {
		return resultLabels[result]?.class ?? 'badge-draft';
	}

	let activeTab = $state<'info' | 'memberships' | 'repairs' | 'attendance' | 'donations'>('info');
</script>

<svelte:head>
	<title>{member.firstname} {member.lastname} — Repair Café</title>
</svelte:head>

<div class="space-y-6">
	<!-- En-tête -->
	<div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
		<div class="flex items-start gap-4">
			<a href="/admin/members" class="btn-ghost px-2 mt-1" aria-label="Retour à la liste">
				<svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
					<path stroke-linecap="round" stroke-linejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
				</svg>
			</a>
			<div>
				<div class="flex items-center gap-3">
					<h1 class="text-2xl font-black text-primary">
						{civilityLabels[member.civility || ''] || ''} {member.firstname} {member.lastname}
					</h1>
					<span class={statusClass(member.status)}>{statusLabel(member.status)}</span>
					{#if member.deletedAt}<span class="badge badge-resigned">Archivé</span>{/if}
					{#if member.role !== 'member'}
						<span class="badge bg-primary-50 text-primary">{roleLabels[member.role]}</span>
					{/if}
				</div>
				<p class="text-sm text-primary/60 mt-1">
					Membre depuis le {formatDate(member.createdAt?.toISOString())}
					{#if membershipEnd}
						· Adhésion jusqu'au {formatDate(membershipEnd)}
					{/if}
				</p>
			</div>
		</div>
		<div class="flex gap-2">
			<a href="/admin/memberships/new?member={member.id}" class="btn-outline text-sm">
				+ Cotisation
			</a>
			<a href="/admin/members/{member.id}/edit" class="btn-primary text-sm">Modifier</a>
		</div>
	</div>

	<!-- Stats rapides -->
	<div class="grid grid-cols-2 sm:grid-cols-4 gap-4">
		<div class="card p-4 text-center">
			<p class="text-2xl font-black text-primary">{memberships.length}</p>
			<p class="text-xs text-primary/60">Cotisation{memberships.length > 1 ? 's' : ''}</p>
			<p class="text-sm font-bold text-primary mt-1">{formatCurrency(totals.memberships)}</p>
		</div>
		<div class="card p-4 text-center">
			<p class="text-2xl font-black text-primary">{repairs.length}</p>
			<p class="text-xs text-primary/60">Réparation{repairs.length > 1 ? 's' : ''}</p>
			<p class="text-sm font-medium text-accent mt-1">{formatNumber(totals.weight, 1)} kg évités</p>
		</div>
		<div class="card p-4 text-center">
			<p class="text-2xl font-black text-primary">{attendances.length}</p>
			<p class="text-xs text-primary/60">Séance{attendances.length > 1 ? 's' : ''}</p>
		</div>
		<div class="card p-4 text-center">
			<p class="text-2xl font-black text-primary">{validDonationsCount}</p>
			<p class="text-xs text-primary/60">Don{validDonationsCount > 1 ? 's' : ''}</p>
			<p class="text-sm font-medium text-red-500 mt-1">{formatCurrency(totals.donations)}</p>
		</div>
	</div>

	<!-- Onglets -->
	<div class="border-b border-lavender">
		<nav class="flex gap-1 -mb-px" aria-label="Onglets">
			{#each [
				{ id: 'info', label: 'Informations' },
				{ id: 'memberships', label: `Cotisations (${memberships.length})` },
				{ id: 'repairs', label: `Réparations (${repairs.length})` },
				{ id: 'attendance', label: `Participations (${attendances.length})` },
				{ id: 'donations', label: `Dons (${donations.length})` }
			] as tab}
				<button
					type="button"
					class="px-4 py-2.5 text-sm font-medium border-b-2 transition-colors {activeTab === tab.id
						? 'border-primary text-primary'
						: 'border-transparent text-primary/60 hover:text-primary hover:border-lavender'}"
					onclick={() => (activeTab = tab.id as typeof activeTab)}
					aria-current={activeTab === tab.id ? 'page' : undefined}
				>
					{tab.label}
				</button>
			{/each}
		</nav>
	</div>

	<!-- Contenu des onglets -->
	{#if activeTab === 'info'}
		<div class="grid grid-cols-1 md:grid-cols-2 gap-6">
			<!-- Contact -->
			<section class="card p-6">
				<h2 class="font-black text-primary mb-4">Contact</h2>
				<dl class="space-y-3 text-sm">
					{#if member.email}
						<div class="flex gap-3">
							<dt class="text-primary/60 w-24 shrink-0">Email</dt>
							<dd><a href="mailto:{member.email}" class="text-primary hover:underline">{member.email}</a></dd>
						</div>
					{/if}
					{#if member.phoneMobile}
						<div class="flex gap-3">
							<dt class="text-primary/60 w-24 shrink-0">Mobile</dt>
							<dd><a href="tel:{member.phoneMobile}" class="text-primary hover:underline">{member.phoneMobile}</a></dd>
						</div>
					{/if}
					{#if member.phonePerso}
						<div class="flex gap-3">
							<dt class="text-primary/60 w-24 shrink-0">Fixe</dt>
							<dd>{member.phonePerso}</dd>
						</div>
					{/if}
					{#if member.address || member.town}
						<div class="flex gap-3">
							<dt class="text-primary/60 w-24 shrink-0">Adresse</dt>
							<dd class="text-primary">
								{#if member.address}<p>{member.address}</p>{/if}
								{#if member.zip || member.town}<p>{member.zip} {member.town}</p>{/if}
							</dd>
						</div>
					{/if}
				</dl>
			</section>

			<!-- Préférences -->
			<section class="card p-6">
				<h2 class="font-black text-primary mb-4">Préférences & Consentements</h2>
				<dl class="space-y-3 text-sm">
					<div class="flex gap-3">
						<dt class="text-primary/60 w-32 shrink-0">Email</dt>
						<dd>
							{#if member.consentEmail}
								<span class="text-green-600">✓ Consentement donné</span>
							{:else}
								<span class="text-primary/40">Non renseigné</span>
							{/if}
						</dd>
					</div>
					<div class="flex gap-3">
						<dt class="text-primary/60 w-32 shrink-0">SMS</dt>
						<dd>
							{#if member.consentSms}
								<span class="text-green-600">✓ Consentement donné</span>
							{:else}
								<span class="text-primary/40">Non renseigné</span>
							{/if}
						</dd>
					</div>
					{#if member.provenance}
						<div class="flex gap-3">
							<dt class="text-primary/60 w-32 shrink-0">Provenance</dt>
							<dd class="text-primary">{member.provenance}</dd>
						</div>
					{/if}
					{#if member.secteurGeo}
						<div class="flex gap-3">
							<dt class="text-primary/60 w-32 shrink-0">Secteur</dt>
							<dd class="text-primary">{member.secteurGeo}</dd>
						</div>
					{/if}
				</dl>
			</section>

			<!-- Notes -->
			{#if member.notes}
				<section class="card p-6 md:col-span-2">
					<h2 class="font-black text-primary mb-4">Notes</h2>
					<p class="text-sm text-primary whitespace-pre-wrap">{member.notes}</p>
				</section>
			{/if}
		</div>

	{:else if activeTab === 'memberships'}
		<section class="card overflow-hidden">
			<div class="px-6 py-4 border-b border-lavender flex items-center justify-between">
				<h2 class="text-xl font-black text-primary">Historique des cotisations</h2>
				<a href="/admin/memberships/new?member={member.id}" class="btn-primary text-sm">+ Ajouter</a>
			</div>
			{#if memberships.length > 0}
				<table class="table">
					<thead>
						<tr>
							<th>Période</th>
							<th>Montant</th>
							<th class="hidden sm:table-cell">Libellé</th>
							<th class="hidden md:table-cell">Paiement</th>
							<th><span class="sr-only">Actions</span></th>
						</tr>
					</thead>
					<tbody>
						{#each memberships as m}
							<tr>
								<td class="font-medium">{formatDate(m.startDate)} → {formatDate(m.endDate)}</td>
								<td>{formatCurrency(m.amount)}</td>
								<td class="hidden sm:table-cell text-primary/60">{m.label || '—'}</td>
								<td class="hidden md:table-cell text-primary/60">{m.paymentDate ? formatDate(m.paymentDate) : '—'}</td>
								<td class="text-right"><a href="/admin/memberships/{m.id}" class="text-sm text-primary hover:underline">Modifier</a></td>
							</tr>
						{/each}
					</tbody>
				</table>
			{:else}
				<p class="px-6 py-8 text-center text-sm text-primary/40">Aucune cotisation enregistrée.</p>
			{/if}
		</section>

	{:else if activeTab === 'repairs'}
		<section class="card overflow-hidden">
			<div class="px-6 py-4 border-b border-lavender">
				<h2 class="text-xl font-black text-primary">Réparations</h2>
				<p class="text-xs text-primary/60 mt-1">{formatNumber(totals.weight, 1)} kg d'objets · {formatNumber(totals.co2, 1)} kg CO₂ évité</p>
			</div>
			{#if repairs.length > 0}
				<ul class="divide-y divide-lavender">
					{#each repairs as repair}
						<li class="px-6 py-4">
							<div class="flex items-start justify-between gap-4">
								<div>
									<p class="font-medium text-primary">{repair.objectDescription}</p>
									<p class="text-xs text-primary/40 mt-0.5">
										{#if repair.sessionDate}{formatDate(repair.sessionDate)}{/if}
										{#if repair.category}· {repair.category}{/if}
										{#if repair.weightKg}· {formatNumber(repair.weightKg, 1)} kg{/if}
									</p>
								</div>
								{#if repair.result}
									{@const r = resultLabels[repair.result]}
									<span class={r.class}>{r.label}</span>
								{/if}
							</div>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="px-6 py-8 text-center text-sm text-primary/40">Aucune réparation enregistrée.</p>
			{/if}
		</section>

	{:else if activeTab === 'attendance'}
		<section class="card overflow-hidden">
			<div class="px-6 py-4 border-b border-lavender">
				<h2 class="text-xl font-black text-primary">Participations aux séances</h2>
			</div>
			{#if attendances.length > 0}
				<table class="table">
					<thead>
						<tr><th>Date</th><th>Rôle</th><th class="hidden sm:table-cell">Lieu</th></tr>
					</thead>
					<tbody>
						{#each attendances as a}
							<tr>
								<td class="font-medium">{formatDate(a.sessionDate)}</td>
								<td>{attendanceRoleLabel(a.role) || '—'}</td>
								<td class="hidden sm:table-cell text-primary/60">{a.sessionLocation || '—'}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{:else}
				<p class="px-6 py-8 text-center text-sm text-primary/40">Aucune participation enregistrée.</p>
			{/if}
		</section>

	{:else if activeTab === 'donations'}
		<section class="card overflow-hidden">
			<div class="px-6 py-4 border-b border-lavender flex items-center justify-between">
				<h2 class="text-xl font-black text-primary">Dons</h2>
				<a href="/admin/donations/new?member={member.id}" class="btn-primary text-sm">+ Ajouter</a>
			</div>
			{#if donations.length > 0}
				<table class="table">
					<thead>
						<tr>
							<th>Date</th>
							<th>Montant</th>
							<th class="hidden sm:table-cell">Reçu fiscal</th>
							<th><span class="sr-only">Actions</span></th>
						</tr>
					</thead>
					<tbody>
						{#each donations as d}
							<tr>
								<td class="font-medium">{formatDate(d.donationDate)}</td>
								<td class={d.cancelledAt ? 'line-through text-primary/40' : ''}>{formatCurrency(d.amount)}</td>
								<td class="hidden sm:table-cell">
									{#if d.cancelledAt}
										<a href="/admin/donations/{d.id}" class="badge badge-draft">Reçu annulé</a>
									{:else if d.cerfaNumber}
										<span class="text-green-600 text-sm">N° {d.cerfaNumber}</span>
									{:else}
										<span class="text-primary/40 text-sm">Non généré</span>
									{/if}
								</td>
								<td class="text-right"><a href="/admin/donations/{d.id}" class="text-sm text-primary hover:underline">Voir</a></td>
							</tr>
						{/each}
					</tbody>
				</table>
			{:else}
				<p class="px-6 py-8 text-center text-sm text-primary/40">Aucun don enregistré.</p>
			{/if}
		</section>
	{/if}
</div>
