<script lang="ts">
	import type { Member } from '$lib/server/db/schema';

	// Props explicites : ce composant est partagé entre les routes new et [id]/edit,
	// il ne peut pas importer ./$types (réservé aux fichiers de routes).
	type Props = {
		data: {
			member?: Member | null;
			user?: { role: string; id: number } | null;
		};
		form?: {
			error?: string;
			values?: Record<string, string | boolean | null>;
		} | null;
	};

	let { data, form }: Props = $props();

	const member = $derived(data.member ?? undefined);
	const isEdit = $derived(!!member);

	let loading = $state(false);

	// Helper pour lire une valeur du formulaire en cas d'erreur de validation
	const fv = (key: string): string => {
		const v = form?.values?.[key];
		return typeof v === 'string' ? v : '';
	};
	const fb = (key: string): boolean => {
		const v = form?.values?.[key];
		return typeof v === 'boolean' ? v : false;
	};

	// Valeurs du formulaire (pré-remplies en édition) : capture intentionnelle
	// à l'initialisation, les champs sont ensuite édités par l'utilisateur.
	// svelte-ignore state_referenced_locally
	let firstname = $state(member?.firstname ?? fv('firstname'));
	// svelte-ignore state_referenced_locally
	let lastname = $state(member?.lastname ?? fv('lastname'));
	// svelte-ignore state_referenced_locally
	let email = $state(member?.email ?? fv('email'));
	// svelte-ignore state_referenced_locally
	let civility = $state(member?.civility ?? fv('civility'));
</script>

<svelte:head>
	<title>{isEdit ? 'Modifier' : 'Nouveau'} membre — Repair Café</title>
</svelte:head>

<div class="max-w-3xl mx-auto space-y-6">
	<!-- En-tête -->
	<div class="flex items-center gap-4">
		<a href={isEdit ? `/admin/members/${member!.id}` : '/admin/members'} class="btn-ghost px-2" aria-label="Retour">
			<svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
				<path stroke-linecap="round" stroke-linejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
			</svg>
		</a>
		<div>
			<h1 class="text-2xl font-black text-primary">
				{isEdit ? `Modifier ${member!.firstname} ${member!.lastname}` : 'Nouveau membre'}
			</h1>
		</div>
	</div>

	{#if form?.error}
		<div class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700" role="alert">
			{form.error}
		</div>
	{/if}

	<form method="POST" class="space-y-6">
		<!-- Identité -->
		<section class="card p-6 space-y-4">
			<h2 class="text-xl font-black text-primary">Identité</h2>

			<div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
				<div>
					<label for="civility" class="label">Civilité</label>
					<select id="civility" name="civility" bind:value={civility} class="input">
						<option value="">—</option>
						<option value="mr">M.</option>
						<option value="mme">Mme</option>
						<option value="mlle">Mlle</option>
					</select>
				</div>
				<div>
					<label for="firstname" class="label">Prénom <span class="text-red-500">*</span></label>
					<input
						type="text"
						id="firstname"
						name="firstname"
						bind:value={firstname}
						required
						class="input"
						autocomplete="given-name"
					/>
				</div>
				<div>
					<label for="lastname" class="label">Nom <span class="text-red-500">*</span></label>
					<input
						type="text"
						id="lastname"
						name="lastname"
						bind:value={lastname}
						required
						class="input"
						autocomplete="family-name"
					/>
				</div>
			</div>
		</section>

		<!-- Contact -->
		<section class="card p-6 space-y-4">
			<h2 class="text-xl font-black text-primary">Contact</h2>

			<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
				<div>
					<label for="email" class="label">Email</label>
					<input
						type="email"
						id="email"
						name="email"
						bind:value={email}
						class="input"
						autocomplete="email"
						placeholder="vous@exemple.fr"
					/>
				</div>
				<div>
					<label for="phoneMobile" class="label">Téléphone mobile</label>
					<input
						type="tel"
						id="phoneMobile"
						name="phoneMobile"
						value={member?.phoneMobile ?? fv('phoneMobile')}
						class="input"
						autocomplete="tel"
						placeholder="06 12 34 56 78"
					/>
				</div>
			</div>
		</section>

		<!-- Adresse -->
		<section class="card p-6 space-y-4">
			<h2 class="text-xl font-black text-primary">Adresse</h2>

			<div>
				<label for="address" class="label">Adresse</label>
				<textarea
					id="address"
					name="address"
					rows="2"
					class="input"
					autocomplete="street-address"
					placeholder="12 rue des lilas"
					value={member?.address ?? fv('address')}
				></textarea>
			</div>

			<div class="grid grid-cols-2 sm:grid-cols-3 gap-4">
				<div>
					<label for="zip" class="label">Code postal</label>
					<input
						type="text"
						id="zip"
						name="zip"
						value={member?.zip ?? fv('zip')}
						class="input"
						autocomplete="postal-code"
						placeholder="69000"
					/>
				</div>
				<div class="col-span-2 sm:col-span-1">
					<label for="town" class="label">Ville</label>
					<input
						type="text"
						id="town"
						name="town"
						value={member?.town ?? fv('town')}
						class="input"
						autocomplete="address-level2"
						placeholder="Lyon"
					/>
				</div>
			</div>
		</section>

		<!-- Adhésion -->
		<section class="card p-6 space-y-4">
			<h2 class="text-xl font-black text-primary">Adhésion</h2>

			<div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
				<div>
					<label for="status" class="label">Statut</label>
					<select
						id="status"
						name="status"
						value={member?.status ?? fv('status') ?? 'draft'}
						class="input"
					>
						<option value="draft">Brouillon</option>
						<option value="active">Actif</option>
						<option value="resigned">Résilié</option>
					</select>
				</div>
				<div>
					<label for="role" class="label">Rôle</label>
					<select
						id="role"
						name="role"
						value={member?.role ?? fv('role') ?? 'member'}
						class="input"
					>
						<option value="member">Membre</option>
						<option value="volunteer">Bénévole</option>
						<option value="board">Bureau</option>
					</select>
				</div>
				<div>
					<label for="membershipEndsAt" class="label">Fin d'adhésion</label>
					<input
						type="date"
						id="membershipEndsAt"
						name="membershipEndsAt"
						value={member?.membershipEndsAt ?? fv('membershipEndsAt')}
						class="input"
					/>
				</div>
			</div>
		</section>

		<!-- Consentements -->
		<section class="card p-6 space-y-4">
			<h2 class="text-xl font-black text-primary">Consentements (RGPD)</h2>

			<div class="space-y-3">
				<label class="flex items-center gap-3 cursor-pointer">
					<input
						type="checkbox"
						name="consentEmail"
						checked={member?.consentEmail ?? fb('consentEmail')}
						class="w-4 h-4 rounded border-lavender text-primary focus:ring-primary"
					/>
					<span class="text-sm text-primary">Accepte de recevoir des emails de l'association</span>
				</label>
				<label class="flex items-center gap-3 cursor-pointer">
					<input
						type="checkbox"
						name="consentSms"
						checked={member?.consentSms ?? fb('consentSms')}
						class="w-4 h-4 rounded border-lavender text-primary focus:ring-primary"
					/>
					<span class="text-sm text-primary">Accepte de recevoir des SMS de l'association</span>
				</label>
			</div>
		</section>

		<!-- Notes -->
		<section class="card p-6 space-y-4">
			<h2 class="text-xl font-black text-primary">Notes</h2>
			<div>
				<label for="notes" class="label">Notes libres (compétences, disponibilités, allergies...)</label>
				<textarea
					id="notes"
					name="notes"
					rows="3"
					class="input"
					placeholder="Ex: compétent en électronique, disponible le samedi après-midi..."
					value={member?.notes ?? fv('notes')}
				></textarea>
			</div>
		</section>

		<!-- Actions -->
		<div class="flex items-center justify-end gap-3">
			<a href={isEdit ? `/admin/members/${member!.id}` : '/admin/members'} class="btn-outline">Annuler</a>
			<button type="submit" class="btn-primary" disabled={loading}>
				{isEdit ? 'Enregistrer les modifications' : 'Créer le membre'}
			</button>
		</div>
	</form>
</div>
