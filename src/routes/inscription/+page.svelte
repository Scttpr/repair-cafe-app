<script lang="ts">
	import { enhance } from '$app/forms';
	import { formatDate, formatTimeRange } from '$lib/format';
	import { REPAIR_CATEGORIES } from '$lib/constants';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
	let loading = $state(false);
	let showQr = $state(false);
	// Sous-titre de marque : la ville si configurée, sinon le nom de l'association.
	let subtitle = $derived(data.assocTown || data.assocName);
	// Sélection courant initialisée depuis l'URL / les valeurs en erreur puis
	// modifiée par l'utilisateur : capture intentionnelle.
	// svelte-ignore state_referenced_locally
	let selectedSessionId = $state(
		data.preselectedSession?.toString() ?? form?.values?.sessionId?.toString() ?? ''
	);

	// Session sélectionnée (pour adapter le formulaire)
	const selectedSession = $derived(
		data.sessions.find((s) => s.id.toString() === selectedSessionId) ?? null
	);
	const isTrainingSelected = $derived(selectedSession?.type === 'training');

	// Séances et formations groupées
	const repairSessions = $derived(data.sessions.filter((s) => s.type !== 'training'));
	const trainingSessions = $derived(data.sessions.filter((s) => s.type === 'training'));

	const categories = REPAIR_CATEGORIES;
</script>

<svelte:head>
	<title>Inscription — {data.assocName}</title>
	<meta name="description" content="Inscrivez-vous à la prochaine séance. Gratuit, convivial, écologique." />
</svelte:head>

<div class="min-h-screen bg-lavender-light">
	<!-- Header : fond navy, texte blanc -->
	<header class="bg-primary text-white">
		<div class="max-w-2xl mx-auto px-4 py-6 text-center">
			<a href="/" class="inline-block">
				<h1 class="text-2xl font-black">Repair Café</h1>
				<p class="text-accent font-bold uppercase tracking-widest text-xs mt-1">{subtitle}</p>
			</a>
		</div>
	</header>

	<main class="max-w-2xl mx-auto px-4 py-8">
		{#if form?.success}
			<!-- Confirmation -->
			<div class="card p-8 text-center">
				<div class="w-16 h-16 mx-auto mb-4 rounded-full bg-green-100 flex items-center justify-center">
					<svg class="w-8 h-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
						<path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
					</svg>
				</div>
				<h2 class="text-xl font-black text-primary mb-2">Merci {form.firstname} !</h2>
				<p class="text-primary/70 mb-4">Votre inscription est enregistrée.</p>
				<div class="bg-lavender rounded-lg p-4 text-sm text-left inline-block">
					{#if form.sessionLabel}<p class="font-bold text-primary">{form.sessionLabel}</p>{/if}
					<p class="font-bold text-primary">{formatDate(form.sessionDate, 'full')}</p>
					<p class="text-primary/70">{form.sessionLocation}</p>
				</div>
				{#if form.emailWarning}
					<p class="text-sm text-accent-800 mt-4" role="alert">{form.emailWarning}</p>
				{:else if form.confirmationEmail === 'sent'}
					<p class="text-sm text-green-700 mt-4" role="status">Un email de confirmation vient de vous être envoyé.</p>
				{/if}
				<p class="text-sm text-primary/60 mt-6">
					{#if form.isTraining}
						À très bientôt ! Vous recevrez les détails pratiques par email si vous avez
						accepté les communications.
					{:else}
						À très bientôt ! N'oubliez pas d'apporter l'objet complet
						(câble, chargeur, accessoires...).
					{/if}
				</p>
				<a href="/inscription" class="btn-outline mt-6 inline-block">Nouvelle inscription</a>
			</div>
		{:else}
			<div class="text-center mb-8">
				<h2 class="text-2xl font-black text-primary">Je m'inscris à une séance</h2>
				<p class="text-primary/70 mt-2">
					Gratuit et ouvert à tous. Réparez votre objet avec nos bénévoles ?
				</p>
			</div>

			{#if form?.error}
				<div class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 mb-6" role="alert">
					{form.error}
				</div>
			{/if}

			<form
				method="POST"
				use:enhance={() => {
					loading = true;
					return async ({ update }) => {
						await update();
						loading = false;
					};
				}}
				class="card p-6 sm:p-8 space-y-6"
			>
				<!-- Séance ou formation -->
				<div>
					<label for="sessionId" class="label">Quelle date ? <span class="text-accent">*</span></label>
					{#if data.sessions.length > 0}
						<select
							id="sessionId"
							name="sessionId"
							required
							class="input"
							bind:value={selectedSessionId}
						>
							<option value="">— Choisir une date —</option>
							{#if repairSessions.length > 0}
								<optgroup label="Permanences Repair Café (gratuit, sans inscription obligatoire)">
									{#each repairSessions as session}
										<option value={session.id}>
											{formatDate(session.date, 'full')} ({formatTimeRange(session.startTime, session.endTime)})
										</option>
									{/each}
								</optgroup>
							{/if}
							{#if trainingSessions.length > 0}
								<optgroup label="Formations & ateliers (places limitées)">
									{#each trainingSessions as session}
										{@const full =
											session.maxParticipants !== null &&
											session.registeredCount >= session.maxParticipants}
										<option value={session.id} disabled={full}>
											{session.label || 'Formation'} — {formatDate(session.date, 'full')}
											{#if session.maxParticipants !== null}
												({session.registeredCount}/{session.maxParticipants} places){full ? ' — COMPLET' : ''}
											{/if}
										</option>
									{/each}
								</optgroup>
							{/if}
						</select>
						{#if isTrainingSelected && selectedSession}
							<p class="text-xs text-primary mt-2">
								Formation {selectedSession.label ? `« ${selectedSession.label} »` : ''}
								{#if selectedSession.trainerName}avec {selectedSession.trainerName}{/if}
								{#if selectedSession.maxParticipants !== null}
									— {selectedSession.registeredCount}/{selectedSession.maxParticipants} places prises
								{/if}
							</p>
						{/if}
					{:else}
						<div class="rounded-lg bg-accent-50 border border-accent-200 px-4 py-3 text-sm text-accent-700">
							Aucune séance n'est actuellement ouverte à l'inscription.
							Revenez bientôt ou contactez-nous par email.
						</div>
					{/if}
				</div>

				<!-- Identité -->
				<fieldset>
					<legend class="label">Vos coordonnées</legend>
					<div class="grid grid-cols-2 gap-4">
						<div>
							<label for="firstname" class="label text-xs">Prénom <span class="text-accent">*</span></label>
							<input type="text" id="firstname" name="firstname" required class="input" autocomplete="given-name" value={form?.values?.firstname ?? ''} />
						</div>
						<div>
							<label for="lastname" class="label text-xs">Nom <span class="text-accent">*</span></label>
							<input type="text" id="lastname" name="lastname" required class="input" autocomplete="family-name" value={form?.values?.lastname ?? ''} />
						</div>
					</div>
					<div class="mt-4">
						<label for="email" class="label text-xs">Email <span class="text-accent">*</span></label>
						<input type="email" id="email" name="email" required class="input" autocomplete="email" placeholder="vous@exemple.fr" value={form?.values?.email ?? ''} />
					</div>
				</fieldset>

				<!-- Objet (uniquement pour les permanences Repair Café) -->
				{#if !isTrainingSelected}
					<fieldset>
						<legend class="label">Votre objet à réparer <span class="text-xs text-primary/40 font-normal">(optionnel)</span></legend>
						<p class="text-xs text-primary/60 mb-3">
							Décrire votre objet nous aide à préparer la séance et à mobiliser le bon réparateur.
						</p>
						<div>
							<label for="objectDescription" class="label text-xs">Description</label>
							<input
								type="text"
								id="objectDescription"
								name="objectDescription"
								class="input"
								placeholder="Ex: Grille-pain Moulinex qui ne chauffe plus"
								value={form?.values?.objectDescription ?? ''}
							/>
						</div>
						<div class="mt-4">
							<label for="category" class="label text-xs">Catégorie</label>
							<select id="category" name="category" class="input" value={form?.values?.category ?? ''}>
								<option value="">— Choisir —</option>
								{#each categories as c}
									<option value={c.value}>{c.label}</option>
								{/each}
							</select>
						</div>
					</fieldset>
				{/if}

				<!-- Consentement -->
				<div>
					<label class="flex items-start gap-3 cursor-pointer">
						<input
							type="checkbox"
							name="consentEmail"
							class="w-4 h-4 mt-0.5 rounded border-lavender text-primary focus:ring-primary"
						/>
						<span class="text-sm text-primary/70">
							J'accepte de recevoir des emails du Repair Café (convocations, newsletters).
							Mes données sont utilisées uniquement pour la gestion de l'association et ne sont
							jamais cédées à des tiers.
						</span>
					</label>
				</div>

				<button
					type="submit"
					class="btn-primary w-full text-base py-3"
					disabled={loading || data.sessions.length === 0}
				>
					{#if loading}
						<svg class="animate-spin h-5 w-5" viewBox="0 0 24 24" fill="none">
							<circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
							<path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
						</svg>
						Inscription en cours...
					{:else}
						Je m'inscris
					{/if}
				</button>
			</form>

			<!-- QR Code (pour affichage sur place) -->
			<div class="mt-8 text-center">
				<button
					type="button"
					class="text-sm text-primary/40 hover:text-primary underline"
					onclick={() => (showQr = !showQr)}
				>
					{showQr ? 'Masquer' : 'Afficher'} le QR code d'inscription
				</button>
				{#if showQr}
					<div class="mt-4 inline-block bg-white p-4 rounded-card shadow-card">
						<img src={data.qrCodeDataUrl} alt="QR code vers le formulaire d'inscription" class="w-48 h-48" />
						<p class="text-xs text-primary/40 mt-2 max-w-48">
							À imprimer et afficher sur place pour permettre l'inscription rapide.
						</p>
					</div>
				{/if}
			</div>
		{/if}
	</main>

	<footer class="text-center py-6 text-xs text-primary/40">
		<p>{data.assocName} — Jeter ? Pas question !</p>
		{#if data.assocEmail}
			<p class="mt-1">
				<a href="mailto:{data.assocEmail}" class="hover:text-accent">{data.assocEmail}</a>
			</p>
		{/if}
	</footer>
</div>
