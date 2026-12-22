<script lang="ts">
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	let loading = $state(false);
</script>

<svelte:head>
	<title>Confirmer la connexion — Repair Café</title>
</svelte:head>

<div class="min-h-screen flex flex-col items-center justify-center bg-primary px-4 py-12">
	<div class="w-full max-w-md">
		<div class="text-center mb-8">
			<h1 class="text-4xl font-black text-white">Repair Café</h1>
		</div>

		<div class="card p-8 text-center">
			<h2 class="text-xl font-black text-primary mb-2">Confirmer la connexion</h2>
			<p class="text-sm text-primary/60 mb-6">
				Cliquez sur le bouton ci-dessous pour terminer votre connexion.
			</p>
			<form method="POST" onsubmit={() => (loading = true)}>
				<input type="hidden" name="token" value={data.token} />
				<input type="hidden" name="redirect" value={data.redirectTo} />
				<button type="submit" class="btn-primary w-full" disabled={loading}>
					{loading ? 'Connexion…' : 'Me connecter'}
				</button>
			</form>
		</div>
	</div>
</div>
