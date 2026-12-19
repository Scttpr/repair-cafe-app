<script lang="ts">
	import { enhance } from '$app/forms';
	import { formatDate, formatTimeRange } from '$lib/format';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const training = $derived(data.training);
	let loading = $state(false);
	let editOpen = $state(false);
	let confirmDelete = $state(false);

	const percent = $derived(
		training.maxParticipants !== null && training.maxParticipants > 0
			? Math.min(100, Math.round((data.registeredCount / training.maxParticipants) * 100))
			: null
	);
</script>

<svelte:head>
	<title>{training.label || 'Formation'} — Repair Café</title>
</svelte:head>

<div class="space-y-6">
	<!-- En-tête -->
	<div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
		<div class="flex items-start gap-4">
			<a href="/admin/trainings" class="btn-ghost px-2 mt-1" aria-label="Retour">
				<svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
					<path stroke-linecap="round" stroke-linejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
				</svg>
			</a>
			<div>
				<h1 class="text-2xl font-black text-primary">{training.label || 'Formation'}</h1>
				<p class="text-sm text-primary/60 mt-1">
					{formatDate(training.date, 'full')} · {formatTimeRange(training.startTime, training.endTime)}
				</p>
				<p class="text-xs text-primary/40 mt-0.5">{training.location}</p>
				{#if training.trainerName}
					<p class="text-sm text-primary mt-1">Formateur : {training.trainerName}</p>
				{/if}
			</div>
		</div>
		{#if data.permissions.manageMembers}
			<button type="button" class="btn-outline text-sm" onclick={() => (editOpen = !editOpen)}>
				{editOpen ? 'Fermer' : 'Modifier'}
			</button>
		{/if}
	</div>

	{#if form?.error}
		<div class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700" role="alert">{form.error}</div>
	{/if}
	{#if form?.success}
		<div class="rounded-lg bg-green-50 border border-green-200 px-4 py-3 text-sm text-green-700" role="alert">
			{form.updated ? 'Formation mise à jour.' : 'Inscription enregistrée.'}
		</div>
	{/if}

	<!-- Jauge -->
	<div class="card p-5">
		<div class="flex items-center justify-between mb-2">
			<h2 class="font-black text-primary text-sm">Inscrits</h2>
			<p class="text-sm font-medium {data.isFull ? 'text-orange-600' : 'text-primary'}">
				{data.registeredCount}{training.maxParticipants !== null ? ` / ${training.maxParticipants}` : ''}
				{#if data.isFull}<span class="badge bg-accent-100 text-accent-700 ml-2">Complet</span>{/if}
			</p>
		</div>
		{#if percent !== null}
			<div class="w-full bg-lavender rounded-full h-2.5" role="progressbar" aria-valuenow={data.registeredCount} aria-valuemax={training.maxParticipants ?? 0} aria-label="Remplissage de la formation">
				<div
					class="h-2.5 rounded-full transition-all {data.isFull ? 'bg-orange-400' : 'bg-accent'}"
					style="width: {percent}%"
				></div>
			</div>
		{/if}
	</div>

	<!-- Formulaire d'édition -->
	{#if editOpen && data.permissions.manageMembers}
		<form
			method="POST"
			action="?/update"
			use:enhance={() => {
				loading = true;
				return async ({ update }) => {
					await update();
					loading = false;
					editOpen = false;
				};
			}}
			class="card p-6 space-y-4 border-primary/30"
		>
			<h2 class="text-xl font-black text-primary">Modifier la formation</h2>
			<div>
				<label for="edit-label" class="label">Intitulé</label>
				<input type="text" id="edit-label" name="label" required class="input" value={training.label ?? ''} />
			</div>
			<div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
				<div>
					<label for="edit-date" class="label">Date</label>
					<input type="date" id="edit-date" name="date" required class="input" value={training.date} />
				</div>
				<div>
					<label for="edit-start" class="label">Début</label>
					<input type="time" id="edit-start" name="startTime" class="input" value={training.startTime ?? ''} />
				</div>
				<div>
					<label for="edit-end" class="label">Fin</label>
					<input type="time" id="edit-end" name="endTime" class="input" value={training.endTime ?? ''} />
				</div>
			</div>
			<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
				<div>
					<label for="edit-trainer" class="label">Formateur</label>
					<input type="text" id="edit-trainer" name="trainerName" class="input" value={training.trainerName ?? ''} />
				</div>
				<div>
					<label for="edit-max" class="label">Places max</label>
					<input type="number" id="edit-max" name="maxParticipants" min="1" max="500" class="input" value={training.maxParticipants ?? ''} />
				</div>
			</div>
			<div>
				<label for="edit-location" class="label">Lieu</label>
				<input type="text" id="edit-location" name="location" class="input" value={training.location ?? ''} />
			</div>
			<div>
				<label for="edit-notes" class="label">Description / programme</label>
				<textarea id="edit-notes" name="notes" rows="3" class="input">{training.notes ?? ''}</textarea>
			</div>
			<div class="flex items-center justify-between gap-3">
				{#if data.permissions.delete}
					{#if confirmDelete}
						<span class="flex items-center gap-2">
							<span class="text-sm text-red-700">Confirmer ?</span>
							<button type="submit" formaction="?/delete" class="btn-danger text-xs">Oui, supprimer</button>
							<button type="button" class="btn-ghost text-xs" onclick={() => (confirmDelete = false)}>Non</button>
						</span>
					{:else}
						<button type="button" class="text-sm text-red-600 hover:underline" onclick={() => (confirmDelete = true)}>
							Supprimer cette formation
						</button>
					{/if}
				{:else}
					<span></span>
				{/if}
				<button type="submit" class="btn-primary" disabled={loading}>
					{loading ? 'Enregistrement...' : 'Enregistrer'}
				</button>
			</div>
		</form>
	{/if}

	{#if training.notes && !editOpen}
		<div class="card p-5">
			<h2 class="font-black text-primary text-sm mb-2">Programme</h2>
			<p class="text-sm text-primary/70 whitespace-pre-wrap">{training.notes}</p>
		</div>
	{/if}

	<div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
		<!-- Liste des inscrits -->
		<div class="lg:col-span-2 card overflow-hidden">
			<div class="px-5 py-4 border-b border-lavender">
				<h2 class="text-xl font-black text-primary">Liste des inscrits</h2>
			</div>
			{#if data.registrations.length > 0}
				<ul class="divide-y divide-lavender">
					{#each data.registrations as reg (reg.id)}
						<li class="px-5 py-3.5 flex items-center justify-between gap-3">
							<div class="min-w-0">
								<a href="/admin/members/{reg.memberId}" class="font-medium text-primary hover:text-primary">
									{reg.firstname} {reg.lastname}
								</a>
								<p class="text-xs text-primary/40">
									{reg.role || 'participant'}
									{#if reg.email}· {reg.email}{/if}
									{#if reg.phoneMobile}· {reg.phoneMobile}{/if}
								</p>
							</div>
							{#if data.permissions.recordRepairs}<form method="POST" action="?/unregister" use:enhance>
								<input type="hidden" name="attendanceId" value={reg.id} />
								<button type="submit" class="text-primary/30 hover:text-red-500 p-1" aria-label="Désinscrire {reg.firstname} {reg.lastname}">
									<svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
										<path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
									</svg>
								</button>
							</form>{/if}
						</li>
					{/each}
				</ul>
			{:else}
				<p class="px-5 py-8 text-center text-sm text-primary/40">Aucun inscrit pour le moment.</p>
			{/if}
		</div>

		<!-- Ajouter un inscrit -->
		<div class="space-y-4">
			{#if data.permissions.recordRepairs}<form
				method="POST"
				action="?/register"
				use:enhance={() => {
					loading = true;
					return async ({ update }) => {
						await update();
						loading = false;
					};
				}}
				class="card p-5 space-y-3"
			>
				<h2 class="font-black text-primary text-sm">Inscrire un membre</h2>
				{#if data.isFull}
					<p class="text-sm text-orange-600">Formation complète.</p>
				{:else if data.availableMembers.length > 0}
					<div>
						<label for="register-member" class="label">Membre</label>
						<select id="register-member" name="memberId" required class="input">
							<option value="">— Sélectionner —</option>
							{#each data.availableMembers as m}
								<option value={m.id}>{m.lastname} {m.firstname}</option>
							{/each}
						</select>
					</div>
					<div>
						<label for="register-role" class="label">Rôle</label>
						<select id="register-role" name="role" class="input">
							<option value="participant">Participant</option>
							<option value="formateur">Formateur / assistant</option>
						</select>
					</div>
					<button type="submit" class="btn-primary w-full text-sm" disabled={loading}>
						{loading ? 'Inscription...' : 'Inscrire'}
					</button>
				{:else}
					<p class="text-sm text-primary/40">Tous les membres actifs sont déjà inscrits.</p>
				{/if}
			</form>{/if}

			<div class="card p-5 bg-lavender-light">
				<h3 class="font-black text-primary mb-2">Inscription publique</h3>
				<p class="text-xs text-primary/60 mb-3">
					Cette formation est ouverte aux inscriptions via le formulaire public (QR code).
				</p>
				<a href="/inscription?session={training.id}" class="btn-outline text-xs w-full" target="_blank">
					Voir le formulaire public
				</a>
			</div>
		</div>
	</div>
</div>
