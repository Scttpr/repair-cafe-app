<script lang="ts">
	import { enhance } from '$app/forms';
	import { USER_ROLE_LABELS } from '$lib/constants';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
	let loading = $state(false);
	let activeTab = $state<'association' | 'users'>('association');

	const roleLabels = USER_ROLE_LABELS;

	const settingLabels: Record<string, string> = {
		assoc_name: "Nom d'affichage",
		assoc_legal_name: 'Raison sociale (pour CERFA)',
		assoc_address: 'Adresse',
		assoc_zip: 'Code postal',
		assoc_town: 'Ville',
		assoc_email: 'Email de contact',
		assoc_siret: 'SIRET',
		assoc_rna: 'N° RNA',
		cerfa_prefix: 'Préfixe reçus fiscaux',
		default_membership_amount: 'Cotisation par défaut (€)',
		default_membership_duration_months: "Durée d'adhésion (mois)",
		default_session_location: 'Lieu des séances',
		default_session_start: 'Heure de début par défaut',
		default_session_end: 'Heure de fin par défaut'
	};
</script>

<svelte:head>
	<title>Paramètres — Repair Café</title>
</svelte:head>

{#if data.forbidden}
	<div class="card p-8 text-center max-w-lg mx-auto">
		<svg class="w-12 h-12 mx-auto text-primary/30 mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
			<path stroke-linecap="round" stroke-linejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
		</svg>
		<h1 class="font-black text-primary mb-2">Accès restreint</h1>
		<p class="text-sm text-primary/60">Seuls les administrateurs peuvent accéder aux paramètres.</p>
	</div>
{:else}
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
				{form.settingsUpdated ? 'Paramètres enregistrés.' : form.userAdded ? 'Utilisateur ajouté.' : 'Modification enregistrée.'}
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
						<p class="text-xs text-primary/60 mt-1">Ils reçoivent un magic link par email pour se connecter.</p>
					</div>
					<ul class="divide-y divide-lavender">
						{#each data.users as user (user.id)}
							<li class="px-6 py-4 flex items-center justify-between gap-4">
								<div class="min-w-0">
									<p class="font-medium text-primary">{user.name}</p>
									<p class="text-xs text-primary/40">{user.email}</p>
								</div>
								<div class="flex items-center gap-3 shrink-0">
									<span class="badge {user.role === 'admin' ? 'bg-primary-50 text-primary' : user.role === 'treasurer' ? 'bg-green-50 text-green-700' : 'bg-lavender text-primary/70'}">
										{roleLabels[user.role]}
									</span>
									{#if user.active}
										<span class="badge badge-active">Actif</span>
									{:else}
										<span class="badge badge-draft">Désactivé</span>
									{/if}
									{#if user.id !== data.user?.id}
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
							<label for="new-name" class="label">Nom</label>
							<input type="text" id="new-name" name="name" required class="input" placeholder="Prénom Nom" />
						</div>
						<div>
							<label for="new-email" class="label">Email</label>
							<input type="email" id="new-email" name="email" required class="input" placeholder="email@exemple.fr" />
						</div>
						<div>
							<label for="new-role" class="label">Rôle</label>
							<select id="new-role" name="role" class="input">
								<option value="viewer">Lecteur</option>
								<option value="volunteer">Bénévole</option>
								<option value="treasurer">Trésorier</option>
								<option value="admin">Administrateur</option>
							</select>
						</div>
						<button type="submit" class="btn-primary" disabled={loading}>Ajouter</button>
					</form>

					<div class="mt-4 text-xs text-primary/60 space-y-1">
						<p><strong>Lecteur</strong> : consultation uniquement.</p>
						<p><strong>Bénévole</strong> : saisie des réparations et participations lors des séances.</p>
						<p><strong>Trésorier</strong> : gestion des membres, cotisations et dons.</p>
						<p><strong>Administrateur</strong> : accès complet, y compris les paramètres.</p>
					</div>
				</section>
			</div>
		{/if}
	</div>
{/if}
