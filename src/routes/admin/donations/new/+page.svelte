<script lang="ts">
	import DonationForm from '$lib/components/DonationForm.svelte';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	// En cas d'erreur de validation, on réaffiche les valeurs saisies.
	const initial = $derived(form && 'values' in form && form.values ? form.values : data.initial);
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

	{#if data.duplicatedFrom}
		<div class="rounded-lg bg-primary-50 border border-blue-200 px-4 py-3 text-sm text-blue-800" role="status">
			Données reprises du don n° {data.duplicatedFrom} : corrigez ce qui doit l'être puis enregistrez.
			Un nouveau reçu pourra ensuite être généré.
		</div>
	{/if}

	{#if form?.error}
		<div class="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700" role="alert">{form.error}</div>
	{/if}

	{#key data.duplicatedFrom}
		<DonationForm
			members={data.members}
			{initial}
			submitLabel="Enregistrer et générer le reçu fiscal"
		/>
	{/key}
</div>
