<script lang="ts">
	import { enhance } from '$app/forms';
	import CityZipField from '$lib/components/CityZipField.svelte';
	import { formatDate, formatTime } from '$lib/format';
	import { REPAIR_CATEGORIES } from '$lib/constants';
	import type { ActionData, PageData } from './$types';
	import type { AccueilRecap } from './+page.server';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	interface AccueilActionData {
		error?: string;
		values?: Record<string, string | boolean | undefined>;
		success?: boolean;
		recap?: AccueilRecap;
	}

	const actionData = $derived((form ?? {}) as AccueilActionData);
	const recap = $derived(actionData.success ? actionData.recap : null);
	const subtitle = $derived(data.assocTown || data.assocName);
	let loading = $state(false);
	let showQr = $state(false);

	const fv = (key: string): string => {
		const value = actionData.values?.[key];
		return typeof value === 'string' ? value : '';
	};
	const fb = (key: string): boolean => actionData.values?.[key] === true;
	// svelte-ignore state_referenced_locally
	let town = $state(fv('town'));
	// svelte-ignore state_referenced_locally
	let zip = $state(fv('zip'));
	const categories = REPAIR_CATEGORIES;

	function formatExpiry(value: string): string {
		return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short' }).format(
			new Date(value)
		);
	}
</script>

<svelte:head>
	<title>Accueil — {data.assocName}</title>
	<meta name="description" content="Déposez votre arrivée en permanence, puis faites valider vos informations par l'accueil." />
</svelte:head>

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
					<h2 class="text-xl font-black text-primary">Merci {recap.firstname} !</h2>
					<p class="text-primary/70 mt-2">Votre demande n° {recap.requestId} est en attente de validation.</p>
				</div>

				<div class="rounded-lg bg-accent-50 border border-accent-200 px-4 py-3 text-sm text-accent-800 text-left">
					<strong>Aucun paiement n'est enregistré à cette étape.</strong> Présentez ce QR code à un membre de l'équipe.
					Après connexion, il vérifiera vos données avec vous, confirmera les éventuels règlements et vous orientera vers une table.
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
			<div class="text-center mb-8">
				<h2 class="text-2xl font-black text-primary">Bienvenue au Repair Café !</h2>
				<p class="text-primary/70 mt-2">
					Déclarez votre arrivée et votre objet. Un membre de l'équipe validera ensuite vos informations après scan du QR code.
				</p>
			</div>

			{#if actionData.error}
				<div class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 mb-6" role="alert">
					{actionData.error}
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
				<input type="hidden" name="clientRequestId" value={fv('clientRequestId') || data.requestKey} />

				<fieldset class="space-y-4">
					<legend class="label">Vos coordonnées</legend>
					<div class="grid grid-cols-2 gap-4">
						<div>
							<label for="firstname" class="label text-xs">Prénom <span class="text-accent">*</span></label>
							<input id="firstname" name="firstname" required maxlength="100" autocomplete="given-name" class="input" value={fv('firstname')} />
						</div>
						<div>
							<label for="lastname" class="label text-xs">Nom <span class="text-accent">*</span></label>
							<input id="lastname" name="lastname" required maxlength="100" autocomplete="family-name" class="input" value={fv('lastname')} />
						</div>
					</div>
					<div>
						<label for="email" class="label text-xs">Email <span class="text-accent">*</span></label>
						<input type="email" id="email" name="email" required autocomplete="email" class="input" value={fv('email')} />
					</div>
					<div>
						<label for="phoneMobile" class="label text-xs">Téléphone (optionnel)</label>
						<input type="tel" id="phoneMobile" name="phoneMobile" maxlength="20" autocomplete="tel" class="input" value={fv('phoneMobile')} />
					</div>
				</fieldset>

				<fieldset class="space-y-4">
					<legend class="label">Adresse (nécessaire uniquement pour un reçu fiscal)</legend>
					<div>
						<label for="address" class="label text-xs">Adresse</label>
						<input id="address" name="address" maxlength="300" autocomplete="street-address" class="input" value={fv('address')} />
					</div>
					<CityZipField bind:town bind:zip idPrefix="identity" />
				</fieldset>

				<fieldset class="space-y-4">
					<legend class="label">Déclarations à confirmer sur place</legend>
					<p class="text-xs text-primary/60">Ces montants ne sont pas encaissés en ligne. L'accueil les vérifiera avant toute écriture comptable.</p>
					<div class="grid grid-cols-2 gap-4">
						<div>
							<label for="cotisationAmount" class="label text-xs">Cotisation déclarée (€)</label>
							<input id="cotisationAmount" name="cotisationAmount" inputmode="decimal" class="input" value={fv('cotisationAmount')} />
						</div>
						<div>
							<label for="donAmount" class="label text-xs">Don déclaré (€)</label>
							<input id="donAmount" name="donAmount" inputmode="decimal" class="input" value={fv('donAmount')} />
						</div>
					</div>
				</fieldset>

				<fieldset class="space-y-4">
					<legend class="label">Votre objet à réparer <span class="text-accent">*</span></legend>
					<div>
						<label for="objectDescription" class="label text-xs">Description <span class="text-accent">*</span></label>
						<input id="objectDescription" name="objectDescription" required maxlength="300" class="input" value={fv('objectDescription')} placeholder="Ex : grille-pain qui ne chauffe plus" />
					</div>
					<div>
						<label for="category" class="label text-xs">Catégorie</label>
						<select id="category" name="category" class="input" value={fv('category')}>
							<option value="">— Choisir —</option>
							{#each categories as category}
								<option value={category.value}>{category.label}</option>
							{/each}
						</select>
					</div>
					<div>
						<label for="breakageDescription" class="label text-xs">Que se passe-t-il ?</label>
						<textarea id="breakageDescription" name="breakageDescription" rows="3" maxlength="1000" class="input">{fv('breakageDescription')}</textarea>
					</div>
				</fieldset>

				<label class="flex items-start gap-3 cursor-pointer">
					<input type="checkbox" name="consentEmail" checked={fb('consentEmail')} class="w-4 h-4 mt-1 rounded border-lavender text-primary" />
					<span class="text-sm text-primary/70">J'accepte de recevoir les communications de l'association. Ce choix pourra être vérifié et modifié par l'accueil.</span>
				</label>

				<button type="submit" class="btn-primary w-full text-base py-3" disabled={loading}>
					{loading ? 'Enregistrement de la demande...' : 'Déposer ma demande et afficher le QR code'}
				</button>
			</form>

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
