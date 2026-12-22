<script lang="ts">
	import { enhance } from '$app/forms';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
	let loading = $state(false);
	let activeTab = $state<'association' | 'users'>('association');

	const settingLabels: Record<string, string> = {
		assoc_name: "Nom d'affichage",
		assoc_legal_name: 'Raison sociale (pour CERFA)',
		assoc_address: 'Adresse',
		assoc_zip: 'Code postal',
		assoc_town: 'Ville',
		assoc_email: 'Email de contact',
		assoc_siret: 'SIRET',
		assoc_rna: 'N° RNA',
		assoc_object: "Objet de l'association (reçus fiscaux)",
		cerfa_prefix: 'Préfixe reçus fiscaux',
		default_membership_amount: 'Cotisation par défaut (€)',
		default_membership_duration_months: "Durée d'adhésion (mois)",
		default_session_location: 'Lieu des séances',
		default_session_start: 'Heure de début par défaut',
		default_session_end: 'Heure de fin par défaut',
		co2_factor_kg_per_kg: 'Facteur CO₂ évité par kg d’objet (estimation)'
	};
</script>

<svelte:head>
	<title>Paramètres — Repair Café</title>
</svelte:head>

<div class="space-y-6">
		<div>
			<h1 class="text-2xl font-black text-primary">Paramètres</h1>
			<p class="text-sm text-primary/60 mt-1">Configuration de l'application et de l'association.</p>
		</div>

		{#if form?.error}
			<div class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700" role="alert">{form.error}</div>
		{/if}
		{#if form?.success}
			<div class="rounded-lg bg-green-50 border border-green-200 px-4 py-3 text-sm text-green-700" role="alert">
				{form.settingsUpdated ? 'Paramètres enregistrés.' : form.userAdded ? 'Utilisateur ajouté.' : form.userLinked ? 'Compte lié à la fiche membre.' : 'Modification enregistrée.'}
			</div>
		{/if}

		<!-- Onglets -->
		<div class="border-b border-lavender">
			<nav class="flex gap-1 -mb-px">
				<button
					type="button"
					class="px-4 py-2.5 text-sm font-medium border-b-2 transition-colors {activeTab === 'association' ? 'border-primary text-primary' : 'border-transparent text-primary/60 hover:text-primary'}"
					onclick={() => (activeTab = 'association')}
				>Association</button>
				<button
					type="button"
					class="px-4 py-2.5 text-sm font-medium border-b-2 transition-colors {activeTab === 'users' ? 'border-primary text-primary' : 'border-transparent text-primary/60 hover:text-primary'}"
					onclick={() => (activeTab = 'users')}
				>Utilisateurs ({data.users.length})</button>
			</nav>
		</div>

		{#if activeTab === 'association'}
			<form
				method="POST"
				action="?/updateSettings"
				use:enhance={() => {
					loading = true;
					return async ({ update }) => { await update(); loading = false; };
				}}
				class="space-y-6"
			>
				<!-- Association -->
				<section class="card p-6 space-y-4">
					<h2 class="text-xl font-black text-primary">Informations de l'association</h2>
					<p class="text-xs text-primary/60">Ces informations figurent sur les reçus fiscaux (CERFA).</p>
					<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
						{#each data.settings.association as s (s.key)}
							<div class={s.key === 'assoc_address' || s.key === 'assoc_legal_name' ? 'sm:col-span-2' : ''}>
								<label for="setting_{s.key}" class="label">{settingLabels[s.key] || s.key}</label>
								{#if s.key === 'assoc_address'}
									<textarea id="setting_{s.key}" name="setting_{s.key}" rows="2" class="input" value={s.value || ''}></textarea>
								{:else}
									<input type="text" id="setting_{s.key}" name="setting_{s.key}" class="input" value={s.value || ''} />
								{/if}
							</div>
						{/each}
					</div>
				</section>

				<!-- Reçus fiscaux -->
				<section class="card p-6 space-y-4">
					<h2 class="text-xl font-black text-primary">Reçus fiscaux (CERFA)</h2>
					<div class="grid grid-cols-1 gap-4">
						{#each data.settings.cerfa as s (s.key)}
							<div>
								<label for="setting_{s.key}" class="label">{settingLabels[s.key] || s.key}</label>
								{#if s.key === 'assoc_object'}
									<textarea id="setting_{s.key}" name="setting_{s.key}" rows="2" class="input" value={s.value || ''}></textarea>
									<p class="text-xs text-primary/60 mt-1">
										Optionnel. Si vide, le reçu indique : « association d'intérêt général — réparation,
										réutilisation, sensibilisation ». Les reçus déjà émis ne changent pas.
									</p>
								{:else}
									<input type="text" id="setting_{s.key}" name="setting_{s.key}" class="input" value={s.value || ''} />
									<p class="text-xs text-primary/60 mt-1">
										Préfixe du numéro d'ordre, figé à l'émission de chaque reçu.
									</p>
								{/if}
							</div>
						{/each}
					</div>
				</section>

				<!-- Valeurs par défaut -->
				<section class="card p-6 space-y-4">
					<h2 class="text-xl font-black text-primary">Valeurs par défaut</h2>
					<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
						{#each [...data.settings.membership, ...data.settings.session] as s (s.key)}
							<div class={s.key === 'default_session_location' ? 'sm:col-span-2' : ''}>
								<label for="setting_{s.key}" class="label">{settingLabels[s.key] || s.key}</label>
								<input type="text" id="setting_{s.key}" name="setting_{s.key}" class="input" value={s.value || ''} />
							</div>
						{/each}
					</div>
				</section>

				<div class="flex justify-end">
					<button type="submit" class="btn-primary" disabled={loading}>
						{loading ? 'Enregistrement...' : 'Enregistrer les paramètres'}
					</button>
				</div>
			</form>

		{:else if activeTab === 'users'}
			<div class="space-y-6">
				<!-- Liste utilisateurs -->
				<section class="card overflow-hidden">
					<div class="px-6 py-4 border-b border-lavender">
						<h2 class="text-xl font-black text-primary">Utilisateurs de l'application</h2>
						<p class="text-xs text-primary/60 mt-1">
							Chaque compte appartient à un membre du bureau actif et donne accès à toute
							l'application. Connexion par lien magique envoyé par email.
						</p>
					</div>
					<ul class="divide-y divide-lavender">
						{#each data.users as user (user.id)}
							<li class="px-6 py-4 flex items-center justify-between gap-4">
								<div class="min-w-0">
									<p class="font-medium text-primary">{user.name}</p>
									<p class="text-xs text-primary/40">{user.email}</p>
									{#if user.member}
										<p class="text-xs text-primary/40">
											Fiche : <a class="underline" href="/admin/members/{user.member.id}">{user.member.firstname}
											{user.member.lastname}</a>
											{#if !user.memberEligible}
												<span class="text-accent-700">— n'est plus membre du bureau actif</span>
											{/if}
										</p>
									{:else if user.memberId}
										<p class="text-xs text-accent-700">Fiche membre archivée</p>
									{:else}
										<p class="text-xs text-accent-700">Non lié à une fiche</p>
										{#if data.eligibleMembers.length > 0}
											<form method="POST" action="?/linkMember" use:enhance class="mt-2 flex items-center gap-2">
												<input type="hidden" name="userId" value={user.id} />
												<label for="link-member-{user.id}" class="sr-only">Fiche à lier</label>
												<select id="link-member-{user.id}" name="memberId" required class="input text-xs py-1">
													<option value="" disabled selected>Lier à une fiche du bureau…</option>
													{#each data.eligibleMembers as m (m.id)}
														<option value={m.id}>{m.firstname} {m.lastname}</option>
													{/each}
												</select>
												<button type="submit" class="btn-ghost text-xs px-2 py-1">Lier</button>
											</form>
										{/if}
									{/if}
								</div>
								<div class="flex items-center gap-3 shrink-0">
									{#if user.active}
										<span class="badge badge-active">Actif</span>
									{:else}
										<span class="badge badge-draft">Désactivé</span>
									{/if}
									{#if user.id !== data.user?.id && (user.active || user.memberEligible)}
										<form method="POST" action="?/toggleUser" use:enhance>
											<input type="hidden" name="userId" value={user.id} />
											<input type="hidden" name="active" value={!user.active} />
											<button type="submit" class="btn-ghost text-xs px-2 py-1">
												{user.active ? 'Désactiver' : 'Activer'}
											</button>
										</form>
									{/if}
								</div>
							</li>
						{/each}
					</ul>
				</section>

				<!-- Ajouter un utilisateur -->
				<section class="card p-6">
					<h2 class="font-black text-primary mb-4">Ajouter un utilisateur</h2>
					<form
						method="POST"
						action="?/addUser"
						use:enhance={() => {
							loading = true;
							return async ({ update }) => { await update(); loading = false; };
						}}
						class="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end"
					>
						<div>
							<label for="new-member" class="label">Membre du bureau</label>
							<select id="new-member" name="memberId" required class="input">
								<option value="" disabled selected>Choisir une fiche…</option>
								{#each data.eligibleMembers as m (m.id)}
									<option value={m.id}>{m.firstname} {m.lastname}</option>
								{/each}
							</select>
						</div>
						<div>
							<label for="new-name" class="label">Nom</label>
							<input
								type="text"
								id="new-name"
								name="name"
								class="input"
								placeholder="Auto : nom de la fiche"
							/>
						</div>
						<div>
							<label for="new-email" class="label">Email</label>
							<input
								type="email"
								id="new-email"
								name="email"
								class="input"
								placeholder="Auto : email de la fiche"
							/>
						</div>
						<button
							type="submit"
							class="btn-primary"
							disabled={loading || data.eligibleMembers.length === 0}>Ajouter</button
						>
					</form>

					{#if data.eligibleMembers.length === 0}
						<p class="mt-4 text-xs text-primary/60">
							Aucun membre du bureau actif sans compte : passez d'abord une fiche au rôle «
							Bureau » depuis sa page membre.
						</p>
					{/if}

					<div class="mt-4 text-xs text-primary/60 space-y-1">
						<p>
							Seuls les membres du bureau actifs peuvent avoir un compte, et tout compte a
							tous les droits.
						</p>
						<p>
							Le compte suit la fiche : si elle n'est plus « Bureau », plus active ou est
							archivée, le compte est désactivé automatiquement. Il n'est jamais réactivé
							sans action de votre part.
						</p>
						<p>
							Email et nom sont repris de la fiche membre si les champs sont laissés vides.
							Un seul compte par membre.
						</p>
						<p>Pour retirer l'accès, désactivez le compte dans la liste ci-dessus.</p>
					</div>
				</section>
			</div>
		{/if}
	</div>
