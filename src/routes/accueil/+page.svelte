<script lang="ts">
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';
	import CityZipField from '$lib/components/CityZipField.svelte';
	import { formatCurrency, formatDate, formatTime } from '$lib/format';
	import { REPAIR_CATEGORIES, PAYMENT_METHODS, categoryLabel } from '$lib/constants';
	import type { ActionData, PageData } from './$types';
	import type { LookupResult, AccueilRecap } from './+page.server';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	// Sous-titre de marque : la ville si configurée, sinon le nom de l'association.
	let subtitle = $derived(data.assocTown || data.assocName);

	// ---------------------------------------------------------------------------
	// Types locaux pour les données d'action (union côté serveur)
	// ---------------------------------------------------------------------------

	interface AccueilFormValues {
		email?: string;
		lastname?: string;
		firstname?: string;
		phoneMobile?: string;
		address?: string;
		zip?: string;
		town?: string;
		consentEmail?: boolean;
		cotisationAmount?: string;
		cotisationPaymentMethod?: string;
		donAmount?: string;
		donPaymentMethod?: string;
		donAddress?: string;
		donZip?: string;
		donTown?: string;
		objectDescription?: string;
		category?: string;
		breakageDescription?: string;
		view?: string;
	}

	interface AccueilActionData {
		error?: string;
		values?: AccueilFormValues;
		lookup?: LookupResult | null;
		success?: boolean;
		recap?: AccueilRecap;
	}

	const actionData = $derived((form ?? {}) as AccueilActionData);
	const fv = $derived(actionData.values ?? {});

	// ---------------------------------------------------------------------------
	// État
	// ---------------------------------------------------------------------------

	const emptyVals = () => ({
		email: '',
		lastname: '',
		firstname: '',
		phoneMobile: '',
		address: '',
		zip: '',
		town: '',
		consentEmail: false,
		cotisationAmount: data.defaultMembershipAmount,
		cotisationPaymentMethod: 'especes',
		donAmount: '',
		donPaymentMethod: 'especes',
		donAddress: '',
		donZip: '',
		donTown: '',
		objectDescription: '',
		category: '',
		breakageDescription: ''
	});

	// État initialisé depuis le résultat d'action éventuel (rechargement sans JS)
	// : capture intentionnelle — les callbacks enhance mettent à jour ces états
	// manuellement après chaque soumission.
	// svelte-ignore state_referenced_locally
	let vals = $state({ ...emptyVals(), ...fv });
	// svelte-ignore state_referenced_locally
	let lookup = $state<LookupResult | null>(actionData.lookup ?? null);
	// svelte-ignore state_referenced_locally
	let recap = $state<AccueilRecap | null>(actionData.success ? (actionData.recap ?? null) : null);
	// svelte-ignore state_referenced_locally
	let errorMsg = $state(actionData.error ?? '');
	// svelte-ignore state_referenced_locally
	let viewOverride = $state<string | null>(fv.view ?? null);
	let loading = $state(false);
	let showQr = $state(false);

	// ---------------------------------------------------------------------------
	// Dérivés
	// ---------------------------------------------------------------------------

	const identified = $derived(lookup !== null && lookup.status !== 'mismatch');
	const isNewMember = $derived(lookup?.status === 'not_found');
	const cotisationAjour = $derived(lookup?.status === 'found' && lookup.cotisationAjour);
	const needsCotisation = $derived(identified && (isNewMember || !cotisationAjour));
	const defaultView = $derived(cotisationAjour ? 'object' : 'details');
	const view = $derived(viewOverride ?? defaultView);
	const donAmountNum = $derived(parseFloat(vals.donAmount) || 0);
	const showDonAddressInputs = $derived(lookup?.status === 'found' && !lookup.hasAddress);

	const categories = REPAIR_CATEGORIES;
	const paymentMethods = PAYMENT_METHODS;

	// ---------------------------------------------------------------------------
	// Soumissions
	// ---------------------------------------------------------------------------

	const handleLookup: SubmitFunction = () => {
		loading = true;
		errorMsg = '';
		return async ({ result, update }) => {
			loading = false;
			if (result.type === 'success' || result.type === 'failure') {
				const d = result.data as AccueilActionData | undefined;
				if (result.type === 'success' && d?.lookup) {
					lookup = d.lookup;
					viewOverride = null;
					if (d.lookup.status === 'found') {
						vals.firstname = d.lookup.firstname;
						if (d.lookup.address) {
							vals.donAddress = d.lookup.address;
							vals.donZip = d.lookup.zip ?? '';
							vals.donTown = d.lookup.town ?? '';
						}
					}
				} else if (result.type === 'failure') {
					errorMsg = d?.error ?? 'Erreur lors de la recherche.';
				}
			}
			await update({ reset: false });
		};
	};

	const handleFinal: SubmitFunction = ({ cancel }) => {
		// Étape « détails » : le bouton submit est dans une section masquée,
		// on annule la soumission (touche Entrée dans un champ) pour éviter
		// un envoi prématuré — remplace l'ancien garde onkeydown sur le form.
		if (view === 'details') {
			cancel();
			return;
		}
		loading = true;
		errorMsg = '';
		return async ({ result, update }) => {
			loading = false;
			if (result.type === 'success' || result.type === 'failure') {
				const d = result.data as AccueilActionData | undefined;
				if (result.type === 'success' && d?.success && d.recap) {
					recap = d.recap;
				} else if (result.type === 'failure') {
					errorMsg = d?.error ?? "Erreur lors de l'enregistrement.";
					if (d?.lookup) lookup = d.lookup;
					if (d?.values?.view) viewOverride = d.values.view;
				}
			}
			await update({ reset: false });
		};
	};

	// Validation côté client avant de passer à l'étape « objet »
	// (le serveur reste auteur de la validation finale).
	function goToObject() {
		errorMsg = '';
		if (isNewMember && !vals.firstname.trim()) {
			errorMsg = 'Merci d’indiquer votre prénom.';
			return;
		}
		if (needsCotisation && !(parseFloat(vals.cotisationAmount) > 0)) {
			errorMsg = 'Merci d’indiquer le montant de la cotisation.';
			return;
		}
		if (donAmountNum > 0) {
			if (isNewMember && !(vals.address.trim() && vals.zip.trim() && vals.town.trim())) {
				errorMsg = 'Adresse complète requise pour éditer le reçu fiscal du don.';
				return;
			}
			if (
				showDonAddressInputs &&
				!(vals.donAddress.trim() && vals.donZip.trim() && vals.donTown.trim())
			) {
				errorMsg = 'Adresse complète requise pour éditer le reçu fiscal du don.';
				return;
			}
		}
		viewOverride = 'object';
	}

	function editIdentity() {
		lookup = null;
		viewOverride = null;
		errorMsg = '';
	}

	function resetAll() {
		recap = null;
		lookup = null;
		errorMsg = '';
		viewOverride = null;
		vals = emptyVals();
	}
</script>

<svelte:head>
	<title>Accueil — {data.assocName}</title>
	<meta
		name="description"
		content="Formulaire d'arrivée en permanence : adhésion, cotisation et fiche objet."
	/>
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
		{#if recap}
			<!-- ===================== Confirmation ===================== -->
			<div class="card p-8 text-center">
				<div
					class="w-16 h-16 mx-auto mb-4 rounded-full bg-green-100 flex items-center justify-center"
				>
					<svg
						class="w-8 h-8 text-green-600"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						stroke-width="2"
					>
						<path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
					</svg>
				</div>
				<h2 class="text-xl font-black text-primary mb-2">Merci {recap.firstname} !</h2>
				<p class="text-primary/70 mb-4">Votre arrivée est enregistrée.</p>

				<div class="bg-lavender rounded-lg p-4 text-sm text-left inline-block space-y-2">
					<p class="text-primary">
						<span class="font-bold">Objet :</span>
						{recap.objectDescription}{#if recap.category}
							({categoryLabel(recap.category)}){/if}
					</p>
					<p class="text-primary">
						<span class="font-bold">Cotisation :</span>
						{#if recap.cotisationAdded}
							{formatCurrency(recap.cotisationAmount ?? 0)} enregistrée — valable jusqu'au {formatDate(
								recap.membershipEndsAt
							)}
						{:else}
							à jour jusqu'au {formatDate(recap.membershipEndsAt)}
						{/if}
					</p>
					{#if recap.don}
						<p class="text-primary">
							<span class="font-bold">Don :</span>
							{formatCurrency(recap.don.amount)}
							{#if recap.don.cerfaEmailSent && recap.don.cerfaNumber}
								— reçu fiscal n° {recap.don.cerfaNumber} envoyé par email à {recap.email}
							{:else if recap.don.cerfaNumber}
								— reçu fiscal n° {recap.don.cerfaNumber} généré (envoi email impossible :
								un bénévole vous le remettra)
							{:else}
								— reçu fiscal en cours de génération (un bénévole vous le remettra)
							{/if}
						</p>
					{/if}
				</div>

				<!-- QR code à présenter à l'accueil pour attribution à une table -->
				<div class="mt-6 rounded-lg border-2 border-accent bg-accent-50 p-6 text-center">
					<p class="font-black text-accent-800 text-lg">Prochaine étape</p>
					<p class="text-sm text-primary mt-2 mb-4">
						Présentez ce QR code à la personne à l'accueil : elle le scannera pour retrouver
						votre fiche objet et vous attribuera une table de réparation.
					</p>
					<div class="inline-block bg-white p-4 rounded-card shadow-card">
						<img
							src={recap.repairQrCodeDataUrl}
							alt="QR code à présenter à l'accueil"
							class="w-52 h-52 mx-auto"
						/>
					</div>
					{#if recap.sessionDate}
						<p class="text-xs text-primary/60 mt-3">
							Séance du {formatDate(recap.sessionDate)}{#if recap.sessionLocation}
								— {recap.sessionLocation}{/if}
						</p>
					{/if}
				</div>

				<button type="button" class="btn-outline mt-6" onclick={resetAll}>
					Enregistrer une autre personne
				</button>
			</div>
		{:else if identified}
			<!-- ===================== Étapes 2 & 3 ===================== -->
			{#if errorMsg}
				<div
					class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 mb-6"
					role="alert"
				>
					{errorMsg}
				</div>
			{/if}

			<form
				method="POST"
				action="?/submit"
				use:enhance={handleFinal}
				class="card p-6 sm:p-8 space-y-6"
			>
				<input type="hidden" name="email" value={vals.email} />
				<input type="hidden" name="lastname" value={vals.lastname} />
				<input type="hidden" name="view" value={view} />

				<!-- Rappel de l'identification -->
				<div
					class="flex items-center justify-between gap-2 rounded-lg bg-lavender-light px-4 py-3 text-sm"
				>
					<p class="text-primary truncate">
						<span class="font-bold">{vals.lastname}</span> · {vals.email}
					</p>
					<button
						type="button"
						class="text-xs text-primary/60 hover:text-primary underline shrink-0"
						onclick={editIdentity}
					>
						Modifier
					</button>
				</div>

				<!-- ---------- Vue « détails » (identité / cotisation / don) ---------- -->
				<div class={view === 'details' ? 'space-y-6' : 'hidden'}>
					{#if isNewMember}
						<p
							class="rounded-lg bg-lavender-light border border-lavender px-4 py-3 text-sm text-primary"
						>
							Bienvenue ! Nous allons créer votre fiche d'adhérent. La cotisation se règle à
							l'accueil pendant la permanence.
						</p>

						<!-- Identité -->
						<fieldset>
							<legend class="label">Vos coordonnées</legend>
							<div class="grid grid-cols-2 gap-4">
								<div>
									<label for="firstname" class="label text-xs">
										Prénom <span class="text-accent">*</span>
									</label>
									<input
										type="text"
										id="firstname"
										name="firstname"
										class="input"
										autocomplete="given-name"
										bind:value={vals.firstname}
									/>
								</div>
								<div>
									<label for="phoneMobile" class="label text-xs">Téléphone</label>
									<input
										type="tel"
										id="phoneMobile"
										name="phoneMobile"
										class="input"
										autocomplete="tel"
										bind:value={vals.phoneMobile}
									/>
								</div>
							</div>
							<div class="mt-4">
								<label for="address" class="label text-xs">Adresse</label>
								<input
									type="text"
									id="address"
									name="address"
									class="input"
									autocomplete="street-address"
									bind:value={vals.address}
								/>
							</div>
							<div class="mt-4">
								<CityZipField bind:town={vals.town} bind:zip={vals.zip} idPrefix="identity" />
							</div>
							<p class="text-xs text-primary/50 mt-2">
								L'adresse est nécessaire uniquement si vous faites un don (reçu fiscal).
							</p>
							<label class="flex items-start gap-3 cursor-pointer mt-4">
								<input
									type="checkbox"
									name="consentEmail"
									class="w-4 h-4 mt-0.5 rounded border-lavender text-primary focus:ring-primary"
									bind:checked={vals.consentEmail}
								/>
								<span class="text-sm text-primary/70">
									J'accepte de recevoir des emails du Repair Café (convocations,
									newsletters). Mes données sont utilisées uniquement pour la gestion de
									l'association et ne sont jamais cédées à des tiers.
								</span>
							</label>
						</fieldset>
					{:else if lookup?.status === 'found' && !lookup.cotisationAjour}
						<p
							class="rounded-lg bg-accent-50 border border-accent-200 px-4 py-3 text-sm text-accent-800"
						>
							Bonjour {lookup.firstname}, votre cotisation a expiré{lookup.membershipEndsAt
								? ` le ${formatDate(lookup.membershipEndsAt)}`
								: ''}. Merci de la renouveler pour profiter de la permanence — le règlement se
							fait à l'accueil.
						</p>
					{:else}
						<p
							class="rounded-lg bg-green-50 border border-green-200 px-4 py-3 text-sm text-green-800"
						>
							Bonjour {lookup?.status === 'found' ? lookup.firstname : ''}, votre cotisation
							est à jour{lookup?.status === 'found' && lookup.membershipEndsAt
								? ` jusqu'au ${formatDate(lookup.membershipEndsAt)}`
								: ''}. Vous pouvez directement décrire votre objet.
						</p>
					{/if}

					{#if needsCotisation}
						<!-- Cotisation -->
						<fieldset>
							<legend class="label">Cotisation</legend>
							<div class="grid grid-cols-2 gap-4">
								<div>
									<label for="cotisationAmount" class="label text-xs">
										Montant (€) <span class="text-accent">*</span>
									</label>
									<input
										type="text"
										inputmode="decimal"
										id="cotisationAmount"
										name="cotisationAmount"
										class="input"
										bind:value={vals.cotisationAmount}
									/>
								</div>
								<div>
									<label for="cotisationPaymentMethod" class="label text-xs">
										Règlement
									</label>
									<select
										id="cotisationPaymentMethod"
										name="cotisationPaymentMethod"
										class="input"
										bind:value={vals.cotisationPaymentMethod}
									>
										{#each paymentMethods as pm}
											<option value={pm.value}>{pm.label}</option>
										{/each}
									</select>
								</div>
							</div>
							<p class="text-xs text-primary/50 mt-2">
								Cotisation valable jusqu'au {formatDate(data.defaultEndDate)} (renouvelable
								librement les années suivantes).
							</p>
						</fieldset>

						<!-- Don optionnel -->
						<fieldset>
							<legend class="label">
								Don optionnel
								<span class="text-xs text-primary/40 font-normal">
									(ouvre droit à un reçu fiscal, réduction d'impôt de 66 %)
								</span>
							</legend>
							<div class="grid grid-cols-2 gap-4">
								<div>
									<label for="donAmount" class="label text-xs">Montant (€)</label>
									<input
										type="text"
										inputmode="decimal"
										id="donAmount"
										name="donAmount"
										class="input"
										placeholder="0"
										bind:value={vals.donAmount}
									/>
								</div>
								<div>
									<label for="donPaymentMethod" class="label text-xs">Règlement</label>
									<select
										id="donPaymentMethod"
										name="donPaymentMethod"
										class="input"
										bind:value={vals.donPaymentMethod}
									>
										{#each paymentMethods as pm}
											<option value={pm.value}>{pm.label}</option>
										{/each}
									</select>
								</div>
							</div>

							{#if showDonAddressInputs}
								<div class="mt-4 space-y-4">
									<p class="text-xs text-primary/60">
										Adresse pour le reçu fiscal (absente de votre fiche) :
									</p>
									<div>
										<label for="donAddress" class="label text-xs">Adresse</label>
										<input
											type="text"
											id="donAddress"
											name="donAddress"
											class="input"
											autocomplete="street-address"
											bind:value={vals.donAddress}
										/>
									</div>
									<div>
										<CityZipField
											bind:town={vals.donTown}
											bind:zip={vals.donZip}
											townName="donTown"
											zipName="donZip"
											idPrefix="don"
										/>
									</div>
								</div>
							{/if}
						</fieldset>
					{/if}

					<button type="button" class="btn-primary w-full text-base py-3" onclick={goToObject}>
						Continuer
					</button>
				</div>

				<!-- ---------- Vue « objet » (fiche objet minimale) ---------- -->
				<div class={view === 'object' ? 'space-y-6' : 'hidden'}>
					<fieldset>
						<legend class="label">Votre objet à réparer</legend>
						<p class="text-xs text-primary/60 mb-3">
							Cette fiche permet à l'accueil de vous orienter vers le bon réparateur.
						</p>
						<div>
							<label for="objectDescription" class="label text-xs">
								Description <span class="text-accent">*</span>
							</label>
							<input
								type="text"
								id="objectDescription"
								name="objectDescription"
								class="input"
								placeholder="Ex : Grille-pain Moulinex qui ne chauffe plus"
								bind:value={vals.objectDescription}
							/>
						</div>
						<div class="mt-4">
							<label for="category" class="label text-xs">Catégorie</label>
							<select id="category" name="category" class="input" bind:value={vals.category}>
								<option value="">— Choisir —</option>
								{#each categories as c}
									<option value={c.value}>{c.label}</option>
								{/each}
							</select>
						</div>
						<div class="mt-4">
							<label for="breakageDescription" class="label text-xs">
								Que se passe-t-il ? <span class="text-xs text-primary/40 font-normal">(optionnel)</span>
							</label>
							<textarea
								id="breakageDescription"
								name="breakageDescription"
								class="input"
								rows="3"
								placeholder="Ex : ne s'allume plus, voyants éteints"
								bind:value={vals.breakageDescription}
							></textarea>
						</div>
					</fieldset>

					<div class="flex gap-3">
						<button
							type="button"
							class="btn-outline flex-1"
							onclick={() => (viewOverride = 'details')}
						>
							Retour
						</button>
						<button type="submit" class="btn-primary flex-1 text-base py-3" disabled={loading}>
							{loading ? 'Enregistrement...' : 'Enregistrer'}
						</button>
					</div>
				</div>
			</form>
		{:else}
			<!-- ===================== Étape 1 : identification ===================== -->
			<div class="text-center mb-8">
				<h2 class="text-2xl font-black text-primary">Bienvenue au Repair Café !</h2>
				<p class="text-primary/70 mt-2">
					Quelques informations pour enregistrer votre arrivée et vous orienter vers une table de
					réparation.
				</p>
			</div>

			{#if lookup?.status === 'mismatch'}
				<div
					class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 mb-6"
					role="alert"
				>
					Ce email est déjà associé à un autre nom. Vérifiez votre saisie ou adressez-vous à
					l'accueil.
				</div>
			{/if}
			{#if errorMsg}
				<div
					class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 mb-6"
					role="alert"
				>
					{errorMsg}
				</div>
			{/if}

			<form
				method="POST"
				action="?/lookup"
				use:enhance={handleLookup}
				class="card p-6 sm:p-8 space-y-6"
			>
				<div>
					<label for="email" class="label">
						Votre email <span class="text-accent">*</span>
					</label>
					<input
						type="email"
						id="email"
						name="email"
						required
						class="input"
						autocomplete="email"
						placeholder="vous@exemple.fr"
						bind:value={vals.email}
					/>
					<p class="text-xs text-primary/50 mt-1">
						Il nous permet de retrouver votre fiche si vous êtes déjà adhérent.
					</p>
				</div>
				<div>
					<label for="lastname" class="label">
						Votre nom <span class="text-accent">*</span>
					</label>
					<input
						type="text"
						id="lastname"
						name="lastname"
						required
						class="input"
						autocomplete="family-name"
						bind:value={vals.lastname}
					/>
				</div>
				<button type="submit" class="btn-primary w-full text-base py-3" disabled={loading}>
					{loading ? 'Recherche...' : 'Continuer'}
				</button>
			</form>

			<!-- QR Code (pour affichage à l'accueil) -->
			<div class="mt-8 text-center">
				<button
					type="button"
					class="text-sm text-primary/40 hover:text-primary underline"
					onclick={() => (showQr = !showQr)}
				>
					{showQr ? 'Masquer' : 'Afficher'} le QR code de ce formulaire
				</button>
				{#if showQr}
					<div class="mt-4 inline-block bg-white p-4 rounded-card shadow-card">
						<img
							src={data.qrCodeDataUrl}
							alt="QR code vers le formulaire d'accueil"
							class="w-48 h-48"
						/>
						<p class="text-xs text-primary/40 mt-2 max-w-48">
							À imprimer et afficher à l'accueil pour faire remplir ce formulaire aux
							visiteurs.
						</p>
					</div>
				{/if}
			</div>
		{/if}

		{#if data.todaySession && !recap}
			<p class="text-center text-xs text-primary/40 mt-6">
				Permanence en cours : {formatDate(data.todaySession.date)}{#if data.todaySession.startTime}
					à partir de {formatTime(data.todaySession.startTime)}{/if}{#if data.todaySession.location}
					— {data.todaySession.location}{/if}
			</p>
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
