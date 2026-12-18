<script lang="ts">
	import { enhance } from '$app/forms';
	import { PAYMENT_METHODS } from '$lib/constants';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
	let loading = $state(false);

	// Valeurs initiales du formulaire pré-remplies depuis le membre sélectionné :
	// capture intentionnelle à l'initialisation (l'utilisateur édite ensuite ces
	// champs, et onMemberChange les met à jour au changement de membre).
	// svelte-ignore state_referenced_locally
	let memberId = $state(String(data.preselectedMember?.id ?? ''));
	// svelte-ignore state_referenced_locally
	let donorFirstname = $state(data.preselectedMember?.firstname ?? '');
	// svelte-ignore state_referenced_locally
	let donorLastname = $state(data.preselectedMember?.lastname ?? '');
	// svelte-ignore state_referenced_locally
	let donorEmail = $state(data.preselectedMember?.email ?? '');
	// svelte-ignore state_referenced_locally
	let donorAddress = $state(data.preselectedMember?.address ?? '');
	// svelte-ignore state_referenced_locally
	let donorZip = $state(data.preselectedMember?.zip ?? '');
	// svelte-ignore state_referenced_locally
	let donorTown = $state(data.preselectedMember?.town ?? '');

	// Pré-remplir depuis un membre sélectionné
	function onMemberChange() {
		const m = data.activeMembers.find((x) => x.id === parseInt(memberId, 10));
		if (m) {
			donorFirstname = m.firstname;
			donorLastname = m.lastname;
			donorEmail = m.email || '';
			donorAddress = m.address || '';
			donorZip = m.zip || '';
			donorTown = m.town || '';
		}
	}
</script>

<svelte:head>
	<title>Nouveau don — Repair Café</title>
</svelte:head>

<div class="max-w-2xl mx-auto space-y-6">
	<div class="flex items-center gap-4">
		<a href="/admin/donations" class="btn-ghost px-2" aria-label="Retour">
			<svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
				<path stroke-linecap="round" stroke-linejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
			</svg>
		</a>
		<h1 class="text-2xl font-black text-primary">Nouveau don</h1>
	</div>

	{#if form?.error}
		<div class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700" role="alert">{form.error}</div>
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
		class="space-y-6"
	>
		<!-- Lien membre -->
		<section class="card p-6 space-y-4">
			<h2 class="text-xl font-black text-primary">Donateur</h2>
			<div>
				<label for="memberId" class="label">Membre existant (optionnel)</label>
				<select id="memberId" name="memberId" bind:value={memberId} onchange={onMemberChange} class="input">
					<option value="">— Donateur externe —</option>
					{#each data.activeMembers as m}
						<option value={m.id}>{m.lastname} {m.firstname}</option>
					{/each}
				</select>
				<p class="text-xs text-primary/40 mt-1">Sélectionner un membre pré-remplit ses coordonnées.</p>
			</div>

			<div class="grid grid-cols-2 gap-4">
				<div>
					<label for="donorFirstname" class="label">Prénom <span class="text-red-500">*</span></label>
					<input type="text" id="donorFirstname" name="donorFirstname" bind:value={donorFirstname} required class="input" />
				</div>
				<div>
					<label for="donorLastname" class="label">Nom <span class="text-red-500">*</span></label>
					<input type="text" id="donorLastname" name="donorLastname" bind:value={donorLastname} required class="input" />
				</div>
			</div>

			<div>
				<label for="donorEmail" class="label">Email (pour envoi du reçu)</label>
				<input type="email" id="donorEmail" name="donorEmail" bind:value={donorEmail} class="input" />
			</div>

			<div>
				<label for="donorAddress" class="label">Adresse <span class="text-xs text-primary/40">(nécessaire pour le reçu fiscal)</span></label>
				<textarea id="donorAddress" name="donorAddress" bind:value={donorAddress} rows="2" class="input"></textarea>
			</div>

			<div class="grid grid-cols-3 gap-4">
				<div>
					<label for="donorZip" class="label">Code postal</label>
					<input type="text" id="donorZip" name="donorZip" bind:value={donorZip} class="input" />
				</div>
				<div class="col-span-2">
					<label for="donorTown" class="label">Ville</label>
					<input type="text" id="donorTown" name="donorTown" bind:value={donorTown} class="input" />
				</div>
			</div>
		</section>

		<!-- Don -->
		<section class="card p-6 space-y-4">
			<h2 class="text-xl font-black text-primary">Don</h2>
			<div class="grid grid-cols-2 gap-4">
				<div>
					<label for="amount" class="label">Montant (€) <span class="text-red-500">*</span></label>
					<input type="number" id="amount" name="amount" min="0" step="0.01" required class="input" />
					<div class="flex gap-1.5 mt-2">
						{#each [5, 10, 20, 50] as preset}
							<button type="button" class="badge bg-lavender text-primary/70 hover:bg-primary-50 hover:text-primary cursor-pointer"
								onclick={(e) => { const input = document.getElementById('amount') as HTMLInputElement; if (input) input.value = String(preset); }}>
								{preset} €
							</button>
						{/each}
					</div>
				</div>
				<div>
					<label for="donationDate" class="label">Date du don <span class="text-red-500">*</span></label>
					<input type="date" id="donationDate" name="donationDate" value={data.today} required class="input" />
				</div>
			</div>

			<div>
				<label for="paymentMethod" class="label">Mode de paiement</label>
				<select id="paymentMethod" name="paymentMethod" class="input">
					{#each PAYMENT_METHODS as method}
						<option value={method.value}>{method.label}</option>
					{/each}
				</select>
			</div>

			<div>
				<label for="notes" class="label">Notes</label>
				<textarea id="notes" name="notes" rows="2" class="input"></textarea>
			</div>
		</section>

		<div class="flex items-center justify-end gap-3">
			<a href="/admin/donations" class="btn-outline">Annuler</a>
			<button type="submit" class="btn-primary" disabled={loading}>
				{loading ? 'Enregistrement...' : 'Enregistrer et générer le reçu fiscal'}
			</button>
		</div>
	</form>
</div>
