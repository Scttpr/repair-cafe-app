<script lang="ts">
	/**
	 * Champ « Ville » avec recherche automatique du code postal.
	 *
	 * Le visiteur tape le nom de sa commune (autocomplétion via l'API publique
	 * geo.api.gouv.fr) ; le code postal est déduit tout seul :
	 * - commune à CP unique  → CP affiché en lecture seule ;
	 * - commune à plusieurs CP (grandes villes) → liste de choix ;
	 * - homonymes (Saint-Denis…) → choix de la commune d'abord ;
	 * - API injoignable → saisie manuelle du CP en repli.
	 *
	 * Les valeurs sont soumises via des inputs cachés (townName / zipName) :
	 * le serveur reçoit toujours `town` + `zip` comme avant.
	 */

	interface Commune {
		nom: string;
		code: string;
		codesPostaux: string[];
		codeDepartement?: string;
	}

	let {
		town = $bindable(''),
		zip = $bindable(''),
		townName = 'town',
		zipName = 'zip',
		idPrefix = 'city',
		label = 'Ville'
	}: {
		town?: string;
		zip?: string;
		townName?: string;
		zipName?: string;
		idPrefix?: string;
		label?: string;
	} = $props();

	let query = $state(town);
	let communes = $state<Commune[]>([]);
	let homonyms = $state<Commune[]>([]);
	let cpOptions = $state<string[]>([]);
	let manualCp = $state(false);
	let loading = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	function normalize(s: string): string {
		return s
			.normalize('NFD')
			.replace(/[\u0300-\u036f]/g, '')
			.toLowerCase()
			.trim();
	}

	function applyCommune(c: Commune) {
		query = c.nom;
		town = c.nom;
		homonyms = [];
		if (c.codesPostaux.length === 1) {
			zip = c.codesPostaux[0];
			cpOptions = [];
		} else {
			zip = '';
			cpOptions = c.codesPostaux;
		}
	}

	function resolveExact() {
		const q = normalize(query);
		if (!q) return;
		const exact = communes.filter((c) => normalize(c.nom) === q);
		if (exact.length === 1) {
			applyCommune(exact[0]);
		} else if (exact.length > 1) {
			homonyms = exact;
			zip = '';
			cpOptions = [];
		}
	}

	async function searchCommunes(q: string) {
		loading = true;
		try {
			const res = await fetch(
				`https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(q)}&fields=nom,code,codesPostaux,codeDepartement&boost=population&limit=20`
			);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			communes = (await res.json()) as Commune[];
			resolveExact();
		} catch {
			// Repli : saisie manuelle du code postal
			manualCp = true;
		} finally {
			loading = false;
		}
	}

	function onInput() {
		town = query;
		homonyms = [];
		cpOptions = [];
		if (manualCp) return;
		zip = '';
		if (query.trim().length < 2) {
			communes = [];
			return;
		}
		clearTimeout(timer);
		timer = setTimeout(() => searchCommunes(query.trim()), 250);
	}

	function onHomonymChoice(code: string) {
		const c = homonyms.find((h) => h.code === code);
		if (c) applyCommune(c);
	}
</script>

<div>
	<label for={`${idPrefix}-town`} class="label text-xs">{label}</label>
	<input
		type="text"
		id={`${idPrefix}-town`}
		class="input"
		autocomplete="off"
		placeholder="Commencez à taper le nom de votre ville"
		bind:value={query}
		oninput={onInput}
		list={`${idPrefix}-communes`}
	/>
	<datalist id={`${idPrefix}-communes`}>
		{#each communes as c (c.code)}
			<option value={c.nom}>{c.nom} ({c.codeDepartement ?? ''})</option>
		{/each}
	</datalist>

	<!-- Soumission : le serveur reçoit toujours town + zip -->
	<input type="hidden" name={townName} value={town} />
	{#if !manualCp}
		<input type="hidden" name={zipName} value={zip} />
	{/if}

	<div class="mt-2 text-xs">
		{#if loading}
			<p class="text-primary/40">Recherche de la commune…</p>
		{:else if manualCp}
			<label for={`${idPrefix}-zip`} class="label text-xs">Code postal</label>
			<input
				type="text"
				id={`${idPrefix}-zip`}
				name={zipName}
				inputmode="numeric"
				class="input"
				bind:value={zip}
			/>
			<p class="text-primary/40 mt-1">
				Service de recherche indisponible — saisie manuelle du code postal.
			</p>
		{:else if homonyms.length > 1}
			<label for={`${idPrefix}-homonym`} class="label text-xs">
				Plusieurs communes portent ce nom
			</label>
			<select
				id={`${idPrefix}-homonym`}
				class="input"
				onchange={(e) => onHomonymChoice(e.currentTarget.value)}
			>
				<option value="">— Choisir —</option>
				{#each homonyms as c (c.code)}
					<option value={c.code}>
						{c.nom} ({c.codeDepartement ?? ''}) — {c.codesPostaux.join(', ')}
					</option>
				{/each}
			</select>
		{:else if cpOptions.length > 0}
			<label for={`${idPrefix}-cp`} class="label text-xs">Code postal</label>
			<select id={`${idPrefix}-cp`} class="input" bind:value={zip}>
				<option value="">— Choisir —</option>
				{#each cpOptions as cp}
					<option value={cp}>{cp}</option>
				{/each}
			</select>
		{:else if zip}
			<p class="text-primary/60">
				Code postal : <span class="font-bold text-primary">{zip}</span>
				<button
					type="button"
					class="underline ml-2 hover:text-primary"
					onclick={() => (manualCp = true)}
				>
					modifier
				</button>
			</p>
		{:else}
			<p class="text-primary/40">Le code postal sera trouvé automatiquement.</p>
		{/if}
	</div>
</div>
