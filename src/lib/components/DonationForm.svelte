<script lang="ts">
	import { enhance } from '$app/forms';
	import { PAYMENT_METHODS, MEMBER_STATUS_LABELS } from '$lib/constants';

	interface DonorMember {
		id: number;
		firstname: string;
		lastname: string;
		email: string | null;
		address: string | null;
		zip: string | null;
		town: string | null;
		status: string;
	}

	interface DonationValues {
		memberId?: string | number | null;
		donorFirstname?: string | null;
		donorLastname?: string | null;
		donorEmail?: string | null;
		donorAddress?: string | null;
		donorZip?: string | null;
		donorTown?: string | null;
		amount?: string | number | null;
		donationDate?: string | null;
		paymentMethod?: string | null;
		notes?: string | null;
	}

	let {
		members,
		initial,
		submitLabel,
		action,
		cancelHref = '/admin/donations'
	}: {
		members: DonorMember[];
		initial: DonationValues;
		submitLabel: string;
		action?: string;
		cancelHref?: string;
	} = $props();

	let loading = $state(false);

	// Valeurs initiales capturées volontairement : l'utilisateur édite ensuite
	// ces champs, et onMemberChange les met à jour au changement de membre.
	/* svelte-ignore state_referenced_locally */
	let memberId = $state(String(initial.memberId ?? ''));
	/* svelte-ignore state_referenced_locally */
	let donorFirstname = $state(initial.donorFirstname ?? '');
	/* svelte-ignore state_referenced_locally */
	let donorLastname = $state(initial.donorLastname ?? '');
	/* svelte-ignore state_referenced_locally */
	let donorEmail = $state(initial.donorEmail ?? '');
	/* svelte-ignore state_referenced_locally */
	let donorAddress = $state(initial.donorAddress ?? '');
	/* svelte-ignore state_referenced_locally */
	let donorZip = $state(initial.donorZip ?? '');
	/* svelte-ignore state_referenced_locally */
	let donorTown = $state(initial.donorTown ?? '');
	/* svelte-ignore state_referenced_locally */
	let amount = $state(String(initial.amount ?? ''));

	// Pré-remplir depuis un membre sélectionné
	function onMemberChange() {
		const m = members.find((x) => x.id === parseInt(memberId, 10));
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

<form
	method="POST"
	{action}
	use:enhance={() => {
		loading = true;
		return async ({ update }) => {
			await update({ reset: false });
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
				{#each members as m (m.id)}
					<option value={String(m.id)}>
						{m.lastname} {m.firstname}{m.status !== 'active' ? ` (${MEMBER_STATUS_LABELS[m.status] ?? m.status})` : ''}
					</option>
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
				<input type="number" id="amount" name="amount" bind:value={amount} min="0" step="0.01" required class="input" />
				<div class="flex gap-1.5 mt-2">
					{#each [5, 10, 20, 50] as preset}
						<button type="button" class="badge bg-lavender text-primary/70 hover:bg-primary-50 hover:text-primary cursor-pointer"
							onclick={() => (amount = String(preset))}>
							{preset} €
						</button>
					{/each}
				</div>
			</div>
			<div>
				<label for="donationDate" class="label">Date du don <span class="text-red-500">*</span></label>
				<input type="date" id="donationDate" name="donationDate" value={initial.donationDate ?? ''} required class="input" />
			</div>
		</div>

		<div>
			<label for="paymentMethod" class="label">Mode de paiement</label>
			<select id="paymentMethod" name="paymentMethod" value={initial.paymentMethod ?? 'especes'} class="input">
				{#each PAYMENT_METHODS as method}
					<option value={method.value}>{method.label}</option>
				{/each}
			</select>
		</div>

		<div>
			<label for="notes" class="label">Notes</label>
			<textarea id="notes" name="notes" rows="2" class="input" value={initial.notes ?? ''}></textarea>
		</div>
	</section>

	<div class="flex items-center justify-end gap-3">
		<a href={cancelHref} class="btn-outline">Annuler</a>
		<button type="submit" class="btn-primary" disabled={loading}>
			{loading ? 'Enregistrement...' : submitLabel}
		</button>
	</div>
</form>
