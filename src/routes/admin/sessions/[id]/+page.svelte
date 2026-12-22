<script lang="ts">
	import { enhance } from '$app/forms';
	import { formatDate, formatNumber, formatTimeRange } from '$lib/format';
	import { ATTENDANCE_ROLES, REPAIR_CATEGORIES, attendanceRoleLabel } from '$lib/constants';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	// $derived pour réagir aux changements de data (après action)
	const session = $derived(data.session);
	const repairs = $derived(data.repairs);
	// Bénévoles de la permanence d'un côté, visiteurs validés à l'accueil de l'autre
	const attendances = $derived(data.attendances.filter((a) => a.role !== 'visiteur'));
	const visitors = $derived(data.attendances.filter((a) => a.role === 'visiteur'));
	const volunteerRoles = ATTENDANCE_ROLES.filter((r) => r.group === 'benevole');
	const tables = $derived(data.tables);
	const activeMembers = $derived(data.activeMembers);
	const stats = $derived(data.stats);

	let repairFormOpen = $state(false);
	let attendanceFormOpen = $state(false);
	let tableFormOpen = $state(false);
	let defaultTablesCount = $state(4);
	let sessionFormOpen = $state(false);
	let confirmSessionDelete = $state(false);
	let loading = $state(false);

	const resultLabels: Record<string, { label: string; class: string }> = {
		repaired: { label: 'Réparé', class: 'badge-active' },
		unrepairable: { label: 'Irréparable', class: 'badge-resigned' },
		in_progress: { label: 'En cours', class: 'badge bg-primary-100 text-primary' },
		abandoned: { label: 'Abandonné', class: 'badge-draft' },
		pending_parts: { label: 'Pièces cmd', class: 'badge bg-accent-100 text-accent-700' }
	};

	const tableRoleLabels: Record<string, { label: string; class: string }> = {
		responsable: { label: 'Responsable', class: 'badge-active' },
		secondaire: { label: 'Secondaire', class: 'badge bg-primary-100 text-primary' },
		formation: { label: 'En formation', class: 'badge bg-accent-100 text-accent-700' }
	};

	const categories = REPAIR_CATEGORIES;

	// Membres déjà présents (pour filtrer le select)
	const attendeeIds = $derived(new Set(data.attendances.map((a) => a.memberId)));
	const availableMembers = $derived(activeMembers.filter((m) => !attendeeIds.has(m.id)));

	// Helper: saada les réparations d'une table
	function repairsForTable(tableId: number) {
		return repairs.filter((r) => r.tableId === tableId);
	}

	// Helper: saada les participants d'une table
	function attendancesForTable(tableId: number) {
		return attendances.filter((a) => a.tableId === tableId);
	}

	// Helper: participants non assignés à une table
	const unassignedAttendances = $derived(attendances.filter((a) => !a.tableId));
	// Helper: réparations non assignées à une table
	const unassignedRepairs = $derived(repairs.filter((r) => !r.tableId));
</script>

<svelte:head>
	<title>Séance du {formatDate(session.date, 'full')} — Repair Café</title>
</svelte:head>

<div class="space-y-6">
	<!-- En-tête séance -->
	<div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
		<div class="flex items-start gap-4">
			<a href="/admin/sessions" class="btn-ghost px-2 mt-1" aria-label="Retour">
				<svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
					<path stroke-linecap="round" stroke-linejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
				</svg>
			</a>
			<div>
				<h1 class="text-2xl font-black text-primary">{formatDate(session.date, 'full')}</h1>
				<p class="text-sm text-primary/60 mt-1">
					{formatTimeRange(session.startTime, session.endTime)} · {session.location}
				</p>
				{#if session.label}<p class="text-sm text-primary mt-1">{session.label}</p>{/if}
			</div>
		</div>
		<div class="flex gap-2">
			<button type="button" class="btn-outline text-sm" onclick={() => (sessionFormOpen = !sessionFormOpen)}>
				{sessionFormOpen ? 'Fermer' : 'Modifier'}
			</button>
			<button type="button" class="btn-danger text-sm" onclick={() => (confirmSessionDelete = true)}>Supprimer</button>
		</div>
	</div>

	{#if form?.error}<div class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700" role="alert">{form.error}</div>{/if}
	{#if form?.updated}<div class="rounded-lg bg-green-50 border border-green-200 px-4 py-3 text-sm text-green-800" role="status">Séance mise à jour.</div>{/if}

	{#if sessionFormOpen}
		<form method="POST" action="?/update" use:enhance class="card p-6 space-y-4">
			<h2 class="text-xl font-black text-primary">Modifier la séance</h2>
			<div>
				<label for="session-date" class="label">Date</label>
				<input type="date" id="session-date" name="date" required class="input" value={session.date} />
			</div>
			<div class="grid grid-cols-2 gap-4">
				<div><label for="session-start" class="label">Début</label><input type="time" id="session-start" name="startTime" class="input" value={session.startTime ?? ''} /></div>
				<div><label for="session-end" class="label">Fin</label><input type="time" id="session-end" name="endTime" class="input" value={session.endTime ?? ''} /></div>
			</div>
			<div><label for="session-location" class="label">Lieu</label><input id="session-location" name="location" class="input" value={session.location ?? ''} /></div>
			<div><label for="session-label" class="label">Intitulé</label><input id="session-label" name="label" class="input" value={session.label ?? ''} /></div>
			<div><label for="session-notes" class="label">Notes</label><textarea id="session-notes" name="notes" rows="3" class="input">{session.notes ?? ''}</textarea></div>
			<button type="submit" class="btn-primary">Enregistrer la séance</button>
		</form>
	{/if}

	{#if confirmSessionDelete}
		<form method="POST" action="?/delete" use:enhance class="card border-red-200 p-6 space-y-3">
			<p class="text-sm text-red-700">Supprimer cette séance vide ? Toute séance avec réparations ou participations est protégée.</p>
			<div class="flex gap-2">
				<button type="submit" class="btn-danger">Confirmer la suppression</button>
				<button type="button" class="btn-outline" onclick={() => (confirmSessionDelete = false)}>Annuler</button>
			</div>
		</form>
	{/if}

	<!-- Stats de la séance -->
	<div class="grid grid-cols-2 sm:grid-cols-4 gap-4">
		<div class="card p-4 text-center">
			<p class="text-2xl font-black text-primary">{stats.repairsCount}</p>
			<p class="text-xs text-primary/60">objet{stats.repairsCount > 1 ? 's' : ''}</p>
		</div>
		<div class="card p-4 text-center">
			<p class="text-2xl font-black text-green-600">{stats.repairedCount}</p>
			<p class="text-xs text-primary/60">réparé{stats.repairedCount > 1 ? 's' : ''}</p>
		</div>
		<div class="card p-4 text-center">
			<p class="text-2xl font-black text-primary">{formatNumber(stats.totalWeight, 1)}</p>
			<p class="text-xs text-primary/60">kg évités</p>
		</div>
		<div class="card p-4 text-center">
			<p class="text-2xl font-black text-green-600">{formatNumber(stats.totalCo2, 1)}</p>
			<p class="text-xs text-primary/60">kg CO₂ évité</p>
		</div>
	</div>

	<!-- Tables de la séance -->
	<div class="space-y-4">
		<div class="flex items-center justify-between">
			<h2 class="text-xl font-black text-primary">Tables / Postes</h2>
			<button type="button" class="btn-outline text-sm" onclick={() => (tableFormOpen = !tableFormOpen)}>
				{tableFormOpen ? 'Fermer' : '+ Nouvelle table'}
			</button>
		</div>

		{#if tableFormOpen}
			<form
				method="POST"
				action="?/addTable"
				use:enhance={() => {
					loading = true;
					return async ({ update, result }) => {
						await update();
						loading = false;
						if (result.type === 'success') tableFormOpen = false;
					};
				}}
				class="card p-4 space-y-3 border-primary/20 bg-primary-50/30"
			>
				{#if form?.error}
					<p class="text-sm text-red-600" role="alert">{form.error}</p>
				{/if}
				<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
					<div>
						<label for="tableName" class="label">Nom de la table <span class="text-red-500">*</span></label>
						<input
							type="text"
							id="tableName"
							name="name"
							required
							class="input"
							placeholder="Ex: Table 1, Table vélo, Accueil..."
						/>
					</div>
					<div>
						<label for="tableNotes" class="label">Notes</label>
						<input
							type="text"
							id="tableNotes"
							name="notes"
							class="input"
							placeholder="Ex: Spécialité, équipement..."
						/>
					</div>
				</div>
				<div class="flex justify-end gap-2">
					<button type="button" class="btn-ghost text-sm" onclick={() => (tableFormOpen = false)}>Annuler</button>
					<button type="submit" class="btn-primary text-sm" disabled={loading}>
						{loading ? 'Création...' : 'Créer la table'}
					</button>
				</div>
			</form>
		{/if}

		<form method="POST" action="?/createDefaultTables" use:enhance class="flex flex-wrap items-end gap-2">
			<div>
				<label for="defaultTablesCount" class="label text-xs">Créer des tables numérotées</label>
				<input
					type="number"
					id="defaultTablesCount"
					name="count"
					min="1"
					max="30"
					required
					class="input w-24"
					bind:value={defaultTablesCount}
				/>
			</div>
			<button type="submit" class="btn-outline text-sm">Créer {defaultTablesCount} tables</button>
			<p class="text-xs text-primary/40">Table 1…{defaultTablesCount} ; les noms déjà existants ne sont pas recréés.</p>
		</form>

		{#if tables.length > 0}
			<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
				{#each tables as table (table.id)}
					{@const tableAttendances = attendancesForTable(table.id)}
					{@const tableRepairs = repairsForTable(table.id)}
					<div class="card overflow-hidden border-primary/20">
						<!-- En-tête table -->
						<div class="px-4 py-3 bg-primary-50/50 border-b border-primary/10 flex items-center justify-between gap-2">
							<div class="min-w-0">
								<h3 class="font-black text-primary truncate">{table.name}</h3>
								{#if table.notes}
									<p class="text-xs text-primary/50 truncate">{table.notes}</p>
								{/if}
							</div>
							<form method="POST" action="?/deleteTable" use:enhance>
								<input type="hidden" name="tableId" value={table.id} />
								<button type="submit" class="text-primary/30 hover:text-red-500 p-1 shrink-0" aria-label="Supprimer la table">
									<svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
										<path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
									</svg>
								</button>
							</form>
						</div>

						<!-- Équipe de la table -->
						<div class="px-4 py-3 border-b border-lavender">
							<p class="text-xs font-bold text-primary/50 uppercase tracking-wide mb-2">Équipe</p>
							{#if tableAttendances.length > 0}
								<ul class="space-y-1.5">
									{#each tableAttendances as a (a.id)}
										<li class="flex items-center justify-between gap-2 text-sm">
											<span class="text-primary truncate">
												{a.firstname}
												{a.lastname}
											</span>
											<div class="flex items-center gap-1 shrink-0">
												{#if a.tableRole}
													{@const tr = tableRoleLabels[a.tableRole]}
													<span class={tr.class}>{tr.label}</span>
												{/if}
												<!-- Retirer de la table -->
												<form method="POST" action="?/assignTable" use:enhance class="inline">
													<input type="hidden" name="attendanceId" value={a.id} />
													<input type="hidden" name="tableId" value="" />
													<input type="hidden" name="tableRole" value="" />
													<button type="submit" class="text-primary/30 hover:text-red-500 p-0.5" aria-label="Retirer de la table">
														<svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
															<path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
														</svg>
													</button>
												</form>
											</div>
										</li>
									{/each}
								</ul>
							{:else}
								<p class="text-xs text-primary/40 italic">Personne assignée</p>
							{/if}

							<!-- Assigner un participant à cette table -->
							{#if unassignedAttendances.length > 0}
								<form method="POST" action="?/assignTable" use:enhance class="mt-3 flex gap-2">
									<input type="hidden" name="tableId" value={table.id} />
									<select name="attendanceId" required class="input text-xs py-1 flex-1">
										<option value="">— Assigner —</option>
										{#each unassignedAttendances as a}
											<option value={a.id}>{a.firstname} {a.lastname}</option>
										{/each}
									</select>
									<select name="tableRole" class="input text-xs py-1 w-28">
										<option value="responsable">Resp.</option>
										<option value="secondaire">Second</option>
										<option value="formation">Formation</option>
									</select>
									<button type="submit" class="btn-primary text-xs px-2 py-1 shrink-0">+</button>
								</form>
							{/if}
						</div>

						<!-- Réparations de la table -->
						<div class="px-4 py-3">
							<p class="text-xs font-bold text-primary/50 uppercase tracking-wide mb-2">
								Objets ({tableRepairs.length})
							</p>
							{#if tableRepairs.length > 0}
								<ul class="space-y-1.5">
									{#each tableRepairs as repair (repair.id)}
										<li class="text-sm flex items-start justify-between gap-2">
											<div class="min-w-0">
												<p class="text-primary truncate">{repair.objectDescription}</p>
												{#if repair.memberFirstname}
													<p class="text-xs text-primary/40 truncate">
														{repair.memberFirstname}
														{repair.memberLastname}
													</p>
												{/if}
											</div>
											<div class="flex items-center gap-1 shrink-0">
												{#if repair.result}
													{@const r = resultLabels[repair.result]}
													<span class="{r.class} text-xs">{r.label}</span>
												{/if}
												<!-- Retirer de la table -->
												<form method="POST" action="?/assignRepairToTable" use:enhance class="inline">
													<input type="hidden" name="repairId" value={repair.id} />
													<input type="hidden" name="tableId" value="" />
													<button type="submit" class="text-primary/30 hover:text-red-500 p-0.5" aria-label="Retirer de la table">
														<svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
															<path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
														</svg>
													</button>
												</form>
											</div>
										</li>
									{/each}
								</ul>
							{:else}
								<p class="text-xs text-primary/40 italic">Aucun objet</p>
							{/if}

							<!-- Assigner une réparation à cette table -->
							{#if unassignedRepairs.length > 0}
								<form method="POST" action="?/assignRepairToTable" use:enhance class="mt-3 flex gap-2">
									<input type="hidden" name="tableId" value={table.id} />
									<select name="repairId" required class="input text-xs py-1 flex-1">
										<option value="">— Assigner un objet —</option>
										{#each unassignedRepairs as repair}
											<option value={repair.id}>{repair.objectDescription}</option>
										{/each}
									</select>
									<button type="submit" class="btn-primary text-xs px-2 py-1 shrink-0">+</button>
								</form>
							{/if}
						</div>
					</div>
				{/each}
			</div>
		{:else}
			<div class="card p-6 text-center">
				<p class="text-primary/40 text-sm">Aucune table configurée pour cette séance.</p>
				<button type="button" class="text-primary hover:underline text-sm mt-2" onclick={() => (tableFormOpen = true)}>
					Créer la première table
				</button>
			</div>
		{/if}
	</div>

	<div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
		<!-- Réparations -->
		<div class="lg:col-span-2 space-y-4">
			<div class="flex items-center justify-between">
				<h2 class="text-xl font-black text-primary">Réparations</h2>
				<button type="button" class="btn-accent text-sm" onclick={() => (repairFormOpen = !repairFormOpen)}>
					{repairFormOpen ? 'Fermer' : '+ Nouvelle réparation'}
				</button>
			</div>

			<!-- Formulaire rapide réparation -->
			{#if repairFormOpen}
				<form
					method="POST"
					action="?/addRepair"
					use:enhance={() => {
						loading = true;
						return async ({ update, result }) => {
							await update();
							loading = false;
							if (result.type === 'success') repairFormOpen = false;
						};
					}}
					class="card p-5 space-y-4 border-accent/30 bg-accent-50/30"
				>
					{#if form?.error}
						<p class="text-sm text-red-600" role="alert">{form.error}</p>
					{/if}

					<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
						<div class="sm:col-span-2">
							<label for="objectDescription" class="label">Objet <span class="text-red-500">*</span></label>
							<input
								type="text"
								id="objectDescription"
								name="objectDescription"
								required
								class="input"
								placeholder="Ex: Grille-pain Moulinex, Aspirateur Rowenta..."
							/>
						</div>

						<div>
							<label for="category" class="label">Catégorie</label>
							<select id="category" name="category" class="input">
								<option value="">—</option>
								{#each categories as c}
									<option value={c.value}>{c.label}</option>
								{/each}
							</select>
						</div>

						<div>
							<label for="result" class="label">Résultat</label>
							<select id="result" name="result" class="input">
								<option value="">En cours</option>
								<option value="repaired">Réparé</option>
								<option value="unrepairable">Irréparable</option>
								<option value="pending_parts">Pièces commandées</option>
								<option value="abandoned">Abandonné</option>
							</select>
						</div>

						<div>
							<label for="memberId" class="label">Visiteur (membre)</label>
							<select id="memberId" name="memberId" class="input">
								<option value="">— Non identifié —</option>
								{#each activeMembers as m}
									<option value={m.id}>{m.lastname} {m.firstname}</option>
								{/each}
							</select>
						</div>

						<div>
							<label for="tableId" class="label">Table</label>
							<select id="tableId" name="tableId" class="input">
								<option value="">— Sans table —</option>
								{#each tables as t}
									<option value={t.id}>{t.name}</option>
								{/each}
							</select>
						</div>

						<div>
							<label for="weightKg" class="label">Poids (kg)</label>
							<input type="number" id="weightKg" name="weightKg" min="0" step="0.1" class="input" placeholder="0.0" />
						</div>

						<div class="sm:col-span-2">
							<label for="repairerName" class="label">Réparateur</label>
							<input type="text" id="repairerName" name="repairerName" class="input" placeholder="Nom du bénévole réparateur" />
						</div>

						<div class="sm:col-span-2">
							<label for="notes" class="label">Notes / diagnostic</label>
							<textarea id="notes" name="notes" rows="2" class="input" placeholder="Panne constatée, réparation effectuée, pièces nécessaires..."></textarea>
						</div>
					</div>

					<div class="flex justify-end gap-2">
						<button type="button" class="btn-outline text-sm" onclick={() => (repairFormOpen = false)}>Annuler</button>
						<button type="submit" class="btn-accent text-sm" disabled={loading}>
							{loading ? 'Enregistrement...' : 'Enregistrer'}
						</button>
					</div>
				</form>
			{/if}

			<!-- Liste des réparations -->
			{#if repairs.length > 0}
				<div class="card overflow-hidden">
					<ul class="divide-y divide-lavender">
						{#each repairs as repair (repair.id)}
							<li class="px-5 py-4">
								<div class="flex items-start justify-between gap-3">
									<div class="min-w-0">
										<p class="font-medium text-primary">{repair.objectDescription}</p>
										<p class="text-xs text-primary/40 mt-0.5">
											{#if repair.memberFirstname}
												<a href="/admin/members/{repair.memberId}" class="hover:text-primary">{repair.memberFirstname} {repair.memberLastname}</a> ·
											{/if}
											{#if repair.category}{repair.category} ·{/if}
											{#if repair.tableId}
												{@const t = tables.find((t) => t.id === repair.tableId)}
												{#if t}Table: {t.name} ·{/if}
											{/if}
											{#if repair.repairerName}Réparateur: {repair.repairerName} ·{/if}
											{#if repair.weightKg}{formatNumber(repair.weightKg, 1)} kg{/if}
										</p>
										{#if repair.notes}
											<p class="text-xs text-primary/60 mt-1 line-clamp-2">{repair.notes}</p>
										{/if}
									</div>
									<div class="flex items-center gap-2 shrink-0">
										{#if repair.result}
											{@const r = resultLabels[repair.result]}
											<span class={r.class}>{r.label}</span>
										{:else}
											<span class="badge bg-primary-100 text-primary">En cours</span>
										{/if}
										<form method="POST" action="?/deleteRepair" use:enhance>
											<input type="hidden" name="repairId" value={repair.id} />
											<button type="submit" class="text-primary/30 hover:text-red-500 p-1" aria-label="Supprimer">
												<svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
													<path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
												</svg>
											</button>
										</form>
									</div>
								</div>
							</li>
						{/each}
					</ul>
				</div>
			{:else}
				<div class="card p-8 text-center">
					<p class="text-primary/40 text-sm">Aucune réparation enregistrée pour cette séance.</p>
					<button type="button" class="text-primary hover:underline text-sm mt-2" onclick={() => (repairFormOpen = true)}>
						Ajouter la première réparation
					</button>
				</div>
			{/if}
		</div>

		<!-- Participations (bénévoles) -->
		<div class="space-y-4">
			<div class="flex items-center justify-between">
				<h2 class="text-xl font-black text-primary">Bénévoles présents</h2>
				<button type="button" class="btn-outline text-sm" onclick={() => (attendanceFormOpen = !attendanceFormOpen)}>
					{attendanceFormOpen ? 'Fermer' : '+ Ajouter'}
				</button>
			</div>

			{#if attendanceFormOpen}
				<form
					method="POST"
					action="?/addAttendance"
					use:enhance={() => {
						return async ({ update, result }) => {
							await update();
							if (result.type === 'success') attendanceFormOpen = false;
						};
					}}
					class="card p-4 space-y-3"
				>
					<div>
						<label for="attendanceMemberId" class="label">Membre</label>
						<select id="attendanceMemberId" name="memberId" required class="input">
							<option value="">— Sélectionner —</option>
							{#each availableMembers as m}
								<option value={m.id}>{m.lastname} {m.firstname}</option>
							{/each}
						</select>
					</div>
					<div>
						<label for="attendanceRole" class="label">Rôle</label>
						<select id="attendanceRole" name="role" class="input">
							{#each volunteerRoles as role}
								<option value={role.value}>{role.label}</option>
							{/each}
						</select>
					</div>
					<button type="submit" class="btn-primary w-full text-sm">Ajouter</button>
				</form>
			{/if}

			{#if attendances.length > 0}
				<div class="card overflow-hidden">
					<ul class="divide-y divide-lavender">
						{#each attendances as a (a.id)}
							<li class="px-4 py-3 flex items-center justify-between gap-2">
								<div class="min-w-0">
									<a href="/admin/members/{a.memberId}" class="font-medium text-sm text-primary hover:text-primary truncate block">
										{a.firstname}
										{a.lastname}
									</a>
									<div class="flex items-center gap-1 mt-0.5">
										{#if a.role}<span class="text-xs text-primary/40">{attendanceRoleLabel(a.role)}</span>{/if}
										{#if a.tableId}
											{@const t = tables.find((t) => t.id === a.tableId)}
											{#if t}
												<span class="text-xs text-primary/40">·</span>
												<span class="text-xs text-primary/60">{t.name}</span>
												{#if a.tableRole}
													{@const tr = tableRoleLabels[a.tableRole]}
													<span class="{tr.class} text-xs">{tr.label}</span>
												{/if}
											{/if}
										{/if}
									</div>
								</div>
								<form method="POST" action="?/removeAttendance" use:enhance>
									<input type="hidden" name="attendanceId" value={a.id} />
									<button type="submit" class="text-primary/30 hover:text-red-500 p-1" aria-label="Retirer">
										<svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
											<path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
										</svg>
									</button>
								</form>
							</li>
						{/each}
					</ul>
				</div>
			{:else}
				<p class="text-sm text-primary/40 text-center py-4">Aucun bénévole enregistré.</p>
			{/if}

			<!-- Visiteurs validés à l'accueil -->
			<div class="pt-2">
				<h2 class="text-xl font-black text-primary">Visiteurs ({visitors.length})</h2>
			</div>
			{#if visitors.length > 0}
				<div class="card overflow-hidden">
					<ul class="divide-y divide-lavender">
						{#each visitors as v (v.id)}
							{@const t = tables.find((t) => t.id === v.tableId)}
							<li class="px-4 py-3 flex items-center justify-between gap-2">
								<div class="min-w-0">
									<a href="/admin/members/{v.memberId}" class="font-medium text-sm text-primary truncate block">
										{v.firstname} {v.lastname}
									</a>
									<p class="text-xs text-primary/60 mt-0.5">{t ? t.name : 'Sans table'}</p>
								</div>
								<form method="POST" action="?/removeAttendance" use:enhance>
									<input type="hidden" name="attendanceId" value={v.id} />
									<button type="submit" class="text-primary/30 hover:text-red-500 p-1" aria-label="Retirer">
										<svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
											<path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
										</svg>
									</button>
								</form>
							</li>
						{/each}
					</ul>
				</div>
			{:else}
				<p class="text-sm text-primary/40 text-center py-4">Aucun visiteur validé à l'accueil.</p>
			{/if}

			{#if session.notes}
				<div class="card p-4">
					<h3 class="font-black text-primary mb-2">Notes de la séance</h3>
					<p class="text-sm text-primary/70 whitespace-pre-wrap">{session.notes}</p>
				</div>
			{/if}
		</div>
	</div>
</div>
