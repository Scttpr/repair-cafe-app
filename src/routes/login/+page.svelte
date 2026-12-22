<script lang="ts">
	import { enhance } from '$app/forms';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
	let loading = $state(false);
	let subtitle = $derived(data.assocTown || data.assocName);
</script>

<svelte:head>
	<title>Connexion — Repair Café</title>
</svelte:head>

<div class="min-h-screen flex flex-col items-center justify-center bg-primary px-4 py-12">
	<div class="w-full max-w-md">
		<div class="text-center mb-8">
			<a href="/" class="inline-block">
				<h1 class="text-4xl font-black text-white">Repair Café</h1>
				<p class="text-accent font-bold uppercase tracking-widest text-sm mt-1">{subtitle}</p>
			</a>
		</div>

		<div class="card p-8">
			{#if form?.success}
				<div class="text-center">
					<div class="w-16 h-16 mx-auto mb-4 rounded-full bg-green-100 flex items-center justify-center">
						<svg class="w-8 h-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
							<path stroke-linecap="round" stroke-linejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
						</svg>
					</div>
					<h2 class="text-xl font-black text-primary mb-2">Vérifiez votre boîte mail</h2>
					<p class="text-sm text-primary/70 mb-4">
						Un lien de connexion a été envoyé à <strong>{form.email}</strong>.
					</p>
					<p class="text-xs text-primary/50">
						Le lien est valable 15 minutes. Pensez à vérifier vos spams.
					</p>
				</div>
			{:else}
				<h2 class="text-xl font-black text-primary text-center mb-2">Connexion</h2>
				<p class="text-sm text-primary/60 text-center mb-6">
					Recevez un lien de connexion par email, sans mot de passe.
				</p>

				{#if data.verifyError && !form?.error}
					<div class="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700" role="alert">
						{data.verifyError}
					</div>
				{/if}

				{#if form?.error}
					<div class="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700" role="alert">
						{form.error}
					</div>
				{/if}

				<form
					method="POST"
					action="?/request"
					use:enhance={() => {
						loading = true;
						return async ({ update }) => {
							await update();
							loading = false;
						};
					}}
					class="space-y-4"
				>
					<input type="hidden" name="redirect" value={data.redirect} />
					<div>
						<label for="email" class="label">Adresse email</label>
						<input
							type="email"
							id="email"
							name="email"
							class="input"
							placeholder="vous@exemple.fr"
							required
							autocomplete="email"
							value={form?.email ?? ''}
						/>
					</div>

					<button type="submit" class="btn-primary w-full" disabled={loading}>
						{#if loading}
							<svg class="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
								<circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
								<path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
							</svg>
							Envoi en cours...
						{:else}
							Recevoir mon lien de connexion
						{/if}
					</button>
				</form>
			{/if}
		</div>

		<p class="text-center text-xs text-white/50 mt-6">
			Accès réservé aux membres du bureau.<br />
			<a href="/" class="underline hover:text-accent text-white/70">Retour à l'accueil</a>
		</p>
	</div>
</div>
