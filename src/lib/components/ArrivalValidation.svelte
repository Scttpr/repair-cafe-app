<script lang="ts">
	import { enhance } from '$app/forms';
	import { formatDate } from '$lib/format';
	import { ARRIVAL_STATUS_LABELS, PAYMENT_METHODS, REPAIR_CATEGORIES } from '$lib/constants';
	import type { ArrivalPageData } from '$lib/server/arrival-page';

	/**
	 * Page de validation d'une demande d'accueil, partagée par
	 * /admin/arrivals/[token] (QR scanné) et /admin/arrivals/requests/[id] (liste).
	 */
	let { data, form }: { data: ArrivalPageData & { assocName: string }; form: unknown } = $props();

	interface ArrivalActionData {
		error?: string;
		values?: Record<string, string | boolean | undefined>;
		success?: boolean;
		validated?: boolean;
		rejected?: boolean;
		memberId?: number;
		tableCreated?: boolean;
		createdTableId?: number;
		repairId?: number;
		sessionId?: number;
		tableId?: number;
		cerfaNumber?: number | null;
		cerfaEmailSent?: boolean;
		warning?: string | null;
	}

	const actionData = $derived((form ?? {}) as ArrivalActionData);
	const request = $derived(data.request);
	const field = (key: string, fallback: string | number | null = ''): string => {
		const values = actionData.values;
		if (values && key in values) return String(values[key] ?? '');
		return fallback === null ? '' : String(fallback);
	};
	// svelte-ignore state_referenced_locally
	let selectedSessionId = $state(
		field('sessionId', request.sessionId ?? data.sessions[0]?.id ?? '')
	);
	// svelte-ignore state_referenced_locally
	let selectedTableId = $state(field('tableId', request.tableId ?? ''));
	let loading = $state(false);
	let creatingTable = $state(false);

	const availableTables = $derived(
		data.tables.filter((table) => table.sessionId === Number(selectedSessionId))
	);
	const needsCotisation = $derived(!data.matchedMember || !data.matchedMember.cotisationAjour);
	const paymentMethods = PAYMENT_METHODS;
	const categories = REPAIR_CATEGORIES;
	const statusLabels = ARRIVAL_STATUS_LABELS;
</script>

<svelte:head>
	<title>Validation accueil #{request.id} — {data.assocName}</title>
</svelte:head>

<div class="max-w-4xl mx-auto space-y-6">
	<div class="flex items-center justify-between gap-4">
		<div>
			<a href="/admin/arrivals" class="text-sm text-primary/60 hover:text-primary">← Demandes d'accueil</a>
			<span class="text-primary/30 mx-1">·</span>
			<a href="/admin/arrivals/scan" class="text-sm text-primary/60 hover:text-primary">Scanner un QR code</a>
			<h1 class="text-2xl font-black text-primary mt-1">Demande d'accueil #{request.id}</h1>
			<p class="text-sm text-primary/60">Déposée le {request.createdAt.toLocaleString('fr-FR')} · expire le {request.expiresAt.toLocaleString('fr-FR')}</p>
		</div>
		<span class="badge {request.status === 'validated' ? 'badge-active' : request.status === 'pending' ? 'badge-draft' : 'badge-resigned'}">
			{statusLabels[request.status]}
		</span>
	</div>

	{#if actionData.error}
		<div class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700" role="alert">{actionData.error}</div>
	{/if}
	{#if actionData.warning}
		<div class="rounded-lg bg-accent-50 border border-accent-200 px-4 py-3 text-sm text-accent-800" role="alert">{actionData.warning}</div>
	{/if}
	{#if actionData.validated}
		<div class="rounded-lg bg-green-50 border border-green-200 px-4 py-3 text-sm text-green-800" role="status">
			Profil validé et visiteur orienté. Réparation #{actionData.repairId}.
			{#if actionData.cerfaNumber}Reçu fiscal n° {actionData.cerfaNumber} généré{actionData.cerfaEmailSent ? ' et envoyé' : ''}.{/if}
		</div>
	{/if}
	{#if actionData.rejected}
		<div class="rounded-lg bg-green-50 border border-green-200 px-4 py-3 text-sm text-green-800" role="status">Demande refusée sans créer de données métier.</div>
	{/if}

	{#if request.status === 'validated'}
		<section class="card p-6 space-y-4">
			<h2 class="text-xl font-black text-primary">Accueil validé</h2>
			<p class="text-sm text-primary/70">Cette demande a déjà été traitée. Le QR code ne permet plus de nouvelle écriture.</p>
			<div class="flex flex-wrap gap-3">
				{#if request.memberId}<a class="btn-outline" href="/admin/members/{request.memberId}">Voir le membre</a>{/if}
				{#if request.repairId}<a class="btn-primary" href="/admin/repairs/{request.repairId}">Ouvrir la réparation</a>{/if}
				{#if request.sessionId}<a class="btn-outline" href="/admin/sessions/{request.sessionId}">Voir la séance</a>{/if}
			</div>
		</section>
	{:else if request.status === 'rejected'}
		<section class="card p-6">
			<h2 class="text-xl font-black text-primary">Demande refusée</h2>
			<p class="text-sm text-primary/70 mt-2">Motif : {request.rejectionReason || 'non précisé'}</p>
		</section>
	{:else if request.status === 'expired'}
		<section class="card p-6">
			<h2 class="text-xl font-black text-primary">Demande expirée</h2>
			<p class="text-sm text-primary/70 mt-2">Le visiteur doit déposer une nouvelle demande. Aucune donnée métier n'a été créée.</p>
		</section>
	{:else}
		{#if data.matchedMember}
			<div class="rounded-lg bg-primary-50 border border-primary/20 px-4 py-3 text-sm text-primary">
				Fiche existante détectée : <a class="font-bold underline" href="/admin/members/{data.matchedMember.id}">{data.matchedMember.firstname} {data.matchedMember.lastname}</a>.
				{#if data.matchedMember.deletedAt}
					Elle est archivée. Sa validation la réactivera.
				{/if}
				{#if data.matchedMember.membershipEndsAt}Cotisation : {data.matchedMember.cotisationAjour ? 'à jour' : 'expirée'} jusqu'au {formatDate(data.matchedMember.membershipEndsAt)}.{/if}
			</div>
		{:else}
			<div class="rounded-lg bg-accent-50 border border-accent-200 px-4 py-3 text-sm text-accent-800">Aucune fiche membre existante pour cet email. La validation créera une nouvelle fiche après votre vérification.</div>
			{#if data.possibleDuplicates.length > 0}
				<div class="rounded-lg bg-accent-50 border border-accent-300 px-4 py-3 text-sm text-accent-800" role="alert">
					<p class="font-bold">Fiches proches détectées — vérifiez qu'il ne s'agit pas d'un doublon avant de valider :</p>
					<ul class="mt-2 list-disc pl-5 space-y-1">
						{#each data.possibleDuplicates as duplicate}
							<li>
								<a class="font-bold underline" href="/admin/members/{duplicate.id}">{duplicate.firstname} {duplicate.lastname}</a>
								{#if duplicate.email}<span> — {duplicate.email}</span>{/if}
								<span class="text-accent-700">({duplicate.reason}{duplicate.deletedAt ? ', fiche archivée' : ''})</span>
							</li>
						{/each}
					</ul>
				</div>
			{/if}
		{/if}

		<form
			method="POST"
			action="?/validate"
			use:enhance={() => {
				loading = true;
				return async ({ update }) => {
					await update();
					loading = false;
				};
			}}
			class="space-y-6"
		>
			<section class="card p-6 space-y-4">
				<h2 class="text-xl font-black text-primary">1. Vérifier le profil</h2>
				<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
					<div><label for="firstname" class="label">Prénom</label><input id="firstname" name="firstname" required class="input" value={field('firstname', request.firstname)} /></div>
					<div><label for="lastname" class="label">Nom</label><input id="lastname" name="lastname" required class="input" value={field('lastname', request.lastname)} /></div>
					<div><label for="email" class="label">Email</label><input type="email" id="email" name="email" required class="input" value={field('email', request.email)} /></div>
					<div><label for="phoneMobile" class="label">Téléphone</label><input id="phoneMobile" name="phoneMobile" class="input" value={field('phoneMobile', request.phoneMobile)} /></div>
				</div>
				<div><label for="address" class="label">Adresse</label><input id="address" name="address" class="input" value={field('address', request.address)} /></div>
				<div class="grid grid-cols-2 gap-4">
					<div><label for="zip" class="label">Code postal</label><input id="zip" name="zip" class="input" value={field('zip', request.zip)} /></div>
					<div><label for="town" class="label">Ville</label><input id="town" name="town" class="input" value={field('town', request.town)} /></div>
				</div>
				<label class="flex items-center gap-3"><input type="checkbox" name="consentEmail" checked={actionData.values ? field('consentEmail', '') === 'true' : request.consentEmail} class="w-4 h-4" /> Consentement aux emails confirmé</label>
			</section>

			<section class="card p-6 space-y-4">
				<h2 class="text-xl font-black text-primary">2. Confirmer les règlements éventuels</h2>
				<p class="text-xs text-primary/60">Les montants déclarés par le visiteur ne sont pas des paiements. Ne saisissez que ce qui a réellement été encaissé.</p>
				<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
					<div><label for="cotisationAmount" class="label">Cotisation encaissée (€)</label><input id="cotisationAmount" name="cotisationAmount" inputmode="decimal" class="input" value={field('cotisationAmount', request.cotisationAmount ?? (needsCotisation ? data.defaultAmount : ''))} /></div>
					<div><label for="cotisationPaymentMethod" class="label">Moyen de paiement</label><select id="cotisationPaymentMethod" name="cotisationPaymentMethod" class="input" value={field('cotisationPaymentMethod', request.cotisationPaymentMethod ?? 'especes')}>{#each paymentMethods as method}<option value={method.value}>{method.label}</option>{/each}</select></div>
					<div><label for="cotisationStartDate" class="label">Début</label><input type="date" id="cotisationStartDate" name="cotisationStartDate" required class="input" value={field('cotisationStartDate', data.defaults.startDate)} /></div>
					<div><label for="cotisationEndDate" class="label">Fin</label><input type="date" id="cotisationEndDate" name="cotisationEndDate" required class="input" value={field('cotisationEndDate', data.defaults.endDate)} /></div>
					<div><label for="cotisationPaymentDate" class="label">Date de paiement</label><input type="date" id="cotisationPaymentDate" name="cotisationPaymentDate" class="input" value={field('cotisationPaymentDate', data.defaults.startDate)} /></div>
					<div><label for="donAmount" class="label">Don encaissé (€)</label><input id="donAmount" name="donAmount" inputmode="decimal" class="input" value={field('donAmount', request.donAmount ?? '')} /></div>
					<div><label for="donPaymentMethod" class="label">Moyen de paiement du don</label><select id="donPaymentMethod" name="donPaymentMethod" class="input" value={field('donPaymentMethod', request.donPaymentMethod ?? 'especes')}>{#each paymentMethods as method}<option value={method.value}>{method.label}</option>{/each}</select></div>
				</div>
				<div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
					<div><label for="donAddress" class="label">Adresse du reçu</label><input id="donAddress" name="donAddress" class="input" value={field('donAddress', request.donAddress ?? request.address)} /></div>
					<div><label for="donZip" class="label">CP</label><input id="donZip" name="donZip" class="input" value={field('donZip', request.donZip ?? request.zip)} /></div>
					<div><label for="donTown" class="label">Ville</label><input id="donTown" name="donTown" class="input" value={field('donTown', request.donTown ?? request.town)} /></div>
				</div>
			</section>

			<section class="card p-6 space-y-4">
				<h2 class="text-xl font-black text-primary">3. Vérifier l'objet et orienter</h2>
				<div><label for="objectDescription" class="label">Objet</label><input id="objectDescription" name="objectDescription" required class="input" value={field('objectDescription', request.objectDescription)} /></div>
				<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
					<div><label for="category" class="label">Catégorie</label><select id="category" name="category" class="input" value={field('category', request.category ?? '')}><option value="">—</option>{#each categories as category}<option value={category.value}>{category.label}</option>{/each}</select></div>
					<div><label for="sessionId" class="label">Séance</label><select id="sessionId" name="sessionId" required class="input" bind:value={selectedSessionId} onchange={() => (selectedTableId = '')}>{#each data.sessions as session}<option value={session.id}>{formatDate(session.date)} — {session.location || 'Lieu à définir'}</option>{/each}</select></div>
					<div><label for="tableId" class="label">Table d'orientation</label><select id="tableId" name="tableId" required class="input" bind:value={selectedTableId}><option value="">— Choisir une table —</option>{#each availableTables as table}<option value={table.id}>{table.name}</option>{/each}</select></div>
				</div>
				{#if selectedSessionId && availableTables.length === 0}
					<p class="text-sm text-accent-700">Aucune table pour cette séance. Créez-en une ci-dessous, ou <a class="underline" href="/admin/sessions/{selectedSessionId}">gérez les tables dans la feuille de séance</a>.</p>
				{/if}
				<div><label for="breakageDescription" class="label">Panne déclarée</label><textarea id="breakageDescription" name="breakageDescription" rows="2" class="input">{field('breakageDescription', request.breakageDescription)}</textarea></div>
				<div><label for="notes" class="label">Notes de validation</label><textarea id="notes" name="notes" rows="2" class="input">{field('notes', '')}</textarea></div>
			</section>

			<button type="submit" class="btn-primary w-full text-base py-3" disabled={loading || !selectedSessionId || !selectedTableId}>
				{loading ? 'Validation en cours...' : 'Valider le profil et orienter vers cette table'}
			</button>
		</form>

		{#if selectedSessionId && availableTables.length === 0}
			<form
				method="POST"
				action="?/createTable"
				use:enhance={() => {
					creatingTable = true;
					return async ({ result, update }) => {
						await update({ reset: false });
						creatingTable = false;
						if (result.type === 'success' && typeof result.data?.createdTableId === 'number') {
							selectedTableId = String(result.data.createdTableId);
						}
					};
				}}
				class="card p-4 space-y-3 border-primary/20 bg-primary-50/30"
			>
				<h2 class="text-lg font-black text-primary">Créer une table pour cette séance</h2>
				<input type="hidden" name="sessionId" value={selectedSessionId} />
				<div class="flex flex-col sm:flex-row gap-3">
					<input name="name" required maxlength="100" class="input flex-1" value="Table 1" aria-label="Nom de la nouvelle table" />
					<button type="submit" class="btn-outline" disabled={creatingTable}>
						{creatingTable ? 'Création...' : 'Créer la table'}
					</button>
				</div>
			</form>
		{/if}

		<form method="POST" action="?/reject" use:enhance class="card p-6 space-y-3 border-red-200">
			<h2 class="text-lg font-black text-red-700">Refuser la demande</h2>
			<p class="text-xs text-primary/60">Le refus ne crée ni membre, ni paiement, ni réparation.</p>
			<div class="flex flex-col sm:flex-row gap-3">
				<input name="reason" required minlength="3" maxlength="500" class="input flex-1" placeholder="Motif du refus" aria-label="Motif du refus" />
				<button type="submit" class="btn-danger">Refuser sans valider</button>
			</div>
		</form>
	{/if}
</div>
