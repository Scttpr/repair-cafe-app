<script lang="ts">
	import { enhance } from '$app/forms';
	import CityZipField from '$lib/components/CityZipField.svelte';
	import { formatDate, formatTime } from '$lib/format';
	import { PAYMENT_METHODS, REPAIR_CATEGORIES } from '$lib/constants';
	import type { ActionData, PageData } from './$types';
	import type { AccueilRecap } from './+page.server';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	type Step = 'email' | 'inscription' | 'cotisation' | 'objet';
	type Branch = 'new' | 'known_due' | 'known_ok';

	interface AccueilActionData {
		error?: string;
		values?: Record<string, string | boolean | undefined>;
		success?: boolean;
		recap?: AccueilRecap;
		lookup?: { email: string; status: 'new' | 'known'; cotisationAjour?: boolean };
	}

	const actionData = $derived((form ?? {}) as AccueilActionData);
	const recap = $derived(actionData.success ? actionData.recap : null);
	const subtitle = $derived(data.assocTown || data.assocName);

	const fv = (key: string): string => {
		const value = actionData.values?.[key];
		return typeof value === 'string' ? value : '';
	};

	// Scénario déduit de la réponse du lookup (repli sans JavaScript :
	// la page se réaffiche directement sur l'étape suivante).
	const lookupBranch = $derived<Branch | null>(
		actionData.lookup
			? actionData.lookup.status === 'new'
				? 'new'
				: actionData.lookup.cotisationAjour
					? 'known_ok'
					: 'known_due'
			: null
	);

	// Champs collectés au fil des étapes. Seule l'étape courante est rendue ;
	// les valeurs des étapes précédentes partent en inputs cachés lors de la
	// soumission finale, et le serveur re-vérifie tout (identité comprise).
	// svelte-ignore state_referenced_locally
	let fields = $state({
		email: actionData.lookup?.email ?? fv('email'),
		firstname: fv('firstname'),
		lastname: fv('lastname'),
		phoneMobile: fv('phoneMobile'),
		town: fv('town'),
		// Pré-rempli avec le montant habituel si le scénario (repli sans JS)
		// passe par l'étape cotisation.
		cotisationAmount:
			fv('cotisationAmount') ||
			(lookupBranch && lookupBranch !== 'known_ok' ? data.defaultCotisationAmount : ''),
		cotisationPaymentMethod: fv('cotisationPaymentMethod') || 'especes',
		donAmount: fv('donAmount'),
		donPaymentMethod: fv('donPaymentMethod') || 'especes',
		// Adresse demandée seulement si un don est déclaré (reçu fiscal).
		donAddress: fv('donAddress'),
		donTown: fv('donTown'),
		donZip: fv('donZip'),
		objectDescription: fv('objectDescription'),
		category: fv('category'),
		breakageDescription: fv('breakageDescription')
	});

	// svelte-ignore state_referenced_locally
	let branch = $state<Branch | null>(lookupBranch);
	// svelte-ignore state_referenced_locally
	let step = $state<Step>(
		lookupBranch === 'new'
			? 'inscription'
			: lookupBranch === 'known_due'
				? 'cotisation'
				: lookupBranch === 'known_ok'
					? 'objet'
					: 'email'
	);
	let stepError = $state<string | null>(null);
	let lookingUp = $state(false);
	let loading = $state(false);
	let showQr = $state(false);

	const categories = REPAIR_CATEGORIES;
	const paymentMethods = PAYMENT_METHODS;

	// Chemin des étapes selon le scénario : un membre à jour va directement
	// à l'objet, un email inconnu passe par l'inscription puis la cotisation.
	const path = $derived<Step[]>(
		branch === 'new'
			? ['email', 'inscription', 'cotisation', 'objet']
			: branch === 'known_due'
				? ['email', 'cotisation', 'objet']
				: ['email', 'objet']
	);
	const stepIndex = $derived(path.indexOf(step));

	function goBack() {
		if (stepIndex > 0) {
			stepError = null;
			step = path[stepIndex - 1];
		}
	}

	/**
	 * Pré-remplit la cotisation avec le montant habituel de l'association
	 * lorsque le scénario passe par l'étape cotisation (sans écraser une
	 * valeur déjà saisie) ; réinitialise la cotisation d'un membre à jour, qui
	 * ne voit pas cette étape (son don éventuel se déclare à l'étape objet).
	 */
	function applyCotisationDefault() {
		if (branch === 'known_ok') {
			fields.cotisationAmount = '';
		} else if (branch && !fields.cotisationAmount) {
			fields.cotisationAmount = data.defaultCotisationAmount;
		}
	}

	function continueFromInscription() {
		if (!fields.firstname.trim() || !fields.lastname.trim()) {
			stepError = 'Merci d’indiquer votre prénom et votre nom.';
			return;
		}
		stepError = null;
		applyCotisationDefault();
		step = 'cotisation';
	}

	function continueToObject() {
		stepError = null;
		step = 'objet';
	}

	function formatExpiry(value: string): string {
		return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short' }).format(
			new Date(value)
		);
	}
</script>

<svelte:head>
	<title>Accueil — {data.assocName}</title>
	<meta name="description" content="Signalez votre arrivée en permanence, puis faites valider vos informations par l'accueil." />
</svelte:head>

<!-- Adresse du reçu fiscal : demandée uniquement quand un don est déclaré. -->
{#snippet donorAddress()}
	<fieldset class="space-y-4">
		<legend class="label">Adresse pour le reçu fiscal</legend>
		<div>
			<label for="donAddress" class="label text-xs">Adresse</label>
			<input id="donAddress" name="donAddress" maxlength="300" autocomplete="street-address" class="input" bind:value={fields.donAddress} />
		</div>
		<CityZipField bind:town={fields.donTown} bind:zip={fields.donZip} townName="donTown" zipName="donZip" idPrefix="donor" />
		<p class="text-xs text-primary/40">Elle ne sert qu'à établir votre reçu fiscal.</p>
	</fieldset>
{/snippet}

<div class="min-h-screen bg-lavender-light">
	<header class="bg-primary text-white">
		<div class="max-w-2xl mx-auto px-4 py-6 text-center">
			<a href="/" class="inline-block">
				<h1 class="text-2xl font-black">Repair Café</h1>
				<p class="text-accent font-bold uppercase tracking-widest text-xs mt-1">{subtitle}</p>
			</a>
		</div>
	</header>

	<main class="max-w-2xl mx-auto px-4 py-8">
		{#if recap}
			<div class="card p-8 text-center space-y-5">
				<div class="w-16 h-16 mx-auto rounded-full bg-green-100 flex items-center justify-center">
					<svg class="w-8 h-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
						<path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
					</svg>
				</div>
				<div>
					<h2 class="text-xl font-black text-primary">{recap.firstname ? `Merci ${recap.firstname} !` : 'Merci !'}</h2>
					<p class="text-primary/70 mt-2">Votre demande n° {recap.requestId} est en attente de validation.</p>
				</div>

				<div class="rounded-lg bg-accent-50 border border-accent-200 px-4 py-3 text-sm text-accent-800 text-left">
					<strong>Aucun paiement n'est enregistré à cette étape.</strong> Présentez ce QR code à l'accueil :
					un membre de l'équipe vérifiera vos informations (inscription, cotisation) avec vous,
					confirmera les éventuels règlements et vous orientera vers une table.
				</div>

				<div class="inline-block bg-white p-4 rounded-card shadow-card">
					<img src={recap.qrCodeDataUrl} alt="QR code à présenter à l'accueil pour validation" class="w-64 h-64 mx-auto" />
				</div>
				<p class="text-xs text-primary/50">Demande valable jusqu'au {formatExpiry(recap.expiresAt)}.</p>
				{#if recap.sessionDate}
					<p class="text-sm text-primary/60">
						Séance du {formatDate(recap.sessionDate)}{#if recap.sessionLocation} — {recap.sessionLocation}{/if}
					</p>
				{/if}
				<a href="/accueil" class="btn-outline inline-block">Enregistrer une autre personne</a>
			</div>
		{:else}
			{#if branch}
				<p class="text-center text-xs text-primary/40 mb-4">Étape {stepIndex + 1} sur {path.length}</p>
			{/if}

			{#if stepError}
				<div class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 mb-6" role="alert">
					{stepError}
				</div>
			{:else if actionData.error && step === 'objet'}
				<div class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 mb-6" role="alert">
					{actionData.error}
				</div>
			{/if}

			{#if step === 'email'}
				<div class="text-center mb-8">
					<h2 class="text-2xl font-black text-primary">Bienvenue au Repair Café !</h2>
					<p class="text-primary/70 mt-2">
						Indiquez votre email : il nous permet de retrouver votre fiche et de vous éviter de ressaisir vos informations.
					</p>
				</div>

				<form
					method="POST"
					action="?/lookup"
					use:enhance={() => {
						lookingUp = true;
						stepError = null;
						return async ({ result }) => {
							lookingUp = false;
							if (result.type === 'success' && result.data?.lookup) {
								const lookup = result.data.lookup as {
									email: string;
									status: 'new' | 'known';
									cotisationAjour?: boolean;
								};
								fields.email = lookup.email;
								branch =
									lookup.status === 'new'
										? 'new'
										: lookup.cotisationAjour
											? 'known_ok'
											: 'known_due';
								step =
									branch === 'new' ? 'inscription' : branch === 'known_due' ? 'cotisation' : 'objet';
								applyCotisationDefault();
							} else if (result.type === 'failure') {
								stepError =
									(result.data?.error as string | undefined) ??
									'Vérification impossible. Réessayez.';
							}
						};
					}}
					class="card p-6 sm:p-8 space-y-6"
				>
					<div>
						<label for="email" class="label">Votre email <span class="text-accent">*</span></label>
						<input
							type="email"
							id="email"
							name="email"
							required
							autocomplete="email"
							class="input"
							bind:value={fields.email}
						/>
					</div>
					<button type="submit" class="btn-primary w-full text-base py-3" disabled={lookingUp}>
						{lookingUp ? 'Recherche en cours...' : 'Continuer'}
					</button>
				</form>
			{:else if step === 'inscription'}
				<div class="mb-6">
					<h2 class="text-xl font-black text-primary">Première visite : vos coordonnées</h2>
					<p class="text-sm text-primary/70 mt-1">
						Nous ne trouvons pas de fiche pour cet email. Ces informations seront vérifiées avec vous à l'accueil.
					</p>
				</div>

				<div class="card p-6 sm:p-8 space-y-6">
					<div class="grid grid-cols-2 gap-4">
						<div>
							<label for="firstname" class="label text-xs">Prénom <span class="text-accent">*</span></label>
							<input id="firstname" maxlength="100" autocomplete="given-name" class="input" bind:value={fields.firstname} />
						</div>
						<div>
							<label for="lastname" class="label text-xs">Nom <span class="text-accent">*</span></label>
							<input id="lastname" maxlength="100" autocomplete="family-name" class="input" bind:value={fields.lastname} />
						</div>
					</div>
					<div>
						<label for="phoneMobile" class="label text-xs">Téléphone (optionnel)</label>
						<input type="tel" id="phoneMobile" maxlength="20" autocomplete="tel" class="input" bind:value={fields.phoneMobile} />
					</div>
					<div>
						<label for="town" class="label text-xs">Ville (optionnel)</label>
						<input id="town" maxlength="100" autocomplete="address-level2" class="input" bind:value={fields.town} />
					</div>
					<div class="flex gap-3">
						<button type="button" class="btn-outline" onclick={goBack}>Retour</button>
						<button type="button" class="btn-primary flex-1" onclick={continueFromInscription}>Continuer</button>
					</div>
				</div>
			{:else if step === 'cotisation'}
				<div class="mb-6">
					<h2 class="text-xl font-black text-primary">Cotisation</h2>
					<p class="text-sm text-primary/70 mt-1">
						{#if branch === 'known_due'}
							Votre cotisation est arrivée à échéance : vous pourrez la renouveler sur place, à l'accueil.
						{:else}
							La cotisation donne accès aux permanences. Vous pourrez la régler sur place, à l'accueil.
						{/if}
					</p>
				</div>

				<div class="card p-6 sm:p-8 space-y-6">
					<p class="text-xs text-primary/60">
						Aucun paiement en ligne. Les montants ci-dessous sont des déclarations : l'accueil les confirmera avant toute écriture comptable.
					</p>
					<div class="grid grid-cols-2 gap-4">
						<div>
							<label for="cotisationAmount" class="label text-xs">Cotisation (€)</label>
							<input id="cotisationAmount" inputmode="decimal" class="input" bind:value={fields.cotisationAmount} />
							{#if data.defaultCotisationAmount}
								<p class="text-xs text-primary/40 mt-1">Montant habituel pré-rempli, modifiable.</p>
							{/if}
						</div>
						<div>
							<label for="cotisationPaymentMethod" class="label text-xs">Moyen de paiement</label>
							<select id="cotisationPaymentMethod" class="input" bind:value={fields.cotisationPaymentMethod}>
								{#each paymentMethods as method}
									<option value={method.value}>{method.label}</option>
								{/each}
							</select>
						</div>
					</div>
					<div class="border-t border-lavender pt-4 grid grid-cols-2 gap-4">
						<div>
							<label for="donAmount" class="label text-xs">Don en complément (optionnel, €)</label>
							<input id="donAmount" inputmode="decimal" class="input" bind:value={fields.donAmount} placeholder="Ex : 5" />
						</div>
						<div>
							<label for="donPaymentMethod" class="label text-xs">Moyen de paiement du don</label>
							<select id="donPaymentMethod" class="input" bind:value={fields.donPaymentMethod}>
								{#each paymentMethods as method}
									<option value={method.value}>{method.label}</option>
								{/each}
							</select>
						</div>
					</div>
					{#if fields.donAmount}{@render donorAddress()}{/if}
					<p class="text-xs text-primary/40">
						Facultatif : un don en complément de la cotisation ouvre droit à un reçu fiscal, établi par l'accueil.
					</p>
					<div class="flex gap-3">
						<button type="button" class="btn-outline" onclick={goBack}>Retour</button>
						<button type="button" class="btn-primary flex-1" onclick={continueToObject}>Continuer</button>
					</div>
				</div>
			{:else}
				<div class="mb-6">
					<h2 class="text-xl font-black text-primary">Votre objet à réparer</h2>
					<p class="text-sm text-primary/70 mt-1">
						{#if branch === 'known_ok'}
							Votre fiche est à jour. Décrivez votre objet, puis présentez le QR code à l'accueil.
						{:else}
							Dernière étape : décrivez votre objet, puis présentez le QR code à l'accueil.
						{/if}
					</p>
				</div>

				<form
					method="POST"
					action="?/submit"
					use:enhance={() => {
						loading = true;
						return async ({ update }) => {
							await update();
							loading = false;
						};
					}}
					class="card p-6 sm:p-8 space-y-6"
				>
					<!-- Valeurs collectées aux étapes précédentes -->
					<input type="hidden" name="clientRequestId" value={fv('clientRequestId') || data.requestKey} />
					<input type="hidden" name="email" value={fields.email} />
					<input type="hidden" name="firstname" value={fields.firstname} />
					<input type="hidden" name="lastname" value={fields.lastname} />
					<input type="hidden" name="phoneMobile" value={fields.phoneMobile} />
					<input type="hidden" name="town" value={fields.town} />
					<input type="hidden" name="cotisationAmount" value={fields.cotisationAmount} />
					<input type="hidden" name="cotisationPaymentMethod" value={fields.cotisationPaymentMethod} />
					{#if branch !== 'known_ok'}
						<input type="hidden" name="donAmount" value={fields.donAmount} />
						<input type="hidden" name="donPaymentMethod" value={fields.donPaymentMethod} />
						{#if fields.donAmount}
							<input type="hidden" name="donAddress" value={fields.donAddress} />
							<input type="hidden" name="donTown" value={fields.donTown} />
							<input type="hidden" name="donZip" value={fields.donZip} />
						{/if}
					{/if}

					<div>
						<label for="objectDescription" class="label text-xs">Description <span class="text-accent">*</span></label>
						<input
							id="objectDescription"
							name="objectDescription"
							required
							maxlength="300"
							class="input"
							bind:value={fields.objectDescription}
							placeholder="Ex : grille-pain qui ne chauffe plus"
						/>
					</div>
					<div>
						<label for="category" class="label text-xs">Catégorie</label>
						<select id="category" name="category" class="input" bind:value={fields.category}>
							<option value="">— Choisir —</option>
							{#each categories as category}
								<option value={category.value}>{category.label}</option>
							{/each}
						</select>
					</div>
					<div>
						<label for="breakageDescription" class="label text-xs">Que se passe-t-il ?</label>
						<textarea
							id="breakageDescription"
							name="breakageDescription"
							rows="3"
							maxlength="1000"
							class="input"
							bind:value={fields.breakageDescription}
						></textarea>
					</div>
					{#if branch === 'known_ok'}
						<div class="border-t border-lavender pt-4 space-y-3">
							<div class="grid grid-cols-2 gap-4">
								<div>
									<label for="donAmount" class="label text-xs">Don (optionnel, €)</label>
									<input id="donAmount" name="donAmount" inputmode="decimal" class="input" bind:value={fields.donAmount} placeholder="Ex : 5" />
								</div>
								<div>
									<label for="donPaymentMethod" class="label text-xs">Moyen de paiement du don</label>
									<select id="donPaymentMethod" name="donPaymentMethod" class="input" bind:value={fields.donPaymentMethod}>
										{#each paymentMethods as method}
											<option value={method.value}>{method.label}</option>
										{/each}
									</select>
								</div>
							</div>
							{#if fields.donAmount}
								{@render donorAddress()}
								<p class="text-xs text-primary/40">
									Déjà donateur ? Laissez l'adresse vide : l'accueil reprendra celle de votre dernier reçu.
								</p>
							{/if}
							<p class="text-xs text-primary/40">
								Facultatif : un don ouvre droit à un reçu fiscal, établi par l'accueil après encaissement.
							</p>
						</div>
					{/if}
					<div class="flex gap-3">
						<button type="button" class="btn-outline" onclick={goBack}>Retour</button>
						<button type="submit" class="btn-primary flex-1 text-base py-3" disabled={loading}>
							{loading ? 'Enregistrement de la demande...' : 'Terminer et afficher mon QR code'}
						</button>
					</div>
				</form>
			{/if}

			<div class="mt-8 text-center">
				<button type="button" class="text-sm text-primary/40 hover:text-primary underline" onclick={() => (showQr = !showQr)}>
					{showQr ? 'Masquer' : 'Afficher'} le QR code de ce formulaire
				</button>
				{#if showQr}
					<div class="mt-4 inline-block bg-white p-4 rounded-card shadow-card">
						<img src={data.qrCodeDataUrl} alt="QR code vers le formulaire d'accueil" class="w-48 h-48" />
					</div>
				{/if}
			</div>
		{/if}

		{#if data.todaySession && !recap}
			<p class="text-center text-xs text-primary/40 mt-6">
				Permanence du {formatDate(data.todaySession.date)}{#if data.todaySession.startTime} à partir de {formatTime(data.todaySession.startTime)}{/if}{#if data.todaySession.location} — {data.todaySession.location}{/if}
			</p>
		{/if}
	</main>

	<footer class="text-center py-6 text-xs text-primary/40">
		<p>{data.assocName} — Jeter ? Pas question !</p>
		{#if data.assocEmail}<a href="mailto:{data.assocEmail}" class="hover:text-accent">{data.assocEmail}</a>{/if}
	</footer>
</div>
