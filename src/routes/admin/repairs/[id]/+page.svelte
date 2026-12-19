<script lang="ts">
	import { enhance } from '$app/forms';
	import { formatDate } from '$lib/format';
	import { categoryLabel, MEMBER_ROLE_LABELS, REPAIR_CATEGORIES } from '$lib/constants';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const repair = $derived(data.repair);
	const repairers = $derived(data.repairers);

	let loading = $state(false);
	// État du formulaire d'attribution initialisé depuis la réparation :
	// capture intentionnelle (champs éditables).
	// svelte-ignore state_referenced_locally
	let selectedRepairerId = $state<string>(repair.repairerMemberId?.toString() ?? '');
	// svelte-ignore state_referenced_locally
	let customRepairerName = $state<string>(
		repair.repairerMemberId ? '' : (repair.repairerName ?? '')
	);

	const resultLabels: Record<string, { label: string; class: string }> = {
		repaired: { label: 'Réparé', class: 'badge-active' },
		unrepairable: { label: 'Irréparable', class: 'badge-resigned' },
		in_progress: { label: 'En cours', class: 'badge bg-primary-100 text-primary' },
		abandoned: { label: 'Abandonné', class: 'badge-draft' },
		pending_parts: { label: 'Pièces cmd', class: 'badge bg-accent-100 text-accent-700' }
	};

	const roleLabels = MEMBER_ROLE_LABELS;
	const categories = REPAIR_CATEGORIES;
	let updateLoading = $state(false);
	// svelte-ignore state_referenced_locally
	let selectedEditSessionId = $state(repair.sessionId?.toString() ?? '');
	const availableEditTables = $derived(
		data.tables.filter((table) => table.sessionId === Number(selectedEditSessionId))
	);
	const editValues = $derived(
		((form ?? {}) as { values?: Record<string, unknown> }).values ?? {}
	);
	const editField = (key: string, fallback: string | number | null = ''): string => {
		if (key in editValues) return String(editValues[key] ?? '');
		return fallback === null ? '' : String(fallback);
	};
</script>

<svelte:head>
	<title>Fiche objet #{repair.id} — Repair Café</title>
</svelte:head>

<div class="max-w-3xl mx-auto space-y-6">
	<!-- Retour -->
	<div class="flex items-center gap-4">
		<a href="/admin/repairs" class="btn-ghost px-2" aria-label="Retour aux réparations">
			<svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
				<path stroke-linecap="round" stroke-linejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
			</svg>
		</a>
		<div>
			<h1 class="text-2xl font-black text-primary">Fiche objet #{repair.id}</h1>
			{#if repair.sessionId}
				<a
					href="/admin/sessions/{repair.sessionId}"
					class="text-sm text-primary/60 hover:text-primary"
				>
					Séance du {formatDate(repair.sessionDate, 'full')}
				</a>
			{/if}
		</div>
	</div>

	{#if form?.success}
		<div
			class="rounded-lg bg-green-50 border border-green-200 px-4 py-3 text-sm text-green-800"
			role="status"
		>
			{form.updated
				? 'Fiche réparation mise à jour.'
				: 'Réparateur attribué avec succès. Le visiteur peut être orienté vers sa table.'}
		</div>
	{/if}

	{#if form?.error}
		<div
			class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700"
			role="alert"
		>
			{form.error}
		</div>
	{/if}

	<!-- Détails de la fiche objet -->
	<div class="card p-6 space-y-4">
		<div class="flex items-start justify-between gap-4">
			<div>
				<h2 class="text-lg font-black text-primary">{repair.objectDescription}</h2>
				{#if repair.category}
					<p class="text-sm text-primary/60 mt-1">
						{categoryLabel(repair.category) || repair.category}
					</p>
				{/if}
			</div>
			{#if repair.result}
				{@const r = resultLabels[repair.result]}
				<span class={r.class}>{r.label}</span>
			{:else}
				<span class="badge bg-primary-100 text-primary">En cours</span>
			{/if}
		</div>

		{#if repair.breakageDescription}
			<div class="rounded-lg bg-lavender-light px-4 py-3">
				<p class="text-xs font-bold text-primary/50 uppercase tracking-wider mb-1">
					Panne déclarée
				</p>
				<p class="text-sm text-primary">{repair.breakageDescription}</p>
			</div>
		{/if}

		<div class="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-lavender">
			<div>
				<p class="text-xs font-bold text-primary/50 uppercase tracking-wider mb-1">Visiteur</p>
				{#if repair.memberId}
					<a
						href="/admin/members/{repair.memberId}"
						class="text-sm font-medium text-primary hover:text-accent"
					>
						{repair.memberFirstname}
						{repair.memberLastname}
					</a>
					{#if repair.memberEmail}
						<p class="text-xs text-primary/50">{repair.memberEmail}</p>
					{/if}
				{:else}
					<p class="text-sm text-primary/40">Non identifié</p>
				{/if}
			</div>
			<div>
				<p class="text-xs font-bold text-primary/50 uppercase tracking-wider mb-1">Séance</p>
				{#if repair.sessionId}
					<a
						href="/admin/sessions/{repair.sessionId}"
						class="text-sm font-medium text-primary hover:text-accent"
					>
						{formatDate(repair.sessionDate, 'full')}
					</a>
					{#if repair.sessionLocation}
						<p class="text-xs text-primary/50">{repair.sessionLocation}</p>
					{/if}
				{:else}
					<p class="text-sm text-primary/40">Aucune séance liée</p>
				{/if}
			</div>
		</div>

		{#if repair.notes}
			<div class="pt-2 border-t border-lavender">
				<p class="text-xs font-bold text-primary/50 uppercase tracking-wider mb-1">Notes</p>
				<p class="text-sm text-primary/70 whitespace-pre-wrap">{repair.notes}</p>
			</div>
		{/if}
	</div>

	{#if data.permissions.recordRepairs}
		<section class="card p-6 space-y-4">
			<h2 class="text-lg font-black text-primary">Modifier la fiche</h2>
			<form
				method="POST"
				action="?/update"
				use:enhance={() => {
					updateLoading = true;
					return async ({ update }) => {
						await update();
						updateLoading = false;
					};
				}}
				class="space-y-4"
			>
				<div>
					<label for="edit-object" class="label">Objet</label>
					<input id="edit-object" name="objectDescription" required class="input" value={editField('objectDescription', repair.objectDescription)} />
				</div>
				<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
					<div>
						<label for="edit-category" class="label">Catégorie</label>
						<select id="edit-category" name="category" class="input" value={editField('category', repair.category)}>
							<option value="">—</option>
							{#each categories as category}<option value={category.value}>{category.label}</option>{/each}
						</select>
					</div>
					<div>
						<label for="edit-member" class="label">Visiteur / membre</label>
						<select id="edit-member" name="memberId" class="input" value={editField('memberId', repair.memberId)}>
							<option value="">— Non identifié —</option>
							{#each data.members as member}<option value={member.id}>{member.lastname} {member.firstname}</option>{/each}
						</select>
					</div>
					<div>
						<label for="edit-session" class="label">Séance</label>
						<select id="edit-session" name="sessionId" class="input" bind:value={selectedEditSessionId}>
							<option value="">— Hors séance —</option>
							{#each data.sessions as session}<option value={session.id}>{formatDate(session.date)} — {session.location || 'Lieu à définir'}</option>{/each}
						</select>
					</div>
					<div>
						<label for="edit-table" class="label">Table</label>
						<select id="edit-table" name="tableId" class="input" value={editField('tableId', repair.tableId)} disabled={!selectedEditSessionId}>
							<option value="">— Sans table —</option>
							{#each availableEditTables as table}<option value={table.id}>{table.name}</option>{/each}
						</select>
					</div>
					<div>
						<label for="edit-result" class="label">Résultat</label>
						<select id="edit-result" name="result" class="input" value={editField('result', repair.result)}>
							<option value="">— Non défini —</option>
							{#each Object.entries(resultLabels) as [value, label]}<option value={value}>{label.label}</option>{/each}
						</select>
					</div>
					<div>
						<label for="edit-repairer" class="label">Réparateur (nom libre)</label>
						<input id="edit-repairer" name="repairerName" class="input" value={editField('repairerName', repair.repairerName)} />
					</div>
					<div>
						<label for="edit-weight" class="label">Poids (kg)</label>
						<input type="number" id="edit-weight" name="weightKg" min="0.01" step="0.01" class="input" value={editField('weightKg', repair.weightKg)} />
					</div>
					<div>
						<label for="edit-co2" class="label">CO₂ évité (kg)</label>
						<input type="number" id="edit-co2" name="co2SavedKg" min="0" step="0.01" class="input" value={editField('co2SavedKg', repair.co2SavedKg)} />
						<p class="text-xs text-primary/50 mt-1">Si vide : poids × {data.co2Factor}.</p>
					</div>
				</div>
				<div>
					<label for="edit-breakage" class="label">Panne déclarée</label>
					<textarea id="edit-breakage" name="breakageDescription" rows="2" class="input">{editField('breakageDescription', repair.breakageDescription)}</textarea>
				</div>
				<div>
					<label for="edit-resolution" class="label">Résolution / réparations effectuées</label>
					<textarea id="edit-resolution" name="resolutionNotes" rows="3" class="input">{editField('resolutionNotes', repair.resolutionNotes)}</textarea>
				</div>
				<div>
					<label for="edit-notes" class="label">Notes</label>
					<textarea id="edit-notes" name="notes" rows="2" class="input">{editField('notes', repair.notes)}</textarea>
				</div>
				<button type="submit" class="btn-primary w-full" disabled={updateLoading}>{updateLoading ? 'Enregistrement...' : 'Enregistrer les modifications'}</button>
			</form>
		</section>
	{/if}

	<!-- Attribution à une table (réparateur) -->
	<div class="card p-6 space-y-4 border-accent/30">
		<div>
			<h2 class="text-lg font-black text-primary">Attribution à une table</h2>
			<p class="text-sm text-primary/60 mt-1">
				Assignez cette fiche à un réparateur pour orienter le visiteur vers la bonne table.
			</p>
		</div>

		{#if repair.repairerName}
			<div class="rounded-lg bg-green-50 border border-green-200 px-4 py-3">
				<p class="text-xs font-bold text-green-700 uppercase tracking-wider mb-1">
					Table actuelle
				</p>
				<p class="text-sm font-medium text-green-900">{repair.repairerName}</p>
			</div>
		{/if}

		{#if data.permissions.recordRepairs}
			<form
				method="POST"
				action="?/assign"
			use:enhance={() => {
				loading = true;
				return async ({ update }) => {
					await update();
					loading = false;
				};
			}}
			class="space-y-4"
		>
			<div>
				<label for="repairerMemberId" class="label">Réparateur (membre)</label>
				<select
					id="repairerMemberId"
					name="repairerMemberId"
					class="input"
					bind:value={selectedRepairerId}
					onchange={() => (customRepairerName = '')}
				>
					<option value="">— Choisir un réparateur —</option>
					{#each repairers as r (r.id)}
						<option value={r.id}>
							{r.lastname}
							{r.firstname} · {roleLabels[r.role] ?? r.role}
						</option>
					{/each}
				</select>
			</div>

			<div class="flex items-center gap-3">
				<div class="flex-1 border-t border-lavender"></div>
				<span class="text-xs text-primary/40 font-bold uppercase">ou</span>
				<div class="flex-1 border-t border-lavender"></div>
			</div>

			<div>
				<label for="repairerName" class="label">Nom libre (si non membre)</label>
				<input
					type="text"
					id="repairerName"
					name="repairerName"
					class="input"
					placeholder="Ex: Jean (table vélo)"
					bind:value={customRepairerName}
					oninput={() => (selectedRepairerId = '')}
				/>
			</div>

			<button type="submit" class="btn-accent w-full text-base py-3" disabled={loading}>
				{loading
					? 'Attribution...'
					: repair.repairerName
						? 'Modifier l\'attribution'
						: 'Attribuer à cette table'}
			</button>
			</form>
		{/if}
	</div>
</div>
